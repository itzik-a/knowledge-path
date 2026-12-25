/* A saved link or recipe is filled in while the app is in use (src/jobs/enrich.ts): what was done to it while its page
   was being read stays (PLAN.md §55, finding 6). */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Page } from "../enricher/extract.ts";

const noop = () => {};
const mem = new Map<string, string>();
const loc = { hash: "" };
/** what has the cursor, and whether a sheet is open */
const dom = { at: null as string | null, dialog: false };
const events: string[] = [];
vi.stubGlobal("localStorage", { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, String(v)); }, removeItem: (k: string) => { mem.delete(k); } });
vi.stubGlobal("window", {
  setTimeout, clearTimeout, setInterval, clearInterval, addEventListener: noop, removeEventListener: noop,
  matchMedia: () => ({ matches: false, addEventListener: noop }), dispatchEvent: (e: { type: string }) => { events.push(e.type); return true; },
});
vi.stubGlobal("document", {
  addEventListener: noop, removeEventListener: noop, visibilityState: "visible",
  querySelector: (s: string) => (s === "dialog[open]" && dom.dialog ? {} : null),
  get activeElement() { return dom.at ? { matches: (s: string) => s.includes(dom.at!) } : null; },
});
vi.stubGlobal("location", loc);
vi.stubGlobal("history", { state: null, replaceState: (_: unknown, __: string, to: string) => { loc.hash = to; } });
vi.stubGlobal("HashChangeEvent", class { type: string; constructor(type: string) { this.type = type; } });

/** The page takes a while to read: `go` lets it finish, with what was found or an error. */
let go: (p: Partial<Page> | Error) => void = noop;
let reads = 0, reading = false;
vi.mock("../enricher/extract.ts", async (orig) => ({
  ...(await orig<typeof import("../enricher/extract.ts")>()),
  readPage: async (url: string) => {
    reads++; reading = true;
    try {
      const p = await new Promise<Partial<Page>>((ok, no) => { go = (x) => (x instanceof Error ? no(x) : ok(x)); });
      return { url, site: "example.com", ...p } as Page;
    } finally { reading = false; }
  },
}));

let store: typeof import("../src/state/store.ts"), jobs: typeof import("../src/jobs/enrich.ts");
const LINK = "Resources/Captured 1.md";
const WHY: Partial<Page> = { title: "Why we sleep", author: "M. Walker", description: "A long first paragraph about why we sleep and what it does for memory." };
beforeEach(async () => {
  vi.resetModules();
  Object.assign(dom, { at: null, dialog: false }); loc.hash = "#library"; events.length = 0; reads = 0;
  store = await import("../src/state/store.ts");
  store.memoryOnly();
  jobs = await import("../src/jobs/enrich.ts");
  store.writeFile("Topics/Sleep.md", "---\n---\n# Sleep\n");
  store.writeFile(LINK, "---\nurl: https://example.com/why\nprovisional: true\nenrich: pending\n---\n");
});
/** A run whose page is being read; `end` lets it be read. */
const begin = async () => { const p = jobs.runEnricher(); await vi.waitFor(() => expect(reading).toBe(true)); return { end: (x: Partial<Page> | Error) => { go(x); return p; } }; };
const live = (dir: string) => store.allRecords().filter((r) => !r.deleted && r.path.startsWith(dir)).map((r) => r.path);

