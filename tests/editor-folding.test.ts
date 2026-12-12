import { describe, expect, it } from "vitest";
import { EditorState } from "@codemirror/state";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { ensureSyntaxTree } from "@codemirror/language";
import { foldOf, plainLine } from "../src/components/editor/folding.ts";

const state = (doc: string) => { const s = EditorState.create({ doc, extensions: [markdown({ base: markdownLanguage })] }); ensureSyntaxTree(s, s.doc.length, 5000); return s; };
/** What line `n` folds: its key and the text hidden. */
const fold = (doc: string, n: number) => {
  const s = state(doc), l = s.doc.line(n), f = foldOf(s, l);
  return f && { key: f.key, hidden: s.sliceDoc(l.to, f.to) };
};

describe("editor folding", () => {
  it("a heading folds to the next heading of its level or higher, not the blank lines before it", () => {
    const doc = "# One\n\nText\n\n## Two\n\nMore\n\n# Three\nEnd";
    expect(fold(doc, 1)).toEqual({ key: "One", hidden: "\n\nText\n\n## Two\n\nMore" });
    expect(fold(doc, 5)).toEqual({ key: "Two", hidden: "\n\nMore" });
    expect(fold(doc, 9)).toEqual({ key: "Three", hidden: "\nEnd" });
  });
  it("an empty section and a heading in code fold nothing", () => {
    expect(fold("## A\n\n## B", 1)).toBeNull();
    expect(fold("```\n# not a heading\nx\n```", 2)).toBeNull();
    expect(fold("# A\n```\n# x\n```\nafter", 1)).toEqual({ key: "A", hidden: "\n```\n# x\n```\nafter" });
  });
  it("a list item folds its sub-items", () => {
    const doc = "- one\n  - a\n  - b\n- two\n- three";
    expect(fold(doc, 1)).toEqual({ key: "• one", hidden: "\n  - a\n  - b" });
    expect(fold(doc, 2)).toBeNull();
    expect(fold(doc, 4)).toBeNull();
  });
  it("keys a line by the text the reading view shows", () => {
    expect(plainLine("## **Bold** and [[Note|shown]] and [a](b) `x`")).toBe("Bold and shown and a x");
    expect(plainLine("- [ ] a *task* item")).toBe("a task item");
    expect(plainLine("## Cards")).toBe("Cards");
    expect(plainLine("### snake_case_name")).toBe("snake_case_name");
  });
});
