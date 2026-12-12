/* Live preview, the way Obsidian has it: while writing, Markdown's marks are hidden on every line but the ones the
   cursor or selection is on, so the note reads formatted as it's written and a line shows its Markdown again when the
   cursor comes to it. Nothing in the text changes: these are only decorations (the Aa panel's Editor switch turns
   them off, src/lib/reading.ts).

   - Headings: the `#`s go; the line keeps its heading size (the highlight style).
   - **bold**, *italic*, ~~struck~~, `code`, ==highlight==: the marks go, the styling stays.
   - [text](url): the text as a link; [[Note]] and [[Note|shown]]: the name (or what's shown) as a link. ⌘-click (Ctrl on
     other systems) opens it; a plain click puts the cursor there, as everywhere else in the editor.
   - Lists: `-` `*` `+` become a bullet; `- [ ]` a box that ticks with a tap (the line's text struck once done).
   - Quotes: a bar down the side instead of `>`; a callout's `[!tip]` becomes its kind, the title bold.
   - `---` a rule; fenced code on a tinted ground.
   Embeds (`![[…]]`), images, tables, footnotes and tags stay as written. */
import { syntaxTree } from "@codemirror/language";
import type { Range } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import type { SyntaxNode } from "@lezer/common";

const hide = Decoration.replace({});
const line = (cls: string) => Decoration.line({ class: cls });
const mark = (cls: string, attributes?: Record<string, string>) => Decoration.mark({ class: cls, attributes });

class Bullet extends WidgetType {
  eq() { return true; }
  toDOM() { const s = document.createElement("span"); s.className = "cm-lp-bullet"; s.textContent = "•"; return s; }
}

class TaskBox extends WidgetType {
  readonly done: boolean;
  readonly at: number;
  constructor(done: boolean, at: number) { super(); this.done = done; this.at = at; }
  eq(o: TaskBox) { return o.done === this.done && o.at === this.at; }
  toDOM() {
    const s = document.createElement("span");
    s.className = `cm-lp-task${this.done ? " done" : ""}`;
    s.setAttribute("role", "checkbox");
    s.setAttribute("aria-checked", String(this.done));
    s.setAttribute("aria-label", this.done ? "Done" : "To do");
    s.dataset.at = String(this.at);
    return s;
  }
  ignoreEvent() { return false; }
}

class Label extends WidgetType {
  readonly text: string;
  readonly cls: string;
  constructor(text: string, cls: string) { super(); this.text = text; this.cls = cls; }
  eq(o: Label) { return o.text === this.text && o.cls === this.cls; }
  toDOM() { const s = document.createElement("span"); s.className = this.cls; s.textContent = this.text; return s; }
}

const inCode = (n: SyntaxNode | null) => {
  for (let x = n; x; x = x.parent) if (x.name === "InlineCode" || x.name === "FencedCode" || x.name === "CodeBlock" || x.name === "CodeText") return true;
  return false;
};

/** The line numbers the selection is on (none while the editor doesn't have focus: everything reads formatted). */
function revealedLines(view: EditorView): Set<number> {
  const out = new Set<number>();
  if (!view.hasFocus) return out;
  for (const r of view.state.selection.ranges) {
    const a = view.state.doc.lineAt(r.from).number, b = view.state.doc.lineAt(r.to).number;
    for (let n = a; n <= b; n++) out.add(n);
  }
  return out;
}

const WIKI = /(!?)\[\[([^\]|\n]+?)(?:\|([^\]\n]+?))?\]\]/g;
const HL = /==(?=\S)([^=\n]+?)==/g;
const CALLOUT = /^(\s*>\s*)\[!([\w-]+)\][+-]?\s*/;

