/* Blocks drawn in place in the editor (PLAN.md §32), as the reading view draws them, while the cursor isn't in them:
   a line that is only an image, a sketch, an embedded note (`![[Note]]`, `![[Note#Heading]]`) or a locked file, and
   tables. Each is drawn by the reading view's own `Markdown` (so a sketch opens the drawing sheet on a tap, a locked
   file shows its card, links in an embed open); a tap anywhere else on it puts the cursor there, which shows its
   Markdown to edit. A StateField, since a table spans lines (block decorations can't come from a view plugin). */
import { createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { syntaxTree } from "@codemirror/language";
import { StateEffect, StateField, type EditorState, type Range } from "@codemirror/state";
import { Decoration, EditorView, WidgetType, type DecorationSet } from "@codemirror/view";
import type { SyntaxNode } from "@lezer/common";
import { Markdown } from "../Markdown";

const setFocus = StateEffect.define<boolean>();

/** Interactive parts of a drawn block, which act themselves instead of putting the cursor there. */
const ACTIVE = "a, button, input, select, textarea, [data-sketch], [data-file], .file-embed, [data-image]";

class Block extends WidgetType {
  readonly text: string;
  readonly path: string | undefined;
  readonly kind: string;
  constructor(text: string, path: string | undefined, kind: string) { super(); this.text = text; this.path = path; this.kind = kind; }
  eq(o: Block) { return o.text === this.text && o.path === this.path; }
  toDOM() {
    const el = document.createElement("div");
    el.className = `cm-lp-block cm-lp-block-${this.kind}`;
    el.contentEditable = "false";
    const root = createRoot(el);
    root.render(createElement(Markdown, { body: this.text, from: this.path }));
    roots.set(el, root);
    return el;
  }
  destroy(el: HTMLElement) {
    const root = roots.get(el);
    roots.delete(el);
    // not during CodeMirror's update, which may be inside a React render
    if (root) setTimeout(() => root.unmount());
  }
  get estimatedHeight() { return this.kind === "table" ? 40 * this.text.split("\n").length : /\.(jpe?g|png|gif|webp|avif|heic)\b/i.test(this.text) ? 300 : 120; }
  ignoreEvent(e: Event) { return !!(e.target as HTMLElement).closest?.(ACTIVE); }
}
const roots = new WeakMap<HTMLElement, Root>();

const inCode = (n: SyntaxNode | null) => {
  for (let x = n; x; x = x.parent) if (x.name === "FencedCode" || x.name === "CodeBlock" || x.name === "HTMLBlock" || x.name === "CommentBlock") return true;
  return false;
};

/** A line that's only an embed or an image. */
const EMBED_LINE = /^\s*(?:!\[\[[^\]\n]+\]\]|!\[[^\]\n]*\]\([^)\n]+\))\s*$/;

function build(state: EditorState, focused: boolean, path: string | undefined): DecorationSet {
  const doc = state.doc;
  const ranges = state.selection.ranges;
  const near = (from: number, to: number) => focused && ranges.some((r) => r.from <= to && r.to >= from);
  const out: Range<Decoration>[] = [];
  const tree = syntaxTree(state);
  const tables: [number, number][] = [];
  tree.iterate({
    enter: (n) => {
      if (n.name === "Table") { tables.push([doc.lineAt(n.from).from, doc.lineAt(n.to).to]); return false; }
      if (n.name === "FencedCode" || n.name === "CodeBlock" || n.name === "Paragraph" || n.name.startsWith("ATXHeading")) return false;
    },
  });
  for (const [from, to] of tables) {
    if (near(from, to)) continue;
    out.push(Decoration.replace({ widget: new Block(doc.sliceString(from, to), path, "table"), block: true }).range(from, to));
  }
  for (let n = 1; n <= doc.lines; n++) {
    const l = doc.line(n);
    if (!l.text.includes("![") || !EMBED_LINE.test(l.text)) continue;
    if (near(l.from, l.to) || inCode(tree.resolveInner(l.from, 1)) || tables.some(([a, b]) => l.from >= a && l.to <= b)) continue;
    out.push(Decoration.replace({ widget: new Block(l.text.trim(), path, "embed"), block: true }).range(l.from, l.to));
  }
  return Decoration.set(out, true);
}

/** Blocks drawn in place for the note at `path` (links in them resolve from it). */
export function blocks(path?: string) {
  const field = StateField.define<{ focused: boolean; deco: DecorationSet }>({
    create: (state) => ({ focused: false, deco: build(state, false, path) }),
    update(v, tr) {
      let focused = v.focused;
      for (const e of tr.effects) if (e.is(setFocus)) focused = e.value;
      if (focused === v.focused && !tr.docChanged && !tr.selection && syntaxTree(tr.startState) === syntaxTree(tr.state)) return v;
      return { focused, deco: build(tr.state, focused, path) };
    },
    provide: (f) => EditorView.decorations.from(f, (v) => v.deco),
  });
  return [
    field,
    EditorView.focusChangeEffect.of((_s, focusing) => setFocus.of(focusing)),
    // a tap on a drawn block (not on a link, a sketch or a file's card in it) puts the cursor at its start
    EditorView.domEventHandlers({
      mousedown(e, view) {
        const el = (e.target as HTMLElement).closest?.<HTMLElement>(".cm-lp-block");
        if (!el || (e.target as HTMLElement).closest(ACTIVE)) return false;
        const at = view.posAtDOM(el);
        e.preventDefault();
        view.dispatch({ selection: { anchor: at }, scrollIntoView: false });
        view.focus();
        return true;
      },
    }),
    theme,
  ];
}

const theme = EditorView.baseTheme({
  // CodeMirror's wrapping (overflow-wrap: anywhere) would let a table's columns break words in two
  ".cm-lp-block": { padding: "6px 0", cursor: "text", fontFamily: "var(--read-font)", whiteSpace: "normal", overflowWrap: "break-word", wordBreak: "normal" },
  ".cm-lp-block .prose > :first-child": { marginTop: "0" },
  ".cm-lp-block .prose > :last-child": { marginBottom: "0" },
  ".cm-lp-block img": { maxWidth: "100%", height: "auto", borderRadius: "8px" },
  ".cm-lp-block-table": { overflowX: "auto" },
});
