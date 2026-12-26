import { describe, expect, it } from "vitest";
import { EditorSelection, EditorState, type TransactionSpec } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { bulletLine, cycleHeading, keys, moveItem, toggleTask, wrap } from "../src/components/editor/commands.ts";

/** A fake view over `doc` with the cursor at "|" (or a selection between two "|"). */
function fake(doc: string) {
  const a = doc.indexOf("|"), b = doc.indexOf("|", a + 1);
  const text = doc.replace(/\|/g, "");
  const sel = b < 0 ? EditorSelection.cursor(a) : EditorSelection.range(a, b - 1);
  const v = { state: EditorState.create({ doc: text, selection: sel }), dispatch(...s: TransactionSpec[]) { v.state = v.state.update(...s).state; } };
  return v as unknown as EditorView & { state: EditorState };
}
const out = (v: EditorView) => { const s = v.state.doc.toString(), h = v.state.selection.main.head; return s.slice(0, h) + "|" + s.slice(h); };
const apply = (f: (v: EditorView) => boolean, doc: string) => { const v = fake(doc); f(v); return out(v); };

describe("editor commands", () => {
  it("toggleTask ticks a task, and makes a list item or a line a task", () => {
    expect(apply(toggleTask, "- [ ] milk|")).toBe("- [x] milk|");
    expect(apply(toggleTask, "  - [x] eggs|")).toBe("  - [ ] eggs|");
    expect(apply(toggleTask, "- bread|")).toBe("- [ ] bread|");
    expect(apply(toggleTask, "1. bread|")).toBe("- [ ] bread|");
    expect(apply(toggleTask, "1. [ ] bread|")).toBe("1. [x] bread|");
    expect(apply(toggleTask, "salt|")).toBe("- [ ] salt|");
  });
  it("cycleHeading goes # → ## → ### → text", () => {
    expect(apply(cycleHeading, "Title|")).toBe("# Title|");
    expect(apply(cycleHeading, "## Title|")).toBe("### Title|");
    expect(apply(cycleHeading, "### Title|")).toBe("Title|");
    expect(apply(cycleHeading, "- item|")).toBe("# item|");
  });
  it("moveItem moves a list item with its sub-items past its neighbour", () => {
    const doc = "- a\n  - a1\n- b|\n  - b1\n- c";
    expect(apply(moveItem(-1), doc)).toBe("- b|\n  - b1\n- a\n  - a1\n- c");
    expect(apply(moveItem(1), doc)).toBe("- a\n  - a1\n- c\n- b|\n  - b1");
    expect(apply(moveItem(-1), "- a|\n- b")).toBe("- a|\n- b"); // first already
    expect(apply(moveItem(1), "- a\n  - x|\n  - y\n- b")).toBe("- a\n  - y\n  - x|\n- b"); // sub-items among themselves
  });
  it("wrap puts marks around the selection and keeps it selected", () => {
    const v = fake("a |word| b");
    wrap("**")(v);
    expect(v.state.doc.toString()).toBe("a **word** b");
    expect(v.state.sliceDoc(v.state.selection.main.from, v.state.selection.main.to)).toBe("word");
  });
});

describe("outline and word count", async () => {
  const { countWords, headingsOf } = await import("../src/components/editor/outline.tsx");
  it("lists headings outside code, with their lines", () => {
    expect(headingsOf("# A\ntext\n```\n# not this\n```\n## **B** ##\n")).toEqual([{ level: 1, text: "A", line: 0 }, { level: 2, text: "B", line: 5 }]);
  });
  it("counts words in English and Hebrew, not link targets or URLs", () => {
    expect(countWords("Hello **world**, שלום עולם! See [[Kant|him]] at https://x.org/a-b")).toBe(7);
  });
});

describe("marks and headings, a second time", () => {
  const twice = (mark: string, doc: string) => { const v = fake(doc); wrap(mark)(v); wrap(mark)(v); return v.state.doc.toString(); };
  it("the same key takes the marks off", () => {
    for (const m of ["**", "*", "==", "~~", "`"]) expect(twice(m, "a |word| b")).toBe("a word b");
    expect(apply(wrap("**"), "a |**word**| b")).toBe("a word| b");
    expect(apply(wrap("*"), "a **|word|** b")).toBe("a ***word|*** b"); // italic as well as bold
    expect(apply(wrap("**"), "a ***|word|*** b")).toBe("a *word|* b");
    expect(apply(wrap("**"), "a *|word|* b")).toBe("a ***word|*** b");
  });
  it("⌘⌥2 leaves the cursor where it is in the text", () => {
    const run = (key: string, doc: string) => apply(keys.find((k) => k.key === key)!.run as (v: EditorView) => boolean, doc);
    expect(run("Mod-Alt-2", "A lo|ng title")).toBe("## A lo|ng title");
    expect(run("Mod-Alt-0", "## A lo|ng title")).toBe("A lo|ng title");
    expect(run("Mod-Alt-1", "|")).toBe("# |");
  });
  it("Bullet list takes a numbered line's number", () => {
    expect(apply(bulletLine, "  2. milk|")).toBe("  - milk|");
    expect(apply(bulletLine, "|")).toBe("- |");
    expect(apply(bulletLine, "- milk|")).toBe("- milk|");
  });
});

describe("a link whose address has brackets", async () => {
  const { LINK } = await import("../src/components/editor/livePreview.ts");
  it("is read whole", () => {
    expect(LINK.exec("[Stoicism](https://en.wikipedia.org/wiki/Stoicism_(philosophy) \"preview\")")?.slice(1)).toEqual(["Stoicism", "https://en.wikipedia.org/wiki/Stoicism_(philosophy)", "preview"]);
    expect(LINK.exec("[a](https://x.y/z)")?.[2]).toBe("https://x.y/z");
  });
});
