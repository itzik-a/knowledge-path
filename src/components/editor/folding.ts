/* Folding in the editor, like Bear (PLAN.md §32): a heading folds its section (to the next heading of its level or
   higher) and a list item its sub-items. The chevron sits after a heading's text and before a list item's bullet; it
   shows under a hovering mouse, on the cursor's line and while folded (a heading's always on a touch screen, as in the
   reading view). What's folded is kept per page on this device, in the reading view's store (src/lib/fold.ts:
   `knowledgePath.folds`, by the heading's text; a list item by "• " and its text), so `## Cards` starts folded. The
   cursor or a find going into a fold opens it (CodeMirror's fold state does), and that's kept too. */
import { codeFolding, ensureSyntaxTree, foldEffect, foldedRanges, foldService, foldState, syntaxTree, unfoldEffect } from "@codemirror/language";
import { Annotation, Prec, type EditorState, type Line, type Range } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import type { SyntaxNode } from "@lezer/common";
import { allFolds, isFolded, setFolded } from "../../lib/fold";

const HEADING = /^\s{0,3}(#{1,6})(?:[ \t]+|$)/;
const restoring = Annotation.define<boolean>();

/** In a code block, or HTML (its text isn't Markdown). */
export const inCode = (n: SyntaxNode | null) => {
  for (let x = n; x; x = x.parent) if (x.name === "FencedCode" || x.name === "CodeBlock" || x.name === "HTMLBlock" || x.name === "CommentBlock") return true;
  return false;
};

/** A line's text as the reading view shows it: no marks, links by what they show. */
export function plainLine(text: string): string {
  return text
    .replace(/^\s{0,3}#{1,6}[ \t]*/, "").replace(/[ \t]+#+[ \t]*$/, "")
    .replace(/^\s*(?:[-*+]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?/, "")
    .replace(/\[\[([^\]|]+?)\|([^\]]+?)\]\]/g, "$2").replace(/\[\[([^\]]+?)\]\]/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\*\*|__|==|~~|`/g, "").replace(/(^|\W)[*_](?=\S)|(?<=\S)[*_](?=\W|$)/g, "$1")
    .replace(/\s+/g, " ").trim();
}

/** The list item starting on line `l`, if it has more lines (sub-items or text). */
function itemAt(state: EditorState, l: Line): SyntaxNode | null {
  const m = /^\s*(?:[-*+]|\d+[.)])[ \t]/.exec(l.text);
  if (!m) return null;
  for (let n: SyntaxNode | null = syntaxTree(state).resolveInner(l.from + m[0].length - 1, 1); n; n = n.parent) {
    if (n.name === "ListItem") return n.from >= l.from && n.from <= l.to ? n : null;
  }
  return null;
}

/** What a line folds: its kind, its key in the store and where the fold ends (the end of the last line hidden). */
export function foldOf(state: EditorState, l: Line): { kind: "h" | "li"; key: string; to: number } | null {
  const doc = state.doc;
  const h = HEADING.exec(l.text);
  if (h) {
    if (inCode(syntaxTree(state).resolveInner(l.from, 1))) return null;
    const level = h[1].length;
    let last = l.number;
    for (let n = l.number + 1; n <= doc.lines; n++) {
      const t = doc.line(n);
      const m = HEADING.exec(t.text);
      if (m && m[1].length <= level && !inCode(syntaxTree(state).resolveInner(t.from, 1))) break;
      if (t.text.trim()) last = n;
    }
    return last > l.number ? { kind: "h", key: plainLine(l.text), to: doc.line(last).to } : null;
  }
  const item = itemAt(state, l);
  if (!item) return null;
  let end = doc.lineAt(item.to);
  if (end.from === item.to && end.number > l.number) end = doc.line(end.number - 1);
  while (end.number > l.number && !end.text.trim()) end = doc.line(end.number - 1);
  return end.number > l.number ? { kind: "li", key: "• " + plainLine(l.text), to: end.to } : null;
}

const foldRange = Prec.high(foldService.of((state, from) => {
  const l = state.doc.lineAt(from);
  const f = foldOf(state, l);
  return f ? { from: l.to, to: f.to } : null;
}));

const isFoldedAt = (state: EditorState, at: number) => {
  let on = false;
  foldedRanges(state).between(at, at, (a) => { if (a === at) on = true; });
  return on;
};

class Chevron extends WidgetType {
  readonly kind: "h" | "li";
  readonly folded: boolean;
  readonly at: number;
  readonly label: string;
  constructor(kind: "h" | "li", folded: boolean, at: number, label: string) { super(); this.kind = kind; this.folded = folded; this.at = at; this.label = label; }
  eq(o: Chevron) { return o.kind === this.kind && o.folded === this.folded && o.at === this.at && o.label === this.label; }
  toDOM() {
    const s = document.createElement("span");
    s.className = `cm-fold-chev cm-fold-${this.kind}${this.folded ? " folded" : ""}`;
    s.dataset.at = String(this.at);
    s.setAttribute("role", "button");
    s.setAttribute("aria-expanded", String(!this.folded));
    s.setAttribute("aria-label", `${this.folded ? "Open" : "Fold"} “${this.label}”`);
    return s;
  }
  ignoreEvent() { return false; }
}

function chevrons(view: EditorView): DecorationSet {
  const { state } = view;
  const out: Range<Decoration>[] = [];
  const cur = view.hasFocus ? state.doc.lineAt(state.selection.main.head).number : -1;
  for (const { from, to } of view.visibleRanges) {
    for (let p = from; p <= to;) {
      const l = state.doc.lineAt(p);
      p = l.to + 1;
      if (!HEADING.test(l.text) && !/^\s*(?:[-*+]|\d+[.)])[ \t]/.test(l.text)) continue;
      const f = foldOf(state, l);
      if (!f) continue;
      const folded = isFoldedAt(state, l.to);
      const w = new Chevron(f.kind, folded, l.from, f.key.replace(/^• /, ""));
      if (f.kind === "h") { out.push(Decoration.line({ class: "cm-fold-hl" }).range(l.from)); out.push(Decoration.widget({ widget: w, side: -1 }).range(l.to)); }
      else out.push(Decoration.widget({ widget: w, side: -1 }).range(l.from + /^\s*/.exec(l.text)![0].length));
      if (l.number === cur) out.push(Decoration.line({ class: "cm-fold-cur" }).range(l.from));
    }
  }
  return Decoration.set(out, true);
}

/** Fold or open the line at `at`. */
function toggle(view: EditorView, at: number) {
  const l = view.state.doc.lineAt(at);
  const f = foldOf(view.state, l);
  if (!f) return;
  const range = { from: l.to, to: f.to };
  view.dispatch({ effects: isFoldedAt(view.state, l.to) ? unfoldEffect.of(range) : foldEffect.of(range) });
}

/** The folded lines' keys. */
function foldedKeys(state: EditorState): Set<string> {
  const out = new Set<string>();
  foldedRanges(state).between(0, state.doc.length, (from) => {
    const f = foldOf(state, state.doc.lineAt(from));
    if (f) out.add(f.key);
  });
  return out;
}

/** Fold what the store says is folded on this page (once the text is parsed). */
function restore(view: EditorView, key: string) {
  const page = allFolds()[key] ?? {};
  const all = allFolds();
  const wantsLists = Object.keys(page).some((k) => k.startsWith("• "));
  const { state } = view;
  ensureSyntaxTree(state, state.doc.length, 300);
  const effects = [];
  for (let n = 1; n <= state.doc.lines; n++) {
    const l = state.doc.line(n);
    const heading = HEADING.test(l.text);
    if (!heading && !(wantsLists && /^\s*(?:[-*+]|\d+[.)])[ \t]/.test(l.text))) continue;
    const f = foldOf(state, l);
    if (f && isFolded(key, f.key, all) && !isFoldedAt(state, l.to)) effects.push(foldEffect.of({ from: l.to, to: f.to }));
  }
  if (effects.length) view.dispatch({ effects, annotations: restoring.of(true) });
}

/** Folding for the note at `key` (its path; no key: folding without keeping it). */
export function folding(key?: string) {
  const plugin = ViewPlugin.fromClass(class {
    decorations: DecorationSet;
    view: EditorView;
    timer = 0;
    touch = (e: TouchEvent) => {
      const el = e.target as HTMLElement;
      const hit = el.closest?.<HTMLElement>(".cm-fold-chev, .cm-fold-ph");
      if (!hit || e.touches.length > 1) return;
      e.preventDefault(); // no caret, no keyboard
      this.hit(hit);
    };
    constructor(view: EditorView) {
      this.view = view;
      this.decorations = chevrons(view);
      view.contentDOM.addEventListener("touchstart", this.touch, { passive: false });
      if (key) this.timer = window.setTimeout(() => restore(view, key));
    }
    hit(el: HTMLElement) {
      if (el.classList.contains("cm-fold-ph")) {
        const at = this.view.posAtDOM(el);
        foldedRanges(this.view.state).between(at, at, (from, to) => { this.view.dispatch({ effects: unfoldEffect.of({ from, to }) }); return false; });
      } else toggle(this.view, Number(el.dataset.at));
    }
    update(u: ViewUpdate) {
      const foldsChanged = u.startState.field(foldState, false) !== u.state.field(foldState, false);
      if (u.docChanged || u.viewportChanged || u.selectionSet || u.focusChanged || foldsChanged || syntaxTree(u.startState) !== syntaxTree(u.state)) this.decorations = chevrons(u.view);
      // keep what I folded or opened (not what restore did, nor a fold whose text was edited)
      if (key && foldsChanged && !u.transactions.some((t) => t.annotation(restoring))) {
        const was = foldedKeys(u.startState), now = foldedKeys(u.state);
        for (const k of now) if (!was.has(k)) setFolded(key, k, true);
        if (!u.docChanged) for (const k of was) if (!now.has(k)) setFolded(key, k, false);
      }
    }
    destroy() { clearTimeout(this.timer); this.view.contentDOM.removeEventListener("touchstart", this.touch); }
  }, {
    decorations: (v) => v.decorations,
    eventHandlers: {
      mousedown(e) {
        const hit = (e.target as HTMLElement).closest<HTMLElement>(".cm-fold-chev, .cm-fold-ph");
        if (!hit || e.button !== 0) return false;
        e.preventDefault();
        this.hit(hit);
        return true;
      },
    },
  });

  return [
    foldRange,
    codeFolding({
      placeholderDOM: () => {
        const s = document.createElement("span");
        s.className = "cm-fold-ph";
        s.textContent = "…";
        s.setAttribute("role", "button");
        s.setAttribute("aria-label", "Open the folded part");
        return s;
      },
    }),
    plugin,
    theme,
  ];
}

const chevron = (deg: number) => ({
  content: '""', display: "block", width: ".36em", height: ".36em", borderInlineEnd: "1.6px solid currentColor",
  borderBottom: "1.6px solid currentColor", rotate: `${deg}deg`, translate: deg === 45 ? "0 -.1em" : "0",
});

const theme = EditorView.baseTheme({
  ".cm-fold-chev": {
    display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: "var(--muted)",
    opacity: "0", pointerEvents: "none", userSelect: "none", WebkitUserSelect: "none", verticalAlign: "middle",
  },
  ".cm-fold-chev::before": chevron(45),
  ".cm-fold-chev.folded::before": chevron(-45),
  ".cm-line[dir=rtl] .cm-fold-chev.folded::before": chevron(135),
  ".cm-fold-chev.folded, .cm-fold-cur .cm-fold-chev": { opacity: "1", pointerEvents: "auto" },
  "@media (hover: hover)": {
    ".cm-line:hover .cm-fold-chev": { opacity: "1", pointerEvents: "auto" },
    ".cm-fold-chev:hover": { color: "var(--ink)" },
  },
  // a heading's: after its text, a tap target the heading's height
  ".cm-fold-h": { width: "1.3em", height: "1.1em", marginInlineStart: ".2em", fontSize: ".8em" },
  "@media (hover: none)": { ".cm-fold-h": { opacity: ".7", pointerEvents: "auto" } },
  // with a mouse, Bear's place: in the margin, left of the heading's level badge (the line is its box)
  "@media (hover: hover) and (pointer: fine)": {
    ".cm-fold-hl": { position: "relative" },
    ".cm-fold-h": { position: "absolute", insetInlineStart: "-42px", top: "var(--h-pad, 0px)", width: "18px", height: "1lh", margin: "0", fontSize: "1em" },
    ".cm-fold-h::before": { scale: ".75" },
  },
  // a list item's: in the margin before its bullet
  ".cm-fold-li": { position: "absolute", width: "1.3em", height: "1lh", marginInlineStart: "-1.3em", fontSize: ".9em" },
  ".cm-fold-ph": {
    display: "inline-block", marginInlineStart: ".4em", padding: "0 .5em", borderRadius: "999px", background: "var(--surface-2)",
    color: "var(--muted)", fontSize: ".8em", lineHeight: "1.5", cursor: "pointer", verticalAlign: "middle",
  },
});