function build(view: EditorView): DecorationSet {
  const { state } = view;
  const doc = state.doc;
  const shown = revealedLines(view);
  const out: Range<Decoration>[] = [];
  const open = (pos: number) => !shown.has(doc.lineAt(pos).number);
  const tree = syntaxTree(state);

  for (const { from, to } of view.visibleRanges) {
    tree.iterate({
      from, to,
      enter: (n) => {
        const name = n.name;
        if (name.startsWith("ATXHeading")) {
          const level = name.slice(-1);
          out.push(line(`cm-lp-h cm-lp-h${level}`).range(doc.lineAt(n.from).from));
          return;
        }
        if (name === "HeaderMark" && n.node.parent?.name.startsWith("ATXHeading")) {
          if (!open(n.from)) return;
          // the #s and the space after them (closing #s at the end too)
          const l = doc.lineAt(n.from);
          let end = n.to;
          while (end < l.to && doc.sliceString(end, end + 1) === " ") end++;
          if (n.from === l.from || doc.sliceString(l.from, n.from).trim() === "") out.push(hide.range(n.from, end));
          else out.push(hide.range(Math.max(l.from, n.from - (doc.sliceString(n.from - 1, n.from) === " " ? 1 : 0)), n.to));
          return;
        }
        if (name === "EmphasisMark" || name === "StrikethroughMark") {
          if (open(n.from)) out.push(hide.range(n.from, n.to));
          return;
        }
        if (name === "InlineCode") {
          out.push(mark("cm-lp-code").range(n.from, n.to));
          if (open(n.from)) {
            const marks = n.node.getChildren("CodeMark");
            for (const m of marks) out.push(hide.range(m.from, m.to));
          }
          return false;
        }
        if (name === "FencedCode" || name === "CodeBlock") {
          for (let p = n.from; p <= n.to;) {
            const l = doc.lineAt(p);
            out.push(line("cm-lp-codeblock").range(l.from));
            p = l.to + 1;
          }
          return false;
        }
        if (name === "Link") {
          const marks = n.node.getChildren("LinkMark");
          const paren = marks.find((m) => doc.sliceString(m.from, m.to) === "(");
          const close = marks.find((m) => doc.sliceString(m.from, m.to) === "]");
          // only [text](url): `[[Note]]` and a callout's `[!tip]` parse as bare brackets
          if (!paren || !close || marks[0].from !== n.from) return false;
          const url = n.node.getChild("URL");
          if (close.from > n.from + 1) out.push(mark("cm-lp-link", url ? { "data-lp-href": doc.sliceString(url.from, url.to) } : undefined).range(n.from + 1, close.from));
          if (open(n.from)) { out.push(hide.range(n.from, n.from + 1)); out.push(hide.range(close.from, n.to)); }
          return false;
        }
        if (name === "Image") return false;
        if (name === "ListItem") {
          const lm = n.node.getChild("ListMark");
          if (!lm || !open(lm.from)) return;
          const task = n.node.getChild("Task");
          const tm = task?.getChild("TaskMarker");
          const bullet = n.node.parent?.name === "BulletList";
          if (tm && tm.from === lm.to + 1) {
            const done = /x/i.test(doc.sliceString(tm.from, tm.to));
            const after = doc.sliceString(tm.to, tm.to + 1) === " " ? tm.to + 1 : tm.to; // the space after it too, so a done line's strike starts at its text
            out.push(Decoration.replace({ widget: new TaskBox(done, tm.from + 1) }).range(lm.from, after));
            if (done) out.push(line("cm-lp-done").range(doc.lineAt(lm.from).from));
          } else if (bullet) {
            out.push(Decoration.replace({ widget: new Bullet() }).range(lm.from, lm.to));
          }
          return;
        }
        if (name === "Blockquote") {
          for (let p = n.from; p <= n.to;) {
            const l = doc.lineAt(p);
            out.push(line("cm-lp-quote").range(l.from));
            p = l.to + 1;
          }
          return;
        }
        if (name === "QuoteMark") {
          if (!open(n.from)) return;
          const end = doc.sliceString(n.to, n.to + 1) === " " ? n.to + 1 : n.to;
          const l = doc.lineAt(n.from);
          const c = CALLOUT.exec(l.text);
          if (c && l.from + c[1].length === end) {
            const kind = c[2].charAt(0).toUpperCase() + c[2].slice(1).toLowerCase();
            const rest = l.text.slice(c[0].length).trim();
            out.push(Decoration.replace({ widget: new Label(rest ? `${kind} · ` : kind, "cm-lp-callout") }).range(n.from, l.from + c[0].length));
            out.push(line("cm-lp-callout-title").range(l.from));
          } else out.push(hide.range(n.from, end));
          return;
        }
        if (name === "HorizontalRule") {
          if (open(n.from)) { out.push(line("cm-lp-hr").range(doc.lineAt(n.from).from)); out.push(hide.range(n.from, n.to)); }
          return;
        }
      },
    });

    // what the Markdown grammar doesn't know: [[links]] and ==highlights==, line by line, outside code
    for (let p = from; p <= to;) {
      const l = doc.lineAt(p);
      const hidden = open(l.from);
      if (l.text.includes("[[")) {
        for (const m of l.text.matchAll(WIKI)) {
          const at = l.from + m.index!;
          if (m[1] || inCode(tree.resolveInner(at, 1))) continue; // an embed stays as written
          const target = m[2].trim();
          const nameFrom = at + 2, nameTo = nameFrom + m[2].length;
          const end = at + m[0].length;
          if (m[3] != null) {
            const showFrom = nameTo + 1;
            out.push(mark("cm-wl cm-lp-wl", { "data-lp-target": target }).range(showFrom, end - 2));
            if (hidden) { out.push(hide.range(at, showFrom)); out.push(hide.range(end - 2, end)); }
          } else {
            out.push(mark("cm-wl cm-lp-wl", { "data-lp-target": target }).range(nameFrom, nameTo));
            if (hidden) { out.push(hide.range(at, nameFrom)); out.push(hide.range(end - 2, end)); }
          }
        }
      }
      if (l.text.includes("==")) {
        for (const m of l.text.matchAll(HL)) {
          const at = l.from + m.index!;
          if (inCode(tree.resolveInner(at, 1))) continue;
          const end = at + m[0].length;
          out.push(mark("cm-lp-hl").range(at + 2, end - 2));
          if (hidden) { out.push(hide.range(at, at + 2)); out.push(hide.range(end - 2, end)); }
        }
      }
      p = l.to + 1;
    }
  }
  return Decoration.set(out, true);
}

