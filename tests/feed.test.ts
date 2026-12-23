import { describe, expect, it } from "vitest";
import {
  keptNotes, mergeFeedMarks, mergeFeedSettings, parseFeedSettings, parseMarks,
  seedFeedSettings, serializeMarks, serializeSettings, waitingEntries, type Entry, type FeedFile,
  entryInTopic, excerptOf, headlineWords, langOf, sameHeadline, type Topic,
} from "../shared/feed.ts";

describe("a feed without Claude (PLAN.md §21)", () => {
  const topic: Topic = { id: "israel", name: "Israeli news", description: "", enabled: true, updatedAt: 0 };
  const entry = (o: Partial<Entry>): Entry => ({ id: "e", title: "t", tldr: "", lang: "en", topics: [], sources: [], publishedAt: 0, createdAt: 0, updatedAt: 0, ...o });
  it("puts an entry under the topics its sources cover", () => {
    expect(entryInTopic(entry({ topics: [{ topic: "israel" }] }), topic)).toBe(true);
    expect(entryInTopic(entry({ topics: [{ topic: "usa" }] }), topic)).toBe(false);
  });
  it("joins near-identical headlines only, in English and Hebrew", () => {
    expect(sameHeadline("Nvidia's Jensen Huang grilled by Senate over AI chip smuggling", "Jensen Huang grilled by Senate over Nvidia AI chip smuggling")).toBe(true);
    expect(sameHeadline("Nvidia's Jensen Huang grilled by Senate over AI chip smuggling", "Trump signals limits to his support for Nvidia's Jensen Huang")).toBe(false);
    expect(sameHeadline("ראשי הגוש נפגשו: איזנקוט ימתין לתשובת הרבנים", "איזנקוט ימתין לתשובת הרבנים, ראשי הגוש נפגשו")).toBe(true);
    expect(sameHeadline("Big news today", "Big news today")).toBe(false); // too few telling words to judge
    expect([...headlineWords("The Senate and the AI chips")]).toEqual(["senate", "chips"]);
  });
  it("uses the feed's excerpt, cut near 280 characters at a sentence, never one that repeats the headline", () => {
    expect(excerptOf("  Same title ", "same title")).toBe("");
    expect(excerptOf("Short   excerpt.", "x")).toBe("Short excerpt.");
    const long = `${"A first sentence that runs on for a while. ".repeat(4)}${"word ".repeat(80)}`;
    const cut = excerptOf(long, "x");
    expect(cut.length).toBeLessThanOrEqual(281);
    expect(cut.endsWith(".")).toBe(true);
    expect(excerptOf("word ".repeat(100), "x").endsWith("…")).toBe(true);
  });
  it("reads the language from the headline's letters", () => {
    expect(langOf("הסתיימה פגישת ראשי הגוש")).toBe("he");
    expect(langOf("Dogs and people age alike")).toBe("en");
  });
});

