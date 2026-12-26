/* The enricher and the feed collector as the app runs them (src/jobs/, PLAN.md §43): the browser shim's SHA-256
   against Node's, the shared enricher steps on a made-up vault, one feed run with a stand-in fetch. */
import { createHash as nodeHash } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { createHash } from "../src/jobs/node-shim.ts";
import { enrich, type EnrichCtx } from "../enricher/steps.ts";
import type { Page } from "../enricher/extract.ts";
import { collect } from "../feed/collect.ts";
import { setPageFetch } from "../enricher/net.ts";
import { FEED_DATA_PATH, FEED_STATE_PATH, mergeFeedData, normalizeState, parseFeed, parseFeedSettings } from "../shared/feed.ts";
import { splitFrontmatter } from "../shared/vault.ts";

describe("the browser's SHA-256", () => {
  it("matches Node's", () => {
    const long = "קורא ".repeat(400) + "x".repeat(1000);
    for (const s of ["", "abc", "a".repeat(55), "a".repeat(56), "a".repeat(64), long, "https://example.com/a?b=c#d"]) {
      expect(createHash("sha256").update(s).digest("hex")).toBe(nodeHash("sha256").update(s).digest("hex"));
      expect(createHash("sha256").update(s).digest("base64url")).toBe(nodeHash("sha256").update(s).digest("base64url"));
    }
    expect(createHash("sha256").update("ab").update(new TextEncoder().encode("c")).digest("base64")).toBe(nodeHash("sha256").update("abc").digest("base64"));
  });
});

function fakeCtx(files: Record<string, string>, pages: Record<string, Page>): EnrichCtx & { removed: string[] } {
  const removed: string[] = [];
  const map = new Map(Object.entries(files));
  return {
    files: map, removed,
    async save(p, t) { map.set(p, t); },
    read: (p) => map.get(p),
    async rename(from, to) { map.set(to, map.get(from)!); map.delete(from); removed.push(from); },
    async remove(p) { map.delete(p); removed.push(p); },
    exists: () => false,
    async readPage(url) { const p = pages[url]; if (!p) throw new Error(`HTTP 404 for ${url}`); return p; },
    log: () => {},
  };
}