/** A tap or click on a link opens it: a [[link]] in the app, a web link outside it (PLAN.md §31, as in Bear). */
function follow(el: HTMLElement, open: (target: string) => void): boolean {
  const wl = el.closest<HTMLElement>("[data-lp-target]");
  if (wl) { open(wl.dataset.lpTarget!); return true; }
  const a = el.closest<HTMLElement>("[data-lp-href]");
  if (a && /^https?:\/\//i.test(a.dataset.lpHref!)) { window.open(a.dataset.lpHref, "_blank", "noopener"); return true; }
  return false;
}

/** Tick or untick the box at `at` (the character between `[` and `]`). */
function tick(view: EditorView, box: HTMLElement) {
  const at = Number(box.dataset.at);
  const ch = view.state.sliceDoc(at, at + 1);
  if (ch === " " || ch.toLowerCase() === "x") view.dispatch({ changes: { from: at, to: at + 1, insert: ch === " " ? "x" : " " }, userEvent: "input.task" });
}

/** Live preview; `openLink` opens a [[link]]'s target. */
export function livePreview(openLink: (target: string) => void) {
  const plugin = ViewPlugin.fromClass(class {
    decorations: DecorationSet;
    // a tap on a box ticks it: stopped at touchstart, before iOS puts the caret there (which shows the line's Markdown)
    touch = (e: TouchEvent) => {
      const el = e.target as HTMLElement;
      const box = el.closest?.<HTMLElement>(".cm-lp-task");
      if (e.touches.length > 1) { this.press = null; return; }
      const t = e.touches[0];
      // a link: followed on a tap that didn't move (touchend), so a swipe that starts on one still scrolls
      this.press = el.closest?.("[data-lp-target], [data-lp-href]") ? { x: t.clientX, y: t.clientY, at: Date.now() } : null;
      if (!box) return;
      e.preventDefault();
      tick(this.view, box);
    };
    press: { x: number; y: number; at: number } | null = null;
    touchEnd = (e: TouchEvent) => {
      const p = this.press;
      this.press = null;
      const t = e.changedTouches[0];
      if (!p || !t || Math.hypot(t.clientX - p.x, t.clientY - p.y) > 10 || Date.now() - p.at > 600) return;
      // no caret and no keyboard: the link opens
      if (follow(e.target as HTMLElement, this.openLink)) e.preventDefault();
    };
    openLink: (target: string) => void = openLink;
    view: EditorView;
    constructor(view: EditorView) {
      this.view = view;
      this.decorations = build(view);
      view.contentDOM.addEventListener("touchstart", this.touch, { passive: false });
      view.contentDOM.addEventListener("touchend", this.touchEnd, { passive: false });
    }
    update(u: ViewUpdate) {
      if (u.docChanged || u.viewportChanged || u.selectionSet || u.focusChanged || syntaxTree(u.startState) !== syntaxTree(u.state)) this.decorations = build(u.view);
    }
    destroy() { this.view.contentDOM.removeEventListener("touchstart", this.touch); this.view.contentDOM.removeEventListener("touchend", this.touchEnd); }
  }, { decorations: (v) => v.decorations });

  const events = EditorView.domEventHandlers({
    mousedown(e, view) {
      const el = e.target as HTMLElement;
      const box = el.closest<HTMLElement>(".cm-lp-task");
      if (box) {
        // tick the box without moving the cursor (which would show the line's Markdown)
        tick(view, box);
        e.preventDefault();
        return true;
      }
      if (e.button === 0 && !e.shiftKey && follow(el, openLink)) { e.preventDefault(); return true; }
      return false;
    },
  });

  return [plugin, events, theme];
}

const theme = EditorView.baseTheme({
  ".cm-lp-bullet": { display: "inline-block", width: "1.1em", color: "var(--muted)", textAlign: "center" },
  ".cm-lp-task": {
    display: "inline-block", width: "1.05em", height: "1.05em", margin: "0 .45em 0 .05em", verticalAlign: "-.15em",
    border: "1.5px solid var(--muted)", borderRadius: "5px", cursor: "pointer", boxSizing: "border-box",
  },
  ".cm-lp-task.done": {
    background: "var(--accent) url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M3.5 8.5l3 3 6-7' fill='none' stroke='white' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\") center/100% no-repeat",
    borderColor: "var(--accent)",
  },
  ".cm-lp-done": { color: "var(--muted)", textDecoration: "line-through", textDecorationColor: "color-mix(in srgb, var(--muted) 60%, transparent)" },
  ".cm-lp-link, .cm-lp-wl": { color: "var(--accent)", textDecoration: "underline", textDecorationColor: "color-mix(in srgb, var(--accent) 40%, transparent)", textUnderlineOffset: "2px" },
  ".cm-lp-code": { background: "var(--surface-2)", borderRadius: "4px", padding: "1px 3px" },
  ".cm-lp-codeblock": { background: "var(--surface-2)", fontFamily: "ui-monospace, 'SF Mono', Menlo, monospace", fontSize: ".9em", paddingInline: "10px !important" },
  ".cm-lp-hl": { background: "color-mix(in srgb, var(--s4) 35%, transparent)", borderRadius: "3px", padding: "0 1px" },
  ".cm-lp-quote": { borderInlineStart: "3px solid var(--line)", paddingInlineStart: "12px !important", color: "var(--muted)" },
  ".cm-lp-callout-title": { fontWeight: "650", color: "var(--ink)" },
  ".cm-lp-callout": { color: "var(--accent)", fontWeight: "650" },
  ".cm-lp-hr": { backgroundImage: "linear-gradient(var(--line), var(--line))", backgroundSize: "100% 1px", backgroundPosition: "center", backgroundRepeat: "no-repeat" },
});