describe("settings", () => {
  it("starts with the seed", () => {
    const s = parseFeedSettings(undefined);
    expect(s.sources.length).toBeGreaterThan(5);
    expect(s.keepDays).toBe(10);
  });

  it("round-trips, one item a line", () => {
    const s = seedFeedSettings();
    const text = serializeSettings(s);
    expect(parseFeedSettings(text).sources.map((x) => x.id).sort()).toEqual(s.sources.map((x) => x.id).sort());
    expect(text.split("\n").filter((l) => l.startsWith('{"id":')).length).toBe(s.sources.length + s.topics.length);
  });

  it("reads settings from before automatic runs and thresholds went (2026-12-23), and leaves the runs out when saved", () => {
    const old = JSON.stringify({ v: 1, keepDays: 7, auto: { on: true, times: ["08:00"], read: true }, prefsAt: 3, sources: [], topics: [{ id: "ai", name: "AI", description: "", minScore: 60, enabled: true, updatedAt: 1 }] });
    const s = parseFeedSettings(old);
    expect(s).toMatchObject({ keepDays: 7, prefsAt: 3 });
    expect(s.topics[0].name).toBe("AI");
    expect(serializeSettings(s)).not.toContain('"auto"');
  });

  it("merges two devices item by item; prefs from the copy that changed them last", () => {
    const base = seedFeedSettings();
    const a = structuredClone(base), b = structuredClone(base);
    a.sources.find((x) => x.id === "ynet")!.enabled = false; a.sources.find((x) => x.id === "ynet")!.updatedAt = 10;
    b.sources.find((x) => x.id === "npr")!.deletedAt = 20; b.sources.find((x) => x.id === "npr")!.updatedAt = 20;
    b.topics.push({ id: "t1", name: "AI", description: "AI research", enabled: true, updatedAt: 30 });
    a.keepDays = 20; a.prefsAt = 40;
    b.keepDays = 5; b.prefsAt = 35;
    const m = parseFeedSettings(mergeFeedSettings(serializeSettings(base), serializeSettings(a), serializeSettings(b)));
    expect(m.sources.find((x) => x.id === "ynet")!.enabled).toBe(false);
    expect(m.sources.find((x) => x.id === "npr")!.deletedAt).toBe(20);
    expect(m.topics.some((t) => t.id === "t1")).toBe(true);
    expect(m.keepDays).toBe(20); // a's is newer
  });
});

describe("marks", () => {
  const now = Date.parse("2026-11-28T12:00:00Z");
  it("merge entry by entry, the newer mark wins", () => {
    const a = serializeMarks({ e1: { s: "kept", path: "Resources/X.md", at: now - 10 }, e2: { s: "dismissed", at: now - 5 } }, now);
    const b = serializeMarks({ e2: { s: "kept", path: "Resources/Y.md", at: now - 1 }, e3: { s: "dismissed", at: now - 3 } }, now);
    const m = parseMarks(mergeFeedMarks("{}", a, b, now));
    expect(m.e1).toEqual({ s: "kept", path: "Resources/X.md", at: now - 10 });
    expect(m.e2).toEqual({ s: "kept", path: "Resources/Y.md", at: now - 1 });
    expect(m.e3.s).toBe("dismissed");
  });

  it("forget marks older than 60 days", () => {
    const text = serializeMarks({ old: { s: "dismissed", at: now - 61 * 86_400_000 }, fresh: { s: "kept", at: now } }, now);
    expect(Object.keys(parseMarks(text))).toEqual(["fresh"]);
  });

  it("forget a vote from before 2026-12-23, keeping the decision beside it", () => {
    const m = parseMarks(JSON.stringify({ a: { v: 1, at: 5 }, b: { s: "dismissed", v: -1, at: 6 } }));
    expect(m).toEqual({ b: { s: "dismissed", at: 6 } });
  });

  it("are one a line", () => {
    const text = serializeMarks({ a: { s: "kept", at: now }, b: { s: "dismissed", at: now } }, now);
    expect(text.split("\n").filter((l) => l.startsWith('"')).length).toBe(2);
  });
});

describe("review", () => {
  const entry = (id: string, publishedAt: number, extra: Partial<Entry> = {}): Entry => ({
    id, title: id, tldr: "", lang: "en", topics: [], sources: [], publishedAt, createdAt: publishedAt, updatedAt: publishedAt, ...extra,
  });
  it("waits on entries without a decision, newest first", () => {
    const feed = { entries: [entry("a", 1), entry("b", 3), entry("c", 2)] } as FeedFile;
    expect(waitingEntries(feed, { b: { s: "dismissed", at: 1 } }).map((e) => e.id)).toEqual(["c", "a"]);
  });

  it("gives a kept entry's notes: its sources, when there are several", () => {
    const source = (n: string) => ({ url: `https://${n}.com/1`, title: n, sourceId: n, sourceName: n.toUpperCase(), kind: "article" as const, publishedAt: 1 });
    expect(keptNotes(entry("a", 1, { sources: [source("a")] }))).toBe("");
    expect(keptNotes(entry("a", 1, { sources: [source("a"), source("b")] }))).toBe("Covered by: [A](https://a.com/1) · [B](https://b.com/1)");
  });
});