describe("the enricher's steps", () => {
  it("fills in a captured link, names it after the page and keeps the article", async () => {
    const ctx = fakeCtx({
      "Resources/Captured 1.md": "---\nurl: https://example.com/why\nprovisional: true\nenrich: pending\n---\n",
      "Resources/Gone.md": "---\nurl: https://example.com/gone\nenrich: pending\n---\nmy notes\n",
    }, {
      "https://example.com/why": { url: "https://example.com/why", title: "Why we sleep", author: "M. Walker", site: "example.com", description: "A long first paragraph about why we sleep and what it does for memory.", markdown: "Sleep is… ".repeat(60), text: "" },
    });
    const r = await enrich(ctx);
    expect(r).toMatchObject({ enriched: 1, failed: 1, tried: 2 });
    expect(ctx.removed).toEqual(["Resources/Captured 1.md"]);
    const fm = splitFrontmatter(ctx.files.get("Resources/Why we sleep.md")!).fm;
    expect(fm).toMatchObject({ author: "M. Walker", enrich: "done", summary: "A long first paragraph about why we sleep and what it does for memory.", article: ".hub/articles/Why we sleep.md" });
    expect(fm.provisional).toBeUndefined();
    expect(ctx.files.get(".hub/articles/Why we sleep.md")).toMatch(/^# Why we sleep\n\nSource: <https:\/\/example.com\/why>/);
    const gone = ctx.files.get("Resources/Gone.md")!;
    expect(splitFrontmatter(gone).fm).toMatchObject({ enrich: "failed" });
    expect(gone).toMatch(/my notes/);
  });
});

describe("a link once asked to be made a book", () => {
  it("is left alone: chapters are no longer imported", async () => {
    const link = "---\nurl: https://rsarchive.org/Books/GA018/\nbook: pending\nenrich: done\n---\n";
    const ctx = fakeCtx({ "Resources/Riddles.md": link }, {});
    expect(await enrich(ctx)).toMatchObject({ tried: 0, failed: 0 });
    expect([...ctx.files]).toEqual([["Resources/Riddles.md", link]]);
  });
});

describe("a feed run on the device", () => {
  afterEach(() => setPageFetch(async () => { throw new Error("no network in tests"); }));

  it("reads a source through the given fetch and adds its new items as entries", async () => {
    const now = Date.now();
    const rss = `<?xml version="1.0"?><rss version="2.0"><channel><title>T</title>
      <item><title>Moon base plans announced for 2030</title><link>https://news.example/a?utm_source=x</link><pubDate>${new Date(now - 3_600_000).toUTCString()}</pubDate><description>A long excerpt about the base that says more than the headline does, in a sentence.</description></item>
      <item><title>Old story</title><link>https://news.example/old</link><pubDate>${new Date(now - 9 * 86_400_000).toUTCString()}</pubDate></item>
    </channel></rss>`;
    const asked: string[] = [];
    setPageFetch(async (url) => { asked.push(url); return { url, status: 200, type: "application/rss+xml; charset=utf-8", data: new TextEncoder().encode(rss) }; });
    const settings = parseFeedSettings(JSON.stringify({ sources: [{ id: "s1", kind: "search", name: "Moon", query: "moon base", enabled: true, updatedAt: 1 }], topics: [], keepDays: 3 }));
    const data = { feed: parseFeed(undefined), state: normalizeState(undefined) };
    const r = await collect(data, settings, now);
    expect(asked[0]).toMatch(/^https:\/\/news\.google\.com\/rss\/search\?q=moon%20base/);
    expect(r.added).toBe(1);
    expect(data.feed.entries[0]).toMatchObject({ title: "Moon base plans announced for 2030" });
    expect(data.feed.runs[0]).toMatchObject({ added: 1, errors: [] });
    // a second run finds nothing new
    expect((await collect(data, settings, now + 60_000)).added).toBe(0);
  });

  it("a new source's backlog doesn't come in on its second run", async () => {
    const now = Date.now();
    const words = ["amber", "basalt", "cobalt", "dune", "ember", "fjord", "garnet", "heron", "island", "jasper", "kelp", "lagoon", "marble", "nectar", "onyx", "prairie", "quartz", "raven", "saffron", "tundra", "umber", "velvet", "willow", "xenon", "yarrow", "zephyr"];
    const rss = `<?xml version="1.0"?><rss version="2.0"><channel><title>T</title>${words.map((w, i) => `<item><title>${w} ${words[(i * 7 + 3) % 26]} ${words[(i * 11 + 5) % 26]}</title><link>https://news.example/${w}</link><pubDate>${new Date(now - (i + 1) * 60_000).toUTCString()}</pubDate></item>`).join("")}</channel></rss>`;
    setPageFetch(async (url) => ({ url, status: 200, type: "application/rss+xml", data: new TextEncoder().encode(rss) }));
    const settings = parseFeedSettings(JSON.stringify({ sources: [{ id: "s1", kind: "search", name: "Words", query: "words", enabled: true, updatedAt: 1 }], topics: [], keepDays: 3 }));
    const data = { feed: parseFeed(undefined), state: normalizeState(undefined) };
    const first = (await collect(data, settings, now)).added;
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(26);
    expect((await collect(data, settings, now + 60_000)).added).toBe(0);
  });

  it("keeps the later run's feed when two devices ran it", () => {
    const a = JSON.stringify({ updatedAt: 5 }), b = JSON.stringify({ updatedAt: 9 });
    expect(mergeFeedData(FEED_DATA_PATH, a, b)).toBe(b);
    expect(mergeFeedData(FEED_DATA_PATH, b, a)).toBe(b);
    expect(mergeFeedData(FEED_STATE_PATH, "mine", "theirs")).toBe("theirs");
  });
});
