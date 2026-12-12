import { describe, expect, it } from "vitest";
import { EditorSelection, EditorState, type TransactionSpec } from "@codemirror/state";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { ensureSyntaxTree } from "@codemirror/language";
import type { EditorView } from "@codemirror/view";
import { backspaceMarkup, hiddenPrefix, keepOutOfPrefix, setHeading, tick } from "../src/components/editor/livePreview.ts";

/** Enough of an EditorView: state and dispatch, with "|" in `doc` as the cursor. */
function fake(doc: string) {
  const at = doc.indexOf("|");
  const state = EditorState.create({ doc: doc.replace("|", ""), selection: { anchor: at }, extensions: [markdown({ base: markdownLanguage }), keepOutOfPrefix] });
  ensureSyntaxTree(state, state.doc.length, 5000);
  const v = { state, dispatch(...s: TransactionSpec[]) { v.state = v.state.update(...s).state; ensureSyntaxTree(v.state, v.state.doc.length, 5000); } };
  return v as unknown as EditorView & { state: EditorState };
}
const shown = (v: { state: EditorState }) => { const s = v.state.doc.toString(), h = v.state.selection.main.head; return s.slice(0, h) + "|" + s.slice(h); };
const back = (doc: string) => { const v = fake(doc); const ran = backspaceMarkup(v); return ran ? shown(v) : null; };

describe("live preview", () => {
  it("knows how much of a line's start is hidden", () => {
    expect(hiddenPrefix("## Title")).toBe(3);
    expect(hiddenPrefix("- item")).toBe(2);
    expect(hiddenPrefix("  - [ ] task")).toBe(8);
    expect(hiddenPrefix("> quoted")).toBe(2);
    expect(hiddenPrefix("> - in a quote")).toBe(4);
    expect(hiddenPrefix("1. numbered")).toBe(0); // the number shows
    expect(hiddenPrefix("#tag at the start")).toBe(0);
    expect(hiddenPrefix("plain")).toBe(0);
  });
  it("Backspace at a heading's start makes it text", () => {
    expect(back("Intro\n## |Title")).toBe("Intro\n|Title");
    expect(back("## Ti|tle")).toBeNull();
  });
  it("Backspace at a list item's start: out a level, then text", () => {
    expect(back("- one\n  - |two")).toBe("- one\n- |two");
    expect(back("- one\n- |two")).toBe("- one\n|two");
    expect(back("- [ ] |task")).toBe("|task");
    expect(back("1. |first")).toBe("|first");
    expect(back("- one\n  - two\n    - |three")).toBe("- one\n  - two\n  - |three");
  });
  it("Backspace inside code is left alone", () => {
    expect(back("```\n# |x\n```")).toBeNull();
  });
  it("sets a heading's level, or makes it text", () => {
    const v = fake("## Ti|tle");
    setHeading(v, 0, 1);
    expect(shown(v)).toBe("# Ti|tle");
    setHeading(v, 0, 0);
    expect(shown(v)).toBe("Ti|tle");
    setHeading(v, 0, 3);
    expect(shown(v)).toBe("### Ti|tle");
  });
  it("keeps the cursor out of a line's hidden start", () => {
    const v = fake("Intro\n## Title|");
    v.dispatch({ selection: EditorSelection.cursor(6) }); // a click at the line's start
    expect(shown(v)).toBe("Intro\n## |Title");
    v.dispatch({ selection: EditorSelection.cursor(6) }); // ← from the text's start: to the line above
    expect(shown(v)).toBe("Intro|\n## Title");
  });
  it("ticking a box sinks it below the unticked ones where that's on, else ticks it in place", () => {
    const doc = "- [ ] a|\n- [ ] b\n  - sub\n- [ ] c\n- [x] done";
    const v = fake(doc);
    tick(v, 3, true);
    expect(v.state.doc.toString()).toBe("- [ ] b\n  - sub\n- [ ] c\n- [x] a\n- [x] done");
    const w = fake(doc);
    tick(w, 3, false);
    expect(w.state.doc.toString()).toBe("- [x] a\n- [ ] b\n  - sub\n- [ ] c\n- [x] done");
  });
});