describe("a saved link, edited while its page is read", () => {
  it("keeps its topic and note, with the page's details and name", async () => {
    const run = await begin();
    store.writeFile(LINK, "---\nurl: https://example.com/why\nprovisional: true\nenrich: pending\ntopics:\n  - \"[[Sleep]]\"\nauthor: Matthew Walker\n---\nRead this before the lecture. See [[Captured 1]].\n");
    await run.end(WHY);
    expect(live("Resources/")).toEqual(["Resources/Why we sleep.md"]);
    const text = store.readFile("Resources/Why we sleep.md")!;
    expect(text).toContain("[[Sleep]]");
    expect(text).toContain("Read this before the lecture. See [[Why we sleep]].");
    expect(text).toMatch(/author: Matthew Walker/); // mine, not the page's
    expect(text).toMatch(/enrich: done/);
    expect(text).not.toMatch(/provisional/);
  });
  it("stays deleted when it was deleted, and leaves no article behind", async () => {
    const run = await begin();
    store.removeFile(LINK);
    await run.end({ ...WHY, markdown: "Text. ".repeat(100) });
    expect(live("Resources/")).toEqual([]);
    expect(live(".hub/articles/")).toEqual([]);
  });
  it("keeps the name it was given; the next run fills it in", async () => {
    const run = await begin();
    const { retitle } = await import("../src/state/actions.ts");
    const to = retitle(LINK, "The sleep book");
    await run.end(WHY);
    expect(live("Resources/")).toEqual([to]);
    expect(store.readFile(to)).toMatch(/enrich: pending/);
    await (await begin()).end(WHY);
    expect(live("Resources/")).toEqual([to]);
    expect(store.readFile(to)).toMatch(/enrich: done/);
  });
  it("isn't filled in with another address's page", async () => {
    const run = await begin();
    store.writeFile(LINK, store.readFile(LINK)!.replace("/why", "/other"));
    await run.end(WHY);
    expect(store.readFile(LINK)).toMatch(/\/other\n[\s\S]*enrich: pending/);
  });
  it("keeps the note when the page can't be read", async () => {
    const run = await begin();
    store.writeFile(LINK, store.readFile(LINK)! + "Ask Dana about it.\n");
    await run.end(new Error("HTTP 404"));
    expect(store.readFile(LINK)).toMatch(/enrich: failed[\s\S]*Ask Dana about it\./);
  });
  it("is still where a note that links to it points", async () => {
    const run = await begin();
    store.writeFile("Notes/Plan.md", "See [[Captured 1]].\n");
    await run.end(WHY);
    expect(store.readFile("Notes/Plan.md")).toContain("See [[Why we sleep]].");
  });
});

describe("a saved link that's open", () => {
  const OPEN = "#doc/Resources/Captured%201.md";
  it("goes on under its new name", async () => {
    loc.hash = OPEN;
    await (await begin()).end(WHY);
    expect(loc.hash).toBe("#doc/Resources/Why%20we%20sleep.md");
    expect(events).toEqual(["hashchange"]);
  });
  it("another page stays where it is", async () => {
    loc.hash = "#doc/Notes/Plan.md";
    await (await begin()).end(WHY);
    expect(loc.hash).toBe("#doc/Notes/Plan.md");
  });
  it("isn't renamed while its note is being typed, or a sheet is open: a later run does it, and asks for no page before", async () => {
    loc.hash = OPEN;
    const run = await begin();
    dom.at = "contenteditable=true";
    store.writeFile(LINK, store.readFile(LINK)! + "Half a sen");
    await run.end(WHY);
    expect(live("Resources/")).toEqual([LINK]);
    expect(store.readFile(LINK)).toMatch(/enrich: pending[\s\S]*Half a sen$/);
    await jobs.runEnricher();
    Object.assign(dom, { at: null, dialog: true });
    await jobs.runEnricher();
    expect(reads).toBe(1);
    dom.dialog = false;
    await (await begin()).end(WHY);
    expect(store.readFile("Resources/Why we sleep.md")).toMatch(/enrich: done[\s\S]*Half a sen$/);
  });
  it("one with a name already is filled in also while it's typed in", async () => {
    store.writeFile("Resources/Mine.md", "---\nurl: https://example.com/why\nenrich: pending\n---\n");
    store.removeFile(LINK);
    loc.hash = "#doc/Resources/Mine.md"; dom.at = "contenteditable=true";
    const run = await begin();
    store.writeFile("Resources/Mine.md", store.readFile("Resources/Mine.md")! + "Half a sen");
    await run.end(WHY);
    expect(store.readFile("Resources/Mine.md")).toMatch(/enrich: done[\s\S]*Half a sen$/);
  });
});

describe("a saved recipe, edited while its page is read", () => {
  it("keeps its topic, and the ingredients typed in", async () => {
    store.removeFile(LINK);
    store.writeFile("Recipes/Captured 2.md", "---\nsource: https://example.com/soup\nprovisional: true\nenrich: pending\n---\n");
    const run = await begin();
    store.writeFile("Recipes/Captured 2.md", "---\nsource: https://example.com/soup\nprovisional: true\nenrich: pending\ntopics:\n  - \"[[Sleep]]\"\n---\n## Ingredients\n\n- 2 onions\n");
    await run.end({ title: "Onion soup", recipe: { title: "Onion soup", ingredients: ["3 onions"], steps: ["Fry them."], tags: [] } as unknown as Page["recipe"] });
    expect(live("Recipes/")).toEqual(["Recipes/Onion soup.md"]);
    expect(store.readFile("Recipes/Onion soup.md")).toMatch(/\[\[Sleep\]\][\s\S]*- 2 onions/);
  });
});
