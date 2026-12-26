/* Live preview, the way Bear has it (PLAN.md §32): the note reads formatted while it's written. Nothing in the text
   changes: these are only decorations (the Aa panel's Editor switch turns them off, src/lib/reading.ts).

   - Headings never show their `#`s; on the cursor's line (and under a hovering mouse) a badge in the margin says the
     level, and a tap on it offers Heading 1 / 2 / 3 / Text. Backspace at a heading's start makes it text.
   - Lists: `-` `*` `+` are never shown, a bullet in the accent colour instead (hollow one level down, filled again the
     next); `- [ ]` a box that ticks with a tap (the line struck once done); numbers stay, in the accent colour.
     Backspace at an item's start moves it out a level, or makes it text at the top level.
   - **bold**, *italic*, ~~struck~~, `code`, ==highlight==, [text](url), [[Note]]: the marks show only while the cursor
     is inside that span; elsewhere the styling alone. A link to a note that doesn't exist yet is dimmed.
   - A tap on a link or a #tag opens it (unless the cursor is already in it: then it's being edited). Bear's links: the
     accent colour, no underline, and after a web link a pencil that opens Edit Link (its text, its address, Show
     preview). A link with the title "preview" (`[text](url "preview")`, still a plain link in Obsidian) is drawn as a
     card: the saved link's picture when the vault has that address, its text and its site.
   - Quotes: a bar down the side instead of `>`; a callout's `[!tip]` becomes its kind, the title bold.
   - `---` a rule; fenced code on a tinted ground.
   - Hidden marks are atomic (the cursor steps over them), and the cursor never lands before a line's hidden prefix
     (a heading's `#`s, a bullet, a quote's `>`), so typing there can't break the line's Markdown. */
import { syntaxTree } from "@codemirror/language";
import { EditorSelection, EditorState, Prec, RangeSet, type Range, type Transaction } from "@codemirror/state";
import { Decoration, EditorView, keymap, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import type { SyntaxNode } from "@lezer/common";
import { TAG_RE, toggleStep } from "../../../shared/vault.ts";
import { calloutFamily } from "../../lib/markdown";
import type { LinkInfo } from "../../lib/linkinfo";

export type PreviewHost = {
  /** opens a [[link]]'s target */
  openLink: (target: string) => void;
  /** opens a #tag */
  openTag: (tag: string) => void;
  /** whether a [[link]]'s target is a page (else it's dimmed) */
  exists: (target: string) => boolean;
  /** whether a ticked box sinks below the unticked ones, as in the reading view (notes, journal, topics) */
  sink?: () => boolean;
  /** a web address's picture and site, from the vault's saved link with that address (a link's preview card) */
  linkInfo?: (url: string) => LinkInfo | undefined;
};

const hideDeco = Decoration.replace({});
const line = (cls: string) => Decoration.line({ class: cls });
const mark = (cls: string, attributes?: Record<string, string>) => Decoration.mark({ class: cls, attributes });

class Bullet extends WidgetType {
  readonly depth: number;
  constructor(depth: number) { super(); this.depth = depth; }
  eq(o: Bullet) { return o.depth === this.depth; }
  toDOM() { const s = document.createElement("span"); s.className = `cm-lp-bullet${this.depth % 2 ? " hollow" : ""}`; s.setAttribute("aria-hidden", "true"); return s; }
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

/** The pencil after a web link: a tap opens Edit Link for the link at [from, to]. */
class LinkEdit extends WidgetType {
  readonly from: number;
  readonly to: number;
  constructor(from: number, to: number) { super(); this.from = from; this.to = to; }
  eq(o: LinkEdit) { return o.from === this.from && o.to === this.to; }
  toDOM() {
    const s = document.createElement("span");
    s.className = "cm-lp-linkedit";
    s.dataset.from = String(this.from);
    s.dataset.to = String(this.to);
    s.setAttribute("role", "button");
    s.setAttribute("aria-label", "Edit link");
    return s;
  }
  ignoreEvent() { return false; }
}

/** A link with "preview" as its title: a card (the saved link's picture, the text, the site) with the pencil. */
class LinkCard extends WidgetType {
  readonly text: string;
  readonly href: string;
  readonly from: number;
  readonly to: number;
  readonly info: LinkInfo | undefined;
  constructor(text: string, href: string, from: number, to: number, info?: LinkInfo) { super(); this.text = text; this.href = href; this.from = from; this.to = to; this.info = info; }
  eq(o: LinkCard) { return o.text === this.text && o.href === this.href && o.from === this.from && o.to === this.to && o.info?.image === this.info?.image && o.info?.site === this.info?.site; }
  toDOM() {
    const card = document.createElement("span");
    card.className = "cm-lp-card";
    card.dataset.lpHref = this.href;
    card.setAttribute("role", "link");
    if (this.info?.image) {
      const img = document.createElement("img");
      img.src = this.info.image;
      img.alt = "";
      img.loading = "lazy";
      img.referrerPolicy = "no-referrer";
      img.onerror = () => img.remove();
      card.append(img);
    }
    const t = document.createElement("span");
    t.className = "cm-lp-card-t";
    t.dir = "auto";
    t.textContent = this.text || this.href;
    const h = document.createElement("span");
    h.className = "cm-lp-card-h";
    h.textContent = this.info?.site || hostOf(this.href);
    card.append(t, h, new LinkEdit(this.from, this.to).toDOM());
    return card;
  }
  ignoreEvent() { return false; }
}
const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; } };

/** The heading's level in the margin; a tap opens the level menu. */
class Badge extends WidgetType {
  readonly level: number;
  readonly at: number;
  constructor(level: number, at: number) { super(); this.level = level; this.at = at; }
  eq(o: Badge) { return o.level === this.level && o.at === this.at; }
  toDOM() {
    const s = document.createElement("span");
    s.className = "cm-lp-hbadge";
    const t = document.createElement("span");
    t.textContent = `H${this.level}`;
    s.append(t);
    s.dataset.at = String(this.at);
    s.setAttribute("role", "button");
    s.setAttribute("aria-label", `Heading ${this.level}: change`);
    return s;
  }
  ignoreEvent() { return false; }
}

