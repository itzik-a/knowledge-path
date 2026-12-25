/* What an editor does when its file changes under it (src/components/editor/filetext.ts, PLAN.md §55, finding 7). The
   editor here is only its text, wired as NoteBody and Editor wire it, over the real store. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { bodyOf } from "../shared/vault.ts";
import { fileText } from "../src/components/editor/filetext.ts";
import { joinHighlights, splitHighlights } from "../src/lib/highlightsSection.ts";

const mem = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, String(v)); }, removeItem: (k: string) => { mem.delete(k); } });
const NOTE = "Notes/Lecture plan.md", HEAD = "---\ncreated: 2026-12-20\n---\n";
let store: typeof import("../src/state/store.ts"), actions: typeof import("../src/state/actions.ts");

beforeEach(async () => {
  vi.resetModules();
  store = await import("../src/state/store.ts");
  store.memoryOnly();
  store.noStamps();
  actions = await import("../src/state/actions.ts");
});

/** An editor on `path`: `key` types at the end; the page is drawn again after every change of the index. */
function editor(path: string, links = false) {
  const show = (b: string) => (links ? splitHighlights(b).rest : b);
  const value = () => show(store.getIndex().docs.get(path)?.body ?? "");
  const fileNow = () => { const c = store.readFile(path); return c == null ? undefined : show(bodyOf(c)); };
  let doc = value();
  const file = fileText(doc);
  const draw = () => { const t = file.take(fileNow(), () => doc); if (t != null) doc = t; };
  store.subscribe(draw);
  draw();
  return {
    get text() { return doc; },
    key(s: string) {
      doc += s;
      const b = links ? joinHighlights(doc, splitHighlights(bodyOf(store.readFile(path) ?? "")).section) : doc;
      if (store.exists(path)) actions.setBodyOf(path, b, { lazy: true }); else if (b.trim()) store.writeFile(path, HEAD + b);
      file.typed(fileNow());
    },
  };
}
const body = (path = NOTE) => bodyOf(store.readFile(path)!);

describe("a file changed under its editor", () => {
  it("an earlier version put back is taken, and the next key adds to it", () => {
    store.writeFile(NOTE, HEAD + "First point.");
    const e = editor(NOTE);
    e.key(" Second.");
    const good = store.readFile(NOTE)!;
    e.key(" x"); // the slip
    store.writeFile(NOTE, good); // Versions → Put this version back
    expect(e.text).toBe("First point. Second.");
    e.key("!");
    expect(body()).toBe("First point. Second.!");
  });
  it("so is an Undo of that", () => {
    store.writeFile(NOTE, HEAD + "One.");
    const e = editor(NOTE);
    e.key(" Two.");
    const before = store.readFile(NOTE)!;
    store.writeFile(NOTE, HEAD + "One.");
    expect(e.text).toBe("One.");
    store.writeFile(NOTE, before);
    expect(e.text).toBe("One. Two.");
  });
  it("another device's text is taken, also one I had typed before", () => {
    store.writeFile(NOTE, HEAD + "One.");
    const e = editor(NOTE);
    e.key(" Two.");
    store.applyRemote([{ path: NOTE, content: HEAD + "One.", sha: "1" }]);
    expect(e.text).toBe("One.");
  });
  it("a page that lags behind the typing changes nothing", async () => {
    store.writeFile(NOTE, HEAD + "One.");
    const e = editor(NOTE);
    e.key("a"); e.key("b");
    // something else in the vault changes: every page is drawn again, this one's text still from the last key's index
    store.writeFile("Notes/Other.md", "x\n");
    e.key("c");
    await new Promise((r) => setTimeout(r, 450));
    expect(e.text).toBe("One.abc");
    expect(body()).toBe("One.abc");
  });
  it("new properties leave the text and the cursor alone", () => {
    store.writeFile(NOTE, HEAD + "One.");
    const e = editor(NOTE);
    e.key(" Two");
    actions.setTopics(NOTE, ["Sleep"]);
    e.key(".");
    expect(body()).toBe("One. Two.");
    expect(store.readFile(NOTE)).toContain("[[Sleep]]");
  });
});

describe("a day not written yet", () => {
  const DAY = "Journal/2026-12-25.md";
  it("a first empty line stays in the editor", () => {
    const e = editor(DAY);
    e.key("\n");
    store.writeFile("Notes/Other.md", "x\n");
    expect(e.text).toBe("\n");
    e.key("Up early.");
    expect(body(DAY)).toBe("\nUp early.");
  });
  it("deleted, it's empty, and typing doesn't bring the old text back", () => {
    const e = editor(DAY);
    e.key("Up early.");
    const undo = store.removeFile(DAY);
    expect(e.text).toBe("");
    undo();
    expect(e.text).toBe("Up early.");
  });
});

describe("a saved link's notes, edited without their highlights", () => {
  const LINK = "Resources/Why we sleep.md";
  it("a new line at the end stays, though the file has none there", () => {
    store.writeFile(LINK, HEAD + "Mine.\n\n## Highlights\n\n> Quote\n");
    const e = editor(LINK, true);
    e.key("\n");
    store.writeFile("Notes/Other.md", "x\n");
    expect(e.text).toBe("Mine.\n");
    e.key("More.");
    expect(body(LINK)).toBe("Mine.\nMore.\n\n## Highlights\n\n> Quote\n");
  });
  it("a highlight added meanwhile stays, and so does the text", () => {
    store.writeFile(LINK, HEAD + "Mine.\n\n## Highlights\n\n> Quote\n");
    const e = editor(LINK, true);
    e.key(" Half a");
    store.writeFile(LINK, store.readFile(LINK)! + "\n> Another\n");
    e.key(" sentence.");
    expect(body(LINK)).toMatch(/^Mine\. Half a sentence\.\n\n## Highlights\n\n> Quote\n\n> Another\n$/);
  });
});

it("a file's text without its properties", () => {
  for (const t of ["---\na: 1\n---\nText\n", "Text\n", "---\n---\n", "", "---\nnot: closed\nText"]) expect(bodyOf(t), t).toBe(t.replace(/^---\n(a: 1\n)?---\n/, ""));
});
