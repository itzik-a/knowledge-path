// The Kindle reading script (shared/kindle-script.ts) against a stand-in read.amazon.com: the library's pages, the
// notebook's books and their annotation pages, and what it sends. Run from its own source text, as the page runs it.
import { describe, expect, it } from "vitest";
import { DOMParser } from "linkedom";
import { kindleBookmarklet, kindleReader, kindleScript } from "../shared/kindle-script.ts";
import { readKindleItems, readKindleNotebook } from "../shared/bookimport.ts";

const LIB1 = { itemsList: [{ asin: "B000000001", title: "Meditations", authors: ["Aurelius, Marcus:"], percentageRead: 40, resourceType: "EBOOK" }], paginationToken: "t2" };
const LIB2 = { itemsList: [{ asin: "B000000002", title: "Siddhartha", authors: ["Hesse, Hermann:"], percentageRead: 0, resourceType: "EBOOK" }] };
const NOTEBOOK = `<div id="kp-notebook-library">
  <div id="B000000001" class="kp-notebook-library-each-book"><h2>Meditations</h2></div>
</div>`;
const NOTES1 = `<div id="kp-notebook-annotations">
  <div class="a-row a-spacing-base"><span id="annotationHighlightHeader">Yellow highlight | Location: 1,204</span>
    <div><span id="highlight">You have power over your mind.</span></div><div><span id="note">Yes</span></div></div>
</div><input type="hidden" class="kp-notebook-annotations-next-page-start" value="p2"><input type="hidden" class="kp-notebook-content-limit-state" value="s1">`;
const NOTES2 = `<div id="kp-notebook-annotations">
  <div class="a-row a-spacing-base"><span id="annotationHighlightHeader">Blue highlight | Page: 56</span>
    <div><span id="highlight">The best revenge is not to be like that.</span></div><div><span id="note"></span></div></div>
</div><input type="hidden" class="kp-notebook-annotations-next-page-start" value="">`;

function amazon(signedIn = true) {
  const asked: string[] = [];
  const res = (body: string, type: string, url: string, status = 200) =>
    ({ ok: status < 400, status, url, headers: { get: (k: string) => (k.toLowerCase() === "content-type" ? type : null) }, json: async () => JSON.parse(body), text: async () => body });
  const fetch = async (u: string) => {
    asked.push(u);
    if (!signedIn) return res("<html>sign in</html>", "text/html", "https://www.amazon.com/ap/signin?x");
    if (u.startsWith("/kindle-library/search")) return res(JSON.stringify(u.includes("paginationToken=t2") ? LIB2 : LIB1), "application/json", u);
    if (u === "/notebook") return res(NOTEBOOK, "text/html", u);
    if (u.startsWith("/notebook?asin=B000000001")) return res(u.includes("token=p2") ? NOTES2 : NOTES1, "text/html", u);
    return res("", "text/html", u, 404);
  };
  return { fetch, asked };
}

async function run(signedIn = true, want = { library: true, notes: true }) {
  const site = amazon(signedIn);
  const sent: { kind: string; data: Record<string, unknown> }[] = [];
  let done!: () => void;
  const finished = new Promise<void>((r) => { done = r; });
  // run the reader from its text, with the page's globals, as the window and the bookmarklet do
  const reader = new Function("fetch", "DOMParser", "location", "setTimeout", `return (${kindleReader.toString()})`)(
    site.fetch, DOMParser, { hostname: "read.amazon.com" }, (f: () => void) => f(),
  ) as typeof kindleReader;
  reader((kind, payload) => { sent.push({ kind, data: JSON.parse(payload) }); if (kind !== "progress") done(); }, want);
  await finished;
  return { sent, asked: site.asked };
}

describe("the Kindle reader", () => {
  it("reads every page of the library and each book's highlights", async () => {
    const { sent, asked } = await run();
    const last = sent.at(-1)!;
    expect(last.kind).toBe("done");
    const items = last.data.items as unknown[];
    expect(readKindleItems(items).map((b) => [b.id, b.author, b.progress])).toEqual([["B000000001", "Marcus Aurelius", 40], ["B000000002", "Hermann Hesse", 0]]);
    const notes = last.data.notes as { asin: string; items: unknown[] }[];
    expect(notes.map((n) => n.asin)).toEqual(["B000000001"]);
    expect(readKindleNotebook("B000000001", notes[0].items).map((h) => [h.quote, h.where, h.note])).toEqual([
      ["You have power over your mind.", "loc. 1204", "Yes"],
      ["The best revenge is not to be like that.", "p. 56", undefined],
    ]);
    expect(asked.filter((u) => u.startsWith("/notebook?"))).toEqual([
      "/notebook?asin=B000000001&contentLimitState=&token=",
      "/notebook?asin=B000000001&contentLimitState=s1&token=p2",
    ]);
    expect(sent.some((m) => m.kind === "progress")).toBe(true);
  });

  it("says when Amazon wants a sign-in", async () => {
    const { sent } = await run(false);
    expect(sent.map((m) => m.kind)).toEqual(["signin"]);
  });

  it("skips the notebook when highlights are off", async () => {
    const { asked, sent } = await run(true, { library: true, notes: false });
    expect(asked.some((u) => u.startsWith("/notebook"))).toBe(false);
    expect(sent.at(-1)!.data.notes).toEqual([]);
  });

  it("makes a window script and a bookmarklet", () => {
    expect(kindleScript({ library: true, notes: false })).toContain('invoke("kindle_data"');
    const bm = decodeURIComponent(kindleBookmarklet("https://itzik-a.github.io/knowledge-path/").slice("javascript:".length));
    expect(bm).toContain('"https://itzik-a.github.io/knowledge-path/#books/kindle"');
    expect(bm).toContain('"https://itzik-a.github.io"');
    expect(() => new Function(bm)).not.toThrow();
  });
});