const inCode = (n: SyntaxNode | null) => {
  for (let x = n; x; x = x.parent) if (x.name === "InlineCode" || x.name === "FencedCode" || x.name === "CodeBlock" || x.name === "CodeText") return true;
  return false;
};
const inLinkUrl = (n: SyntaxNode | null) => {
  for (let x = n; x; x = x.parent) if (x.name === "URL" || x.name === "Link" || x.name === "Image" || x.name === "Autolink") return true;
  return false;
};

/** Whether line `n` is in a `## Cards` section (it ends at the next # or ## heading), as shared/cards.ts reads it. */
function inCards(doc: { line: (n: number) => { text: string } }, n: number): boolean {
  for (let i = n - 1; i >= 1; i--) {
    const m = /^(#{1,6})\s+(.*)$/.exec(doc.line(i).text);
    if (m && m[1].length <= 2) return /^cards\s*$/i.test(m[2]);
  }
  return false;
}

const WIKI = /(!?)\[\[([^\]|\n]+?)(?:\|([^\]\n]+?))?\]\]/g;
const HL = /==(?=\S)([^=\n]+?)==/g;
const CALLOUT = /^(\s*>\s*)\[!([\w-]+)\][+-]?\s*/;

function build(view: EditorView, host: PreviewHost): { deco: DecorationSet; atoms: RangeSet<Decoration> } {
  const { state } = view;
  const doc = state.doc;
  const focused = view.hasFocus;
  const ranges = state.selection.ranges;
  /** whether the selection touches [from, to] (never while the editor doesn't have focus) */
  const near = (from: number, to: number) => focused && ranges.some((r) => r.from <= to && r.to >= from);
  const cursorLine = focused ? doc.lineAt(state.selection.main.head).number : -1;
  const out: Range<Decoration>[] = [];
  const atoms: Range<Decoration>[] = [];
  const hide = (from: number, to: number) => { if (to > from) { out.push(hideDeco.range(from, to)); atoms.push(hideDeco.range(from, to)); } };
  const replace = (w: WidgetType, from: number, to: number) => { const d = Decoration.replace({ widget: w }); out.push(d.range(from, to)); atoms.push(d.range(from, to)); };
  const tree = syntaxTree(state);

  for (const { from, to } of view.visibleRanges) {
    tree.iterate({
      from, to,
      enter: (n) => {
        const name = n.name;
        if (name.startsWith("ATXHeading")) {
          const level = Number(name.slice(-1));
          const l = doc.lineAt(n.from);
          out.push(line(`cm-lp-h${l.number === cursorLine ? " cm-lp-hcur" : ""}`).range(l.from));
          out.push(Decoration.widget({ widget: new Badge(level, l.from), side: -1 }).range(l.from));
          return;
        }
        if (name === "HeaderMark" && n.node.parent?.name.startsWith("ATXHeading")) {
          const l = doc.lineAt(n.from);
          if (n.from === l.from || doc.sliceString(l.from, n.from).trim() === "") {
            // the leading #s and the space after them: never shown
            let end = n.to;
            while (end < l.to && /[ \t]/.test(doc.sliceString(end, end + 1))) end++;
            hide(l.from, end);
          } else if (!near(n.from, n.to)) {
            hide(Math.max(l.from, n.from - (doc.sliceString(n.from - 1, n.from) === " " ? 1 : 0)), n.to); // closing #s
          }
          return;
        }
        if (name === "Emphasis" || name === "StrongEmphasis" || name === "Strikethrough") {
          if (!near(n.from, n.to)) for (const m of n.node.getChildren(name === "Strikethrough" ? "StrikethroughMark" : "EmphasisMark")) hide(m.from, m.to);
          return;
        }
        if (name === "InlineCode") {
          out.push(mark("cm-lp-code").range(n.from, n.to));
          if (!near(n.from, n.to)) for (const m of n.node.getChildren("CodeMark")) hide(m.from, m.to);
          return false;
        }
        if (name === "FencedCode" || name === "CodeBlock") {
          // Bear's code block: a box, the ``` lines hidden while the selection is outside it (the opening one keeps the
          // language as a small label)
          const first = doc.lineAt(n.from).number, last = doc.lineAt(n.to).number;
          const fenced = name === "FencedCode" && !near(n.from, n.to);
          const closed = fenced && last > first && /^\s*(`{3,}|~{3,})\s*$/.test(doc.line(last).text);
          for (let i = first; i <= last; i++) {
            const l = doc.line(i);
            const fence = fenced && (i === first || (closed && i === last));
            out.push(line(`cm-lp-codeblock${i === first ? " cm-lp-cbfirst" : ""}${i === last ? " cm-lp-cblast" : ""}${fence ? " cm-lp-fence" : ""}`).range(l.from));
            if (!fence || l.to === l.from) continue;
            const info = i === first ? n.node.getChild("CodeInfo") : null;
            if (info) replace(new Label(doc.sliceString(info.from, info.to), "cm-lp-lang"), l.from, l.to);
            else hide(l.from, l.to);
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
          const href = url ? doc.sliceString(url.from, url.to) : "";
          const web = /^https?:\/\//i.test(href);
          const editing = near(n.from, n.to);
          const title = n.node.getChild("LinkTitle");
          if (web && !editing && title && /^.preview.$/i.test(doc.sliceString(title.from, title.to))) {
            replace(new LinkCard(doc.sliceString(n.from + 1, close.from), href, n.from, n.to, host.linkInfo?.(href)), n.from, n.to);
            return false;
          }
          if (close.from > n.from + 1) out.push(mark(`cm-lp-link${editing ? " cm-lp-open" : ""}`, url ? { "data-lp-href": doc.sliceString(url.from, url.to) } : undefined).range(n.from + 1, close.from));
          if (!editing) {
            hide(n.from, n.from + 1); hide(close.from, n.to);
            // Bear's pencil after a web link: Edit Link
            if (web) out.push(Decoration.widget({ widget: new LinkEdit(n.from, n.to), side: -1 }).range(close.from));
          }
          return false;
        }
        if (name === "Image") return false;
        if (name === "ListItem") {
          const lm = n.node.getChild("ListMark");
          if (!lm) return;
          let depth = 0;
          for (let x = n.node.parent; x; x = x.parent) if (x.name === "BulletList" || x.name === "OrderedList") depth++;
          const task = n.node.getChild("Task");
          const tm = task?.getChild("TaskMarker");
          const bullet = n.node.parent?.name === "BulletList";
          if (tm && tm.from === lm.to + 1) {
            const done = /x/i.test(doc.sliceString(tm.from, tm.to));
            const after = doc.sliceString(tm.to, tm.to + 1) === " " ? tm.to + 1 : tm.to; // the space after it too, so a done line's strike starts at its text
            if (bullet) replace(new TaskBox(done, tm.from + 1), lm.from, after);
            else { out.push(mark("cm-lp-num").range(lm.from, lm.to)); replace(new TaskBox(done, tm.from + 1), tm.from, after); }
            if (done) out.push(line("cm-lp-done").range(doc.lineAt(lm.from).from));
          } else if (bullet) {
            const after = doc.sliceString(lm.to, lm.to + 1) === " " ? lm.to + 1 : lm.to;
            replace(new Bullet(depth - 1), lm.from, after);
          } else {
            out.push(mark("cm-lp-num").range(lm.from, lm.to));
          }
          return;
        }
        if (name === "Blockquote") {
          // a callout gets its family's colour as a box, like the reading view's
          const first = doc.lineAt(n.from), last = doc.lineAt(n.to);
          const c = CALLOUT.exec(first.text);
          const box = c ? ` cm-lp-cbox callout-${calloutFamily(c[2])}` : "";
          for (let p = n.from; p <= n.to;) {
            const l = doc.lineAt(p);
            out.push(line(`cm-lp-quote${box}${box && l.number === first.number ? " cm-lp-cfirst" : ""}${box && l.number === last.number ? " cm-lp-clast" : ""}`).range(l.from));
            p = l.to + 1;
          }
          return;
        }
        if (name === "QuoteMark") {
          const end = doc.sliceString(n.to, n.to + 1) === " " ? n.to + 1 : n.to;
          const l = doc.lineAt(n.from);
          const c = CALLOUT.exec(l.text);
          if (c && l.from + c[1].length === end) {
            out.push(line("cm-lp-callout-title").range(l.from));
            if (near(end, l.from + c[0].length)) { hide(n.from, end); return; }
            const kind = c[2].charAt(0).toUpperCase() + c[2].slice(1).toLowerCase();
            const rest = l.text.slice(c[0].length).trim();
            replace(new Label(rest ? `${kind} · ` : kind, "cm-lp-callout"), n.from, l.from + c[0].length);
          } else hide(n.from, end);
          return;
        }
        if (name === "HorizontalRule") {
          if (!near(n.from, n.to)) { out.push(line("cm-lp-hr").range(doc.lineAt(n.from).from)); hide(n.from, n.to); }
          return;
        }
      },
    });

    // what the Markdown grammar doesn't know: [[links]], ==highlights==, #tags, footnotes and card lines, line by line,
    // outside code
    let cards = inCards(doc, doc.lineAt(from).number);
    for (let p = from; p <= to;) {
      const l = doc.lineAt(p);
      const hd = /^(#{1,6})\s+(.*)$/.exec(l.text);
      if (hd && hd[1].length <= 2) cards = /^cards\s*$/i.test(hd[2]);
      else if (cards && l.text.includes("::")) {
        // `Question::Answer` reads "Question → Answer"
        const m = /^(\s*(?:[-*+]\s+)?)(.*?)(:{2,3})(?=\S|\s*$)/.exec(l.text);
        if (m && m[2].trim()) {
          const at = l.from + m[1].length + m[2].length;
          if (!near(at, at + m[3].length)) replace(new Label("→", "cm-lp-qa"), at, at + m[3].length);
        }
      }
      if (l.text.includes("[^")) {
        const def = /^\[\^([^\]\s]+)\]:\s?/.exec(l.text);
        if (def && !inCode(tree.resolveInner(l.from, 1))) {
          if (!near(l.from, l.from + def[0].length)) replace(new Label(`${def[1]}.`, "cm-lp-fndef"), l.from, l.from + def[0].length);
        }
        for (const m of l.text.matchAll(/\[\^([^\]\s]+)\](?!:)/g)) {
          const at = l.from + m.index!;
          if (def && m.index === 0) continue;
          if (inCode(tree.resolveInner(at, 1)) || near(at, at + m[0].length)) continue;
          replace(new Label(m[1], "cm-lp-fn"), at, at + m[0].length);
        }
      }
      if (l.text.includes("[[")) {
        for (const m of l.text.matchAll(WIKI)) {
          const at = l.from + m.index!;
          if (m[1] || inCode(tree.resolveInner(at, 1))) continue; // an embed stays as written
          const target = m[2].trim();
          const nameFrom = at + 2, nameTo = nameFrom + m[2].length;
          const end = at + m[0].length;
          const editing = near(at, end);
          const cls = `cm-wl cm-lp-wl${editing ? " cm-lp-open" : ""}${host.exists(target) ? "" : " cm-lp-missing"}`;
          if (m[3] != null) {
            const showFrom = nameTo + 1;
            out.push(mark(cls, { "data-lp-target": target }).range(showFrom, end - 2));
            if (!editing) { hide(at, showFrom); hide(end - 2, end); }
          } else {
            out.push(mark(cls, { "data-lp-target": target }).range(nameFrom, nameTo));
            if (!editing) { hide(at, nameFrom); hide(end - 2, end); }
          }
        }
      }
      if (l.text.includes("==")) {
        for (const m of l.text.matchAll(HL)) {
          const at = l.from + m.index!;
          if (inCode(tree.resolveInner(at, 1))) continue;
          const end = at + m[0].length;
          // Bear's: while editing it, the == marks sit in the green too, muted
          if (near(at, end)) {
            out.push(mark("cm-lp-hl cm-lp-hl-open").range(at, end));
            out.push(mark("cm-lp-hl-eq").range(at, at + 2), mark("cm-lp-hl-eq").range(end - 2, end));
          }
          else { out.push(mark("cm-lp-hl").range(at + 2, end - 2)); hide(at, at + 2); hide(end - 2, end); }
        }
      }
      if (l.text.includes("#")) {
        for (const m of l.text.matchAll(TAG_RE)) {
          const at = l.from + m.index! + m[1].length;
          const end = at + 1 + m[2].length;
          const node = tree.resolveInner(at, 1);
          if (inCode(node) || inLinkUrl(node) || node.name === "HeaderMark") continue;
          out.push(mark(`cm-lp-tag${near(at, end) ? " cm-lp-open" : ""}`, { "data-lp-tag": m[2].replace(/\/+$/, "") }).range(at, end));
        }
      }
      p = l.to + 1;
    }
  }
  return { deco: Decoration.set(out, true), atoms: Decoration.set(atoms, true) };
}

/** A tap or click on a link or tag opens it: a [[link]] or #tag in the app, a web link outside it (PLAN.md §32, as in
    Bear). Not while the cursor is in it: then it's being edited. */
function follow(el: HTMLElement, host: PreviewHost): boolean {
  const t = el.closest<HTMLElement>("[data-lp-target], [data-lp-href], [data-lp-tag]");
  if (!t || t.classList.contains("cm-lp-open")) return false;
  if (t.dataset.lpTarget != null) { host.openLink(t.dataset.lpTarget); return true; }
  if (t.dataset.lpTag != null) { host.openTag(t.dataset.lpTag); return true; }
  if (/^https?:\/\//i.test(t.dataset.lpHref!)) { window.open(t.dataset.lpHref, "_blank", "noopener"); return true; }
  // the mail or phone app, through a real link (src/lib/externalLinks.ts sees those)
  if (/^(?:mailto|tel):/i.test(t.dataset.lpHref!)) { const a = document.createElement("a"); a.href = t.dataset.lpHref!; document.body.append(a); a.click(); a.remove(); return true; }
  return false;
}

/** Tick or untick the box at `at` (the character between `[` and `]`); where ticked items sink, the item moves (with
    its sub-items) as `toggleStep` moves it in the reading view, as one change. */
export function tick(view: EditorView, box: HTMLElement | number, sink = false) {
  const at = typeof box === "number" ? box : Number(box.dataset.at);
  const ch = view.state.sliceDoc(at, at + 1);
  if (ch !== " " && ch.toLowerCase() !== "x") return;
  if (sink) {
    const doc = view.state.doc.toString();
    const next = toggleStep(doc, view.state.doc.lineAt(at).number - 1, true);
    if (next !== doc) {
      let a = 0;
      while (a < doc.length && a < next.length && doc[a] === next[a]) a++;
      let b = 0;
      while (b < doc.length - a && b < next.length - a && doc[doc.length - 1 - b] === next[next.length - 1 - b]) b++;
      view.dispatch({ changes: { from: a, to: doc.length - b, insert: next.slice(a, next.length - b) }, userEvent: "input.task" });
      return;
    }
  }
  view.dispatch({ changes: { from: at, to: at + 1, insert: ch === " " ? "x" : " " }, userEvent: "input.task" });
}

const HEADING = /^(\s{0,3})(#{1,6})(?:[ \t]+|$)/;

/** Make the line at `at` a heading of `level` (0: text). */
export function setHeading(view: EditorView, at: number, level: number) {
  const l = view.state.doc.lineAt(at);
  const m = HEADING.exec(l.text);
  const from = l.from + (m ? m[1].length : 0), to = m ? l.from + m[0].length : l.from;
  const insert = level ? "#".repeat(level) + " " : "";
  const cursor = from + insert.length + Math.max(0, view.state.selection.main.head - to);
  view.dispatch({ changes: { from, to, insert }, selection: { anchor: Math.min(cursor, from + insert.length + (l.to - to)) }, userEvent: "input.heading" });
}

/** The level menu under a heading's badge: Heading 1, 2, 3 and Text. */
function openHeadingMenu(view: EditorView, badge: HTMLElement) {
  closeHeadingMenu(view);
  const at = Number(badge.dataset.at);
  const cur = HEADING.exec(view.state.doc.lineAt(at).text)?.[2].length ?? 0;
  const menu = document.createElement("div");
  menu.className = "cm-lp-hmenu";
  menu.setAttribute("role", "menu");
  for (const [level, label] of [[1, "Heading 1"], [2, "Heading 2"], [3, "Heading 3"], [0, "Text"]] as const) {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("role", "menuitemradio");
    b.setAttribute("aria-checked", String(level === cur));
    b.className = `lv-${level}`;
    b.textContent = label;
    const pick = (e: Event) => { e.preventDefault(); e.stopPropagation(); closeHeadingMenu(view); if (level !== cur) setHeading(view, at, level); };
    b.addEventListener("mousedown", pick);
    b.addEventListener("touchend", pick);
    b.addEventListener("touchstart", (e) => e.stopPropagation(), { passive: true });
    menu.append(b);
  }
  const box = view.dom.getBoundingClientRect(), r = badge.getBoundingClientRect();
  menu.style.top = `${r.bottom - box.top + 4}px`;
  const rtl = getComputedStyle(badge).direction === "rtl";
  view.dom.append(menu);
  // under the badge, kept 8px inside the screen
  const w = menu.offsetWidth, vw = document.documentElement.clientWidth;
  const left = Math.min(Math.max(rtl ? r.right - w : r.left, 8), vw - w - 8);
  menu.style.left = `${left - box.left}px`;
  const away = (e: Event) => { if (!menu.contains(e.target as Node)) closeHeadingMenu(view); };
  const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); closeHeadingMenu(view); } };
  setTimeout(() => { document.addEventListener("mousedown", away, true); document.addEventListener("touchstart", away, true); });
  document.addEventListener("keydown", key, true);
  menus.set(view, () => { menu.remove(); document.removeEventListener("mousedown", away, true); document.removeEventListener("touchstart", away, true); document.removeEventListener("keydown", key, true); });
}
const menus = new WeakMap<EditorView, () => void>();

// an address can have brackets of its own when they pair up: …/Stoicism_(disambiguation)
export const LINK = /^\[((?:\\.|[^\]\\])*)\]\(\s*(<[^>]*>|(?:[^\s()]|\((?:[^\s()]|\([^\s()]*\))*\))+)(?:\s+"([^"]*)")?\s*\)$/;
const unescapeText = (t: string) => t.replace(/\\([\[\]\\])/g, "$1");
const escapeText = (t: string) => t.replace(/\s*\n\s*/g, " ").replace(/([\[\]\\])/g, "\\$1");

/** Bear's Edit Link: the link's text and address and Show preview, under the pencil; Done (or ↩) writes the link back
    as `[text](url)` or `[text](url "preview")`, an empty address leaves the text alone. Esc, Cancel or a tap outside
    changes nothing. */
export function openLinkEditor(view: EditorView, pencil: HTMLElement) {
  closeHeadingMenu(view);
  const from = Number(pencil.dataset.from), to = Number(pencil.dataset.to);
  const src = view.state.sliceDoc(from, to);
  const m = LINK.exec(src);
  if (!m) return;
  const pop = document.createElement("div");
  pop.className = "cm-lp-linkpop";
  pop.setAttribute("role", "dialog");
  pop.setAttribute("aria-label", "Edit link");
  const head = document.createElement("div");
  head.className = "cm-lp-linkpop-head";
  head.textContent = "Edit Link";
  const field = (value: string, label: string, type: string) => {
    const i = document.createElement("input");
    i.type = type;
    i.className = "text-input";
    i.value = value;
    i.dir = "auto";
    i.setAttribute("aria-label", label);
    i.spellcheck = false;
    return i;
  };
  const text = field(unescapeText(m[1]), "Link text", "text");
  const url = field(m[2].replace(/^<|>$/g, ""), "Address", "url");
  const foot = document.createElement("div");
  foot.className = "cm-lp-linkpop-foot";
  const label = document.createElement("label");
  const box = document.createElement("input");
  box.type = "checkbox";
  box.checked = (m[3] ?? "").toLowerCase() === "preview";
  label.append(box, document.createTextNode(" Show preview"));
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "btn sm";
  cancel.textContent = "Cancel";
  const done = document.createElement("button");
  done.type = "button";
  done.className = "btn sm primary";
  done.textContent = "Done";
  foot.append(label, cancel, done);
  pop.append(head, text, url, foot);

  const close = () => { closeHeadingMenu(view); if (matchMedia("(pointer: fine)").matches) view.focus(); };
  const save = () => {
    // the link must still be where it was (the popover closes on any change to the note, so it is)
    if (view.state.sliceDoc(from, to) !== src) return close();
    const t = text.value.trim(), u = url.value.trim().replace(/\s/g, "%20");
    const insert = u ? `[${escapeText(t || u)}](${u}${box.checked ? ' "preview"' : ""})` : escapeText(t);
    closeHeadingMenu(view);
    view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length }, userEvent: "input.link" });
    if (matchMedia("(pointer: fine)").matches) view.focus();
  };
  done.addEventListener("click", save);
  cancel.addEventListener("click", close);
  pop.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); save(); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
  });
  // its own taps stay its own (not the editor's, which would move the cursor and close it)
  for (const ev of ["mousedown", "touchstart"]) pop.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });

  const box0 = view.dom.getBoundingClientRect(), r = pencil.getBoundingClientRect();
  view.dom.append(pop);
  // under the pencil, centred on it, kept 8px inside the screen; above it when there's no room below
  const w = pop.offsetWidth, h = pop.offsetHeight, vw = document.documentElement.clientWidth;
  const left = Math.min(Math.max(r.left + r.width / 2 - w / 2, 8), vw - w - 8);
  const below = r.bottom + 10 + h <= (visualViewport?.height ?? innerHeight) - 8;
  pop.style.left = `${left - box0.left}px`;
  pop.style.top = `${(below ? r.bottom + 10 : r.top - 10 - h) - box0.top}px`;
  pop.style.setProperty("--arrow", `${r.left + r.width / 2 - left}px`);
  pop.classList.toggle("above", !below);
  text.focus({ preventScroll: true });
  text.select();

  const away = (e: Event) => { if (!pop.contains(e.target as Node)) closeHeadingMenu(view); };
  setTimeout(() => { document.addEventListener("mousedown", away, true); document.addEventListener("touchstart", away, true); });
  menus.set(view, () => { pop.remove(); document.removeEventListener("mousedown", away, true); document.removeEventListener("touchstart", away, true); });
}
function closeHeadingMenu(view: EditorView) { menus.get(view)?.(); menus.delete(view); }

/** Backspace at the start of a heading's text makes it text; at a list item's, moves it out a level (to the parent
    item's indent), or makes it text at the top level. Else markdown's own (quotes) and the default. */
export function backspaceMarkup(view: EditorView): boolean {
  const { state } = view;
  const r = state.selection.main;
  if (!r.empty || state.selection.ranges.length > 1) return false;
  const l = state.doc.lineAt(r.head);
  const before = l.text.slice(0, r.head - l.from);
  if (inCode(syntaxTree(state).resolveInner(l.from, 1))) return false;
  const h = /^(\s{0,3})(#{1,6})[ \t]*$/.exec(before);
  if (h && HEADING.test(l.text)) {
    view.dispatch({ changes: { from: l.from + h[1].length, to: r.head }, userEvent: "delete.heading" });
    return true;
  }
  const li = /^(\s*)(?:[-*+]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?$/.exec(before);
  if (!li) return false;
  const indent = li[1];
  if (!indent) {
    view.dispatch({ changes: { from: l.from, to: r.head }, userEvent: "delete.list" });
    return true;
  }
  // out a level: the indent of the nearest item above with less of it
  let to = "";
  for (let n = l.number - 1; n >= 1; n--) {
    const t = state.doc.line(n).text;
    const m = /^(\s*)(?:[-*+]|\d+[.)])[ \t]/.exec(t);
    if (m && m[1].length < indent.length) { to = m[1]; break; }
    if (!t.trim()) break;
  }
  view.dispatch({ changes: { from: l.from, to: l.from + indent.length, insert: to }, userEvent: "delete.dedent" });
  return true;
}

/** How much of a line's start is hidden (quote marks, a heading's #s, a bullet or a task box), or 0. */
export function hiddenPrefix(text: string): number {
  const q = /^(?:[ \t]*>[ \t]?)*/.exec(text)![0].length;
  const rest = text.slice(q);
  const m = /^\s{0,3}#{1,6}(?:[ \t]+|$)/.exec(rest) ?? /^\s*[-*+][ \t]+(?:\[[ xX]\][ \t]+)?/.exec(rest) ?? /^\s*\d+[.)][ \t]+\[[ xX]\][ \t]+/.exec(rest);
  return q + (m ? m[0].length : 0);
}

/** The cursor never sits before a line's hidden prefix: moved to after it, or, when ← left the text's start, to the end
    of the line above. Only for a cursor moved without typing (a click, the arrows, Home). */
export const keepOutOfPrefix = EditorState.transactionFilter.of((tr: Transaction) => {
  if (tr.docChanged || !tr.selection) return tr;
  const sel = tr.newSelection;
  if (sel.ranges.length > 1 || !sel.main.empty) return tr;
  const head = sel.main.head;
  const doc = tr.newDoc;
  const l = doc.lineAt(head);
  const pre = hiddenPrefix(l.text);
  if (!pre || head >= l.from + pre) return tr;
  if (inCode(syntaxTree(tr.startState).resolveInner(l.from, 1))) return tr;
  const was = tr.startState.selection.main.head;
  const target = was === l.from + pre && l.number > 1 ? l.from - 1 : l.from + pre;
  return [tr, { selection: EditorSelection.cursor(target), sequential: true }];
});

/** Headings' sizes, on the line (both editor modes): `cm-h cm-h<level>`. On the line rather than the text so a
    heading's line box is its own height, which the badge in the margin follows. */
export const headingSizes = [
  ViewPlugin.fromClass(class {
    decorations: DecorationSet;
    constructor(view: EditorView) { this.decorations = headings(view); }
    update(u: ViewUpdate) { if (u.docChanged || u.viewportChanged || syntaxTree(u.startState) !== syntaxTree(u.state)) this.decorations = headings(u.view); }
  }, { decorations: (v) => v.decorations }),
  EditorView.baseTheme({
    ".cm-h": { fontWeight: "700", "--h-pad": ".35em", paddingTop: "var(--h-pad) !important", letterSpacing: "-.01em" },
    ".cm-h1": { fontSize: "1.55em", lineHeight: "1.3" },
    ".cm-h2": { fontSize: "1.3em", lineHeight: "1.35" },
    ".cm-h3": { fontSize: "1.12em", lineHeight: "1.4" },
  }),
];
function headings(view: EditorView): DecorationSet {
  const out: Range<Decoration>[] = [];
  for (const { from, to } of view.visibleRanges) {
    syntaxTree(view.state).iterate({
      from, to,
      enter: (n) => {
        if (!n.name.startsWith("ATXHeading")) return n.name === "Document" || n.name === "Blockquote" || n.name === "ListItem" || n.name.endsWith("List") ? undefined : false;
        out.push(line(`cm-h cm-h${n.name.slice(-1)}`).range(view.state.doc.lineAt(n.from).from));
        return false;
      },
    });
  }
  return Decoration.set(out, true);
}

/** Live preview (PLAN.md §32). */
export function livePreview(host: PreviewHost) {
  const plugin = ViewPlugin.fromClass(class {
    decorations: DecorationSet;
    atoms: RangeSet<Decoration>;
    press: { x: number; y: number; at: number } | null = null;
    view: EditorView;
    // a tap on a box ticks it and one on a heading's badge opens its menu: stopped at touchstart, before iOS puts the
    // caret there
    touch = (e: TouchEvent) => {
      const el = e.target as HTMLElement;
      if (e.touches.length > 1) { this.press = null; return; }
      const t = e.touches[0];
      // a link or tag: followed on a tap that didn't move (touchend), so a swipe that starts on one still scrolls
      const pencil = el.closest?.<HTMLElement>(".cm-lp-linkedit");
      if (pencil) { e.preventDefault(); this.press = null; openLinkEditor(this.view, pencil); return; }
      this.press = el.closest?.("[data-lp-target], [data-lp-href], [data-lp-tag]") ? { x: t.clientX, y: t.clientY, at: Date.now() } : null;
      const badge = el.closest?.<HTMLElement>(".cm-lp-hbadge");
      if (badge) { e.preventDefault(); openHeadingMenu(this.view, badge); return; }
      const box = el.closest?.<HTMLElement>(".cm-lp-task");
      if (!box) return;
      e.preventDefault();
      tick(this.view, box, host.sink?.());
    };
    touchEnd = (e: TouchEvent) => {
      const p = this.press;
      this.press = null;
      const t = e.changedTouches[0];
      if (!p || !t || Math.hypot(t.clientX - p.x, t.clientY - p.y) > 10 || Date.now() - p.at > 600) return;
      // no caret and no keyboard: the link opens
      if (follow(e.target as HTMLElement, host)) e.preventDefault();
    };
    constructor(view: EditorView) {
      this.view = view;
      ({ deco: this.decorations, atoms: this.atoms } = build(view, host));
      view.contentDOM.addEventListener("touchstart", this.touch, { passive: false });
      view.contentDOM.addEventListener("touchend", this.touchEnd, { passive: false });
    }
    update(u: ViewUpdate) {
      if (u.docChanged || u.viewportChanged || u.selectionSet || u.focusChanged || syntaxTree(u.startState) !== syntaxTree(u.state)) {
        ({ deco: this.decorations, atoms: this.atoms } = build(u.view, host));
      }
      if (u.docChanged) closeHeadingMenu(u.view);
    }
    destroy() {
      closeHeadingMenu(this.view);
      this.view.contentDOM.removeEventListener("touchstart", this.touch);
      this.view.contentDOM.removeEventListener("touchend", this.touchEnd);
    }
  }, { decorations: (v) => v.decorations });

  const events = EditorView.domEventHandlers({
    mousedown(e, view) {
      const el = e.target as HTMLElement;
      const badge = el.closest<HTMLElement>(".cm-lp-hbadge");
      if (badge) { e.preventDefault(); openHeadingMenu(view, badge); return true; }
      const pencil = el.closest<HTMLElement>(".cm-lp-linkedit");
      if (pencil) { e.preventDefault(); openLinkEditor(view, pencil); return true; }
      const box = el.closest<HTMLElement>(".cm-lp-task");
      if (box) {
        // tick the box without moving the cursor
        tick(view, box, host.sink?.());
        e.preventDefault();
        return true;
      }
      if (e.button === 0 && !e.shiftKey && follow(el, host)) { e.preventDefault(); return true; }
      return false;
    },
  });

  return [
    plugin,
    EditorView.atomicRanges.of((v) => v.plugin(plugin)?.atoms ?? Decoration.none),
    keepOutOfPrefix,
    Prec.highest(keymap.of([{ key: "Backspace", run: backspaceMarkup }])),
    events,
    theme,
  ];
}

const theme = EditorView.baseTheme({
  ".cm-lp-bullet": { display: "inline-block", width: "1.15em", height: "1em", verticalAlign: "-.12em", position: "relative" },
  ".cm-lp-bullet::before": {
    content: '""', position: "absolute", insetInlineStart: ".3em", top: ".34em", width: ".38em", height: ".38em", borderRadius: "50%",
    background: "var(--accent)", boxSizing: "border-box",
  },
  ".cm-lp-bullet.hollow::before": { background: "transparent", border: "1.5px solid var(--accent)" },
  ".cm-lp-num, .cm-lp-num *": { color: "var(--accent) !important", fontVariantNumeric: "tabular-nums" },
  // lighter than a form's checkbox: a thin grey ring, Bear's
  ".cm-lp-task": {
    display: "inline-block", width: "1em", height: "1em", margin: "0 .45em 0 .05em", verticalAlign: "-.13em",
    border: "1.3px solid color-mix(in srgb, var(--muted) 70%, transparent)", borderRadius: "4.5px", cursor: "pointer", boxSizing: "border-box",
  },
  ".cm-lp-task.done": {
    background: "var(--accent) url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M3.5 8.5l3 3 6-7' fill='none' stroke='white' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E\") center/100% no-repeat",
    borderColor: "var(--accent)",
  },
  ".cm-lp-done": { color: "var(--muted)", textDecoration: "line-through", textDecorationColor: "color-mix(in srgb, var(--muted) 60%, transparent)" },
  // Bear's links: the accent colour, no underline
  ".cm-lp-link, .cm-lp-wl": { color: "var(--accent)", textDecoration: "none", cursor: "pointer" },
  ".cm-lp-open": { cursor: "text" },
  ".cm-lp-missing": { opacity: ".6", textDecoration: "underline dashed", textUnderlineOffset: "3px" },
  // Bear's tags: a grey pill, the text in the ink
  ".cm-lp-tag": {
    color: "var(--ink)", background: "color-mix(in srgb, var(--ink) 8%, transparent)", borderRadius: "999px", padding: "3px 10px", cursor: "pointer",
    boxDecorationBreak: "clone", WebkitBoxDecorationBreak: "clone",
  },
  ".cm-lp-code": { background: "var(--surface-2)", borderRadius: "4px", padding: "1px 3px" },
  ".cm-lp-codeblock": { background: "var(--surface-2)", fontFamily: "ui-monospace, 'SF Mono', Menlo, monospace", fontSize: ".9em", paddingInline: "12px !important" },
  ".cm-lp-cbfirst": { borderStartStartRadius: "8px", borderStartEndRadius: "8px", paddingTop: "4px !important" },
  ".cm-lp-cblast": { borderEndStartRadius: "8px", borderEndEndRadius: "8px", paddingBottom: "4px !important" },
  // a hidden fence: a slim strip of the box, the opening one with the language at its end
  ".cm-lp-fence": { fontSize: ".7em", lineHeight: "1.3", textAlign: "end" },
  ".cm-lp-lang": { color: "var(--muted)", fontFamily: "var(--font)", letterSpacing: ".02em" },
  // the pencil after a web link (Edit Link)
  ".cm-lp-linkedit": {
    position: "relative", display: "inline-block", width: ".8em", height: ".8em", marginInlineStart: ".22em", verticalAlign: "-.02em",
    background: "var(--accent)", opacity: ".75", cursor: "pointer",
    mask: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M10.8 2.7a1.6 1.6 0 0 1 2.3 0l.2.2a1.6 1.6 0 0 1 0 2.3L5.6 12.9 2.5 13.5l.6-3.1z M9.5 4l2.5 2.5' fill='none' stroke='black' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'/%3E%3C/svg%3E\") center/contain no-repeat", WebkitMask: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M10.8 2.7a1.6 1.6 0 0 1 2.3 0l.2.2a1.6 1.6 0 0 1 0 2.3L5.6 12.9 2.5 13.5l.6-3.1z M9.5 4l2.5 2.5' fill='none' stroke='black' stroke-width='1.3' stroke-linejoin='round' stroke-linecap='round'/%3E%3C/svg%3E\") center/contain no-repeat",
  },
  ".cm-lp-linkedit:hover": { opacity: "1" },
  ".cm-lp-linkedit::after": { content: '""', position: "absolute", inset: "-10px -8px" },
  // a link's preview card
  ".cm-lp-card": {
    position: "relative", display: "inline-flex", flexDirection: "column", width: "min(320px, 100%)", margin: ".25em 0", verticalAlign: "bottom",
    borderRadius: "12px", overflow: "hidden", background: "var(--surface)", boxShadow: "inset 0 0 0 1px var(--line), 0 1px 3px rgba(0, 0, 0, .06)",
    cursor: "pointer", lineHeight: "1.35", whiteSpace: "normal",
  },
  ".cm-lp-card img": { display: "block", width: "100%", aspectRatio: "1.91", objectFit: "cover", background: "var(--surface-2)" },
  ".cm-lp-card-t": { padding: "10px 12px 2px", fontWeight: "560", color: "var(--ink)", overflowWrap: "anywhere" },
  ".cm-lp-card-h": { padding: "0 34px 10px 12px", fontSize: ".82em", color: "var(--muted)" },
  ".cm-lp-card .cm-lp-linkedit": { position: "absolute", insetInlineEnd: "12px", bottom: "12px", background: "var(--muted)" },
  // Edit Link
  ".cm-lp-linkpop": {
    position: "absolute", zIndex: "30", width: "min(320px, calc(100vw - 16px))", display: "grid", gap: "10px", padding: "14px",
    borderRadius: "14px", background: "var(--raised)", boxShadow: "var(--shadow-lg), inset 0 0 0 1px var(--line)", font: "14px/1.3 var(--font)",
    color: "var(--ink)", cursor: "auto", whiteSpace: "normal",
  },
  ".cm-lp-linkpop::before": {
    content: '""', position: "absolute", top: "-6px", left: "calc(var(--arrow, 50%) - 6px)", width: "12px", height: "12px", rotate: "45deg",
    background: "var(--raised)", boxShadow: "-1px -1px 0 0 var(--line)",
  },
  ".cm-lp-linkpop.above::before": { top: "auto", bottom: "-6px", boxShadow: "1px 1px 0 0 var(--line)" },
  ".cm-lp-linkpop-head": { textAlign: "center", fontWeight: "650" },
  ".cm-lp-linkpop .text-input": { width: "100%", minHeight: "36px", font: "inherit" },
  ".cm-lp-linkpop-foot": { display: "flex", alignItems: "center", gap: "8px", marginTop: "2px" },
  ".cm-lp-linkpop-foot label": { flex: "1", display: "flex", alignItems: "center", gap: "6px", minHeight: "36px", cursor: "pointer", color: "var(--muted)" },
  ".cm-lp-linkpop-foot input": { width: "16px", height: "16px", margin: "0", accentColor: "var(--accent)" },
  ".cm-lp-hl": { background: "var(--mark)", color: "var(--mark-ink)", borderRadius: "3px", padding: "0 1px" },
  ".cm-lp-hl-open": { padding: "0" },
  ".cm-lp-hl-eq": { color: "color-mix(in srgb, var(--mark-ink) 45%, var(--mark))" },
  ".cm-lp-quote": { borderInlineStart: "3px solid var(--accent)", paddingInlineStart: "12px !important", color: "var(--muted)" },
  ".cm-lp-callout-title": { fontWeight: "650", color: "var(--ink)" },
  ".cm-lp-cbox": {
    "--c": "var(--s1)", color: "var(--ink)", borderInlineStartColor: "var(--c)", background: "color-mix(in srgb, var(--c) 9%, var(--raised))",
    paddingInlineEnd: "14px !important",
  },
  ".cm-lp-cfirst": { borderStartEndRadius: "10px", paddingTop: "8px !important" },
  ".cm-lp-clast": { borderEndEndRadius: "10px", paddingBottom: "8px !important" },
  ".cm-lp-cbox .cm-lp-callout": { color: "var(--c)" },
  ".cm-lp-qa": { color: "var(--accent)", padding: "0 .35em", fontWeight: "600" },
  ".cm-lp-fn": { fontSize: ".7em", verticalAlign: "super", lineHeight: "0", color: "var(--accent)", padding: "0 1px", cursor: "text" },
  ".cm-lp-fndef": { color: "var(--muted)", fontSize: ".85em", fontVariantNumeric: "tabular-nums", marginInlineEnd: ".5em" },
  ".cm-lp-callout": { color: "var(--accent)", fontWeight: "650" },
  ".cm-lp-hr": { backgroundImage: "linear-gradient(var(--line), var(--line))", backgroundSize: "100% 1px", backgroundPosition: "center", backgroundRepeat: "no-repeat" },
  // the heading's level, in the margin: on the cursor's line, and under a hovering mouse (the scroller mustn't clip the
  // margin: lines wrap and the window scrolls, so it never scrolls itself)
  ".cm-scroller": { overflow: "visible !important" },
  ".cm-lp-h": { position: "relative" },
  // its box is the heading's first line (it inherits the line's size, so 1lh is that line's height)
  ".cm-lp-hbadge": {
    position: "absolute", insetInlineStart: "-21px", top: "var(--h-pad, 0px)", width: "19px", height: "1lh",
    display: "flex", alignItems: "center", justifyContent: "flex-end",
    cursor: "pointer", opacity: "0", pointerEvents: "none", userSelect: "none", WebkitUserSelect: "none",
  },
  ".cm-lp-hbadge > span": {
    font: "650 10px/16px var(--font)", letterSpacing: ".02em", color: "var(--muted)", padding: "0 1px", borderRadius: "5px", fontStyle: "normal",
  },
  ".cm-lp-hcur .cm-lp-hbadge": { opacity: "1", pointerEvents: "auto" },
  "@media (hover: hover)": {
    ".cm-lp-h:hover .cm-lp-hbadge": { opacity: "1", pointerEvents: "auto" },
    ".cm-lp-hbadge:hover > span": { background: "var(--surface-2)", color: "var(--ink)" },
  },
  ".cm-lp-hmenu": {
    position: "absolute", zIndex: "30", minWidth: "150px", padding: "4px", borderRadius: "12px", background: "var(--raised)",
    boxShadow: "var(--shadow-lg)", display: "flex", flexDirection: "column", font: "14px/1.3 var(--font)",
  },
  ".cm-lp-hmenu button": {
    font: "inherit", textAlign: "start", minHeight: "40px", padding: "0 12px", border: "0", borderRadius: "8px",
    background: "none", color: "var(--ink)", cursor: "pointer",
  },
  ".cm-lp-hmenu button:hover": { background: "var(--surface-2)" },
  ".cm-lp-hmenu button[aria-checked=true]": { color: "var(--accent)", fontWeight: "650" },
  ".cm-lp-hmenu .lv-1": { fontSize: "18px", fontWeight: "700" },
  ".cm-lp-hmenu .lv-2": { fontSize: "16px", fontWeight: "700" },
  ".cm-lp-hmenu .lv-3": { fontSize: "14.5px", fontWeight: "650" },
});
