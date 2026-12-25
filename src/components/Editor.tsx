/* The Markdown editor: CodeMirror 6 (the engine Obsidian uses). Live preview (editor/livePreview.ts: Markdown's marks
   hidden off the cursor's lines; the Aa panel's Editor switch), wraps lines, picks each line's
   direction from its text (Hebrew right-to-left), completes [[links]], #tags and /commands (editor/slash.ts),
   Markdown shortcuts (editor/commands.ts), a toolbar above the on-screen keyboard (editor/Toolbar.tsx), pasted
   links (editor/paste.ts), and saves as I type.

   `value` may change from outside (a sync brought an edit): it's applied unless it's text this editor
   produced itself, so a slow round trip never undoes typing. */
import type { InsertOpts } from "../lib/insert";
import { autocompletion, closeBrackets, type Completion, type CompletionContext } from "@codemirror/autocomplete";
import { lifeText } from "../../shared/people.ts";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { openSearchPanel, search, searchKeymap } from "@codemirror/search";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { Compartment, EditorState } from "@codemirror/state";
import { EditorView, keymap, placeholder as ph } from "@codemirror/view";
import { tags as t } from "@lezer/highlight";
import { getReading, useReading } from "../lib/reading";
import { resolve } from "../../shared/index.ts";
import { kindOf, onlyTags } from "../../shared/vault.ts";
import { sinkCheckedOn } from "../state/settings";
import { docHref, go, tagHref } from "../lib/route";
import { fileText } from "./editor/filetext";
import { headingSizes, livePreview, type PreviewHost } from "./editor/livePreview";
import { folding } from "./editor/folding";
import { blocks } from "./editor/blocks";
import { listenMark } from "./editor/listenMark";
import { createNote } from "../state/actions";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { getIndex } from "../state/store";
import { linkInfoOf } from "../lib/linkinfo";
import { slashSource } from "./editor/slash";
import { keys, wrapOnType } from "./editor/commands";
import { pasteLinks } from "./editor/paste";
import { fileInput } from "./editor/drop";
import { Toolbar, menuOf, sameMenu, touchScreen, type Menu } from "./editor/Toolbar";
import { FormatBar } from "./editor/FormatBar";
import { useFormatBar } from "../lib/formatbar";

const style = HighlightStyle.define([
  // headings' sizes are on their lines (headingSizes in editor/livePreview.ts)
  { tag: [t.heading1, t.heading2, t.heading3, t.heading4, t.heading5, t.heading6], fontWeight: "700" },
  { tag: t.strong, fontWeight: "700" },
  { tag: t.emphasis, fontStyle: "italic" },
  { tag: t.strikethrough, textDecoration: "line-through" },
  { tag: [t.link, t.url], color: "var(--accent)" },
  { tag: t.quote, color: "var(--muted)", fontStyle: "italic" },
  { tag: t.monospace, fontFamily: "ui-monospace, 'SF Mono', Menlo, monospace", fontSize: ".9em" },
  { tag: [t.processingInstruction, t.meta, t.contentSeparator], color: "var(--muted)" },
]);

const theme = EditorView.theme({
  "&": { color: "var(--ink)", backgroundColor: "transparent", fontSize: "var(--editor-size)" }, // the Aa panel's size (styles.css)
  "&.cm-focused": { outline: "none" },
  ".cm-content": { fontFamily: "var(--read-font)", lineHeight: "calc(1.7 + var(--read-lh))", padding: "4px 0", caretColor: "var(--accent)" },
  ".cm-line": { padding: "0" },
  ".cm-cursor": { borderLeftColor: "var(--accent)", borderLeftWidth: "2px" },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": { backgroundColor: "var(--accent-soft) !important" },
  ".cm-placeholder": { color: "var(--muted)" },
  ".cm-tooltip": { border: "0", borderRadius: "12px", background: "var(--raised)", boxShadow: "var(--shadow-lg)", overflow: "hidden" },
  ".cm-tooltip-autocomplete > ul > li": { padding: "8px 12px !important", minHeight: "36px", display: "flex", alignItems: "center" },
  ".cm-tooltip-autocomplete > ul > li[aria-selected]": { background: "var(--accent-soft) !important", color: "var(--ink) !important" },
  ".cm-completionDetail": { color: "var(--muted)", fontStyle: "normal", marginLeft: "8px", fontSize: ".85em" },
  ".cm-wl": { color: "var(--accent)" },
  ".cm-tooltip-autocomplete": { maxWidth: "min(92vw, 380px)" },
  ".cm-tooltip-autocomplete > ul": { maxHeight: "min(50vh, 320px) !important", fontFamily: "var(--font) !important" },
  ".cm-completionSection": { padding: "8px 12px 4px !important", fontSize: ".75em", fontWeight: "650", color: "var(--muted)", textTransform: "uppercase", letterSpacing: ".04em", border: "0 !important" },
  ".cm-completionLabel": { fontWeight: "550" },
  // find and replace (⌘F): a panel above the text
  ".cm-panels": { background: "var(--surface-2)", color: "var(--ink)", borderRadius: "12px", border: "0 !important", marginBottom: "8px" },
  ".cm-search": { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px", padding: "8px 36px 8px 10px !important", fontSize: "14px", position: "relative" },
  ".cm-search input.cm-textfield": { font: "inherit", fontSize: "16px", minHeight: "36px", padding: "4px 10px", border: "1px solid var(--line)", borderRadius: "8px", background: "var(--raised)", color: "var(--ink)", flex: "1 1 140px", margin: "0" },
  ".cm-search button.cm-button": { font: "inherit", fontSize: "13px", minHeight: "36px", padding: "0 10px", border: "0", borderRadius: "8px", background: "var(--raised)", color: "var(--ink)", backgroundImage: "none", margin: "0" },
  ".cm-search label": { display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "13px", color: "var(--muted)" },
  ".cm-search br": { flexBasis: "100%", height: "0" },
  ".cm-search button[name=close]": { position: "absolute", top: "6px", right: "6px", width: "28px", height: "28px", fontSize: "20px", color: "var(--muted)", background: "none", border: "0" },
  ".cm-searchMatch": { backgroundColor: "color-mix(in srgb, var(--s4) 30%, transparent)", borderRadius: "2px" },
  ".cm-searchMatch-selected": { backgroundColor: "color-mix(in srgb, var(--s4) 60%, transparent)" },
});

/** [[ → note and topic names; # → tags. */
function complete(ctx: CompletionContext) {
  const link = ctx.matchBefore(/\[\[[^\]\n]*$/);
  if (link) {
    const ix = getIndex();
    const q = link.text.slice(2).toLowerCase();
    const options: Completion[] = [];
    for (const d of ix.docs.values()) {
      if (d.kind === "hub") continue;
      const label = d.name;
      if (q && !label.toLowerCase().includes(q) && !d.title.toLowerCase().includes(q)) continue;
      for (const a of d.aliases) {
        if (!q || !a.toLowerCase().includes(q) || label.toLowerCase().includes(q)) continue;
        options.push({
          label: a, detail: `→ ${d.title}`, boost: d.kind === "person" ? 1 : 0,
          apply: (view, _c, from, to) => {
            const after = view.state.sliceDoc(to, to + 2);
            const insert = `[[${label}|${a}${after === "]]" ? "" : "]]"}`;
            view.dispatch({ changes: { from: from, to, insert }, selection: { anchor: from + insert.length + (after === "]]" ? 2 : 0) } });
          },
        });
      }
      options.push({
        label, detail: d.kind === "topic" ? "topic" : d.kind === "resource" ? d.resource?.type : d.kind === "journal" ? "journal" : d.kind === "path" ? "path" : d.kind === "habit" ? "habit" : d.kind === "recipe" ? "recipe" : d.kind === "person" ? lifeText(d.person!) ?? "person" : undefined,
        boost: d.kind === "topic" ? 2 : d.kind === "resource" ? 1 : 0,
        apply: (view, _c, from, to) => {
          const after = view.state.sliceDoc(to, to + 2);
          const insert = `[[${label}${after === "]]" ? "" : "]]"}`;
          view.dispatch({ changes: { from: from, to, insert }, selection: { anchor: from + insert.length + (after === "]]" ? 2 : 0) } });
        },
      });
      if (options.length > 300) break;
    }
    return { from: link.from, options, filter: false };
  }
  const tag = ctx.matchBefore(/(^|[\s(])#[\p{L}\p{N}_\-/]*$/u);
  if (tag && (tag.text.length > 1 || ctx.explicit)) {
    const at = tag.from + tag.text.indexOf("#");
    const ix = getIndex();
    const tags = new Set<string>([...ix.tags.keys()]);
    for (const id of ix.topicOrder) tags.add(ix.topics.get(id)!.name.toLowerCase().replace(/\s+/g, "-"));
    return { from: at, options: [...tags].map((x) => ({ label: "#" + x, type: "keyword" })), validFor: /^#[\p{L}\p{N}_\-/]*$/u };
  }
  return null;
}

/** A [[link]]'s target opened from the editor (a tap or click in live preview): the page it resolves to, from this
    note; a note that doesn't exist yet is made, as the reading view did. */
const openLinkFrom = (path?: string) => (target: string) => {
  const name = target.split("#")[0].trim();
  if (!name) return;
  const p = resolve(getIndex(), name, path);
  if (p) { go(docHref(p)); return; }
  go(docHref(createNote({ title: name.split("/").pop()!, folder: name.includes("/") ? name.slice(0, name.lastIndexOf("/")) : undefined })));
};

/** What live preview needs from the app: opening links and tags, and whether a link's page exists. */
const previewHost = (path?: string): PreviewHost => ({
  openLink: openLinkFrom(path),
  openTag: (tag) => go(tagHref(tag)),
  exists: (target) => { const name = target.split("#")[0].trim(); return !name || !!resolve(getIndex(), name, path); },
  sink: () => !!path && ["note", "journal", "topic"].includes(kindOf(path)) && sinkCheckedOn(),
  linkInfo: (url) => linkInfoOf(getIndex(), url),
});

/** ⌘F / "Find on page" while a note is being edited: the editor's own find and replace (src/lib/find.ts). */
export function openEditorFind(el: HTMLElement): boolean {
  const view = EditorView.findFromDOM(el);
  if (!view) return false;
  view.focus();
  return openSearchPanel(view);
}

export function Editor({ value, fileNow, onChange, placeholder, autoFocus, onBlur, label, onInsertReady, onGotoReady, onWhereReady, path, toolbarExtra, formatBar }: {
  value: string;
  /** the file's text as it is now: `value` runs a little behind typing (undefined: no file yet) */
  fileNow: () => string | undefined;
  onChange: (v: string) => void; placeholder?: string; autoFocus?: boolean; onBlur?: () => void; label?: string;
  /** the file being edited, for commands that need it (/sketch, templates' {{title}}) */
  path?: string;
  /** more buttons for the keyboard bar */
  toolbarExtra?: ReactNode;
  /** with a mouse, Bear's format bar under the note (shown or hidden by the note's BIU button, lib/formatbar.ts) */
  formatBar?: boolean;
  /** Gets a function that puts text on its own line at the cursor (null when the editor goes away). */
  onInsertReady?: (insert: ((text: string, o?: InsertOpts) => void) | null) => void;
  /** Gets a function that moves the cursor to a line (0-based) and scrolls it to the top (the outline). */
  onGotoReady?: (goto: ((line: number) => void) | null) => void;
  /** Gets a function giving the line (0-based) at the top of the window, below the note's bar (the ⓘ panel's Contents). */
  onWhereReady?: (where: (() => number) | null) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const [focused, setFocused] = useState(false);
  const [touch] = useState(touchScreen);
  const fmtOn = useFormatBar();
  // the format bar's height: the cursor stays clear of it (read when CodeMirror scrolls)
  // the view exists only after the first render: the format bar shows once it's there
  const [ready, setReady] = useState(false);
  const fmt = useRef(false);
  fmt.current = !touch && !!formatBar && fmtOn;
  const [menu, setMenu] = useState<Menu | null>(null);
  const [file] = useState(() => fileText(value));
  const preview = useRef(new Compartment());
  const cb = useRef({ onChange, onBlur, fileNow });
  cb.current = { onChange, onBlur, fileNow };

  useEffect(() => {
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          history(),
          closeBrackets(),
          keymap.of([...keys, ...searchKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab]),
          search({ top: true }),
          wrapOnType,
          fileInput(path),
          pasteLinks,
          // keep the cursor clear of the keyboard's floating bar (taller while it shows a menu) and the gap under it
          EditorView.scrollMargins.of(() => (touch ? { bottom: (document.querySelector<HTMLElement>(".kb-bar")?.offsetHeight ?? 48) + 28 } : fmt.current ? { bottom: 80 } : null)),
          markdown({ base: markdownLanguage }),
          syntaxHighlighting(style),
          headingSizes,
          folding(path),
          preview.current.of(getReading().editor === "live" ? [livePreview(previewHost(path)), blocks(path)] : []),
          listenMark(path),
          // on a touch screen CodeMirror's own menu is hidden (it can't place itself above the iPhone keyboard): the
          // keyboard bar shows the same choices (editor/Toolbar.tsx, from `menuOf`)
          autocompletion({ override: [complete, slashSource({ path })], icons: false, maxRenderedOptions: 60, tooltipClass: () => (touch ? "cm-menu-in-bar" : "") }),
          EditorView.lineWrapping,
          EditorView.perLineTextDirection.of(true),
          EditorView.contentAttributes.of({ "aria-label": label ?? "Note text", autocapitalize: "sentences", spellcheck: "true" }),
          ph(placeholder ?? ""),
          theme,
          EditorView.updateListener.of((u) => {
            if (u.docChanged) {
              cb.current.onChange(u.state.doc.toString());
              file.typed(cb.current.fileNow());
            }
            if (u.focusChanged) setFocused(u.view.hasFocus);
            if (touch) setMenu((m) => { const n = menuOf(u.state); return sameMenu(m, n) ? m : n; });
            if (u.focusChanged && !u.view.hasFocus) cb.current.onBlur?.();
          }),
        ],
      }),
    });
    view.current = v;
    // the cursor at the end, or at the top of a new note that holds only its tag (made in a tag's section)
    if (autoFocus) { v.focus(); v.dispatch({ selection: { anchor: onlyTags(v.state.doc.toString()) ? 0 : v.state.doc.length } }); }
    onInsertReady?.((text, o) => {
      // at the end: after the last line, a blank line between
      if (o?.end) {
        const doc = v.state.doc.toString(), blank = !doc.trim();
        const from = blank ? 0 : doc.length;
        const pre = blank || doc.endsWith("\n\n") ? "" : doc.endsWith("\n") ? "\n" : "\n\n";
        const mark = text.indexOf("¦");
        const insert = pre + text.replace("¦", "");
        const anchor = from + (mark < 0 ? insert.length : pre.length + mark);
        v.dispatch({ changes: { from, to: doc.length, insert }, selection: { anchor }, scrollIntoView: true });
        if (o.focus) v.focus();
        return;
      }
      const at = v.state.selection.main.head;
      const line = v.state.doc.lineAt(at);
      const before = at > line.from ? "\n" : "";
      const after = at < line.to || line.number < v.state.doc.lines ? "\n" : "";
      const mark = text.indexOf("¦");
      const insert = `${before}${text.replace("¦", "")}${after || "\n"}`;
      v.dispatch({ changes: { from: at, insert }, selection: { anchor: at + (mark < 0 ? insert.length : before.length + mark) }, scrollIntoView: true });
      if (o?.focus) v.focus();
    });
    onGotoReady?.((n) => {
      const line = v.state.doc.line(Math.min(v.state.doc.lines, n + 1));
      v.dispatch({ selection: { anchor: line.to }, effects: EditorView.scrollIntoView(line.from, { y: "start", yMargin: 80 }) });
      v.focus();
    });
    setReady(true);
    onWhereReady?.(() => {
      const y = Math.max(0, 90 - v.documentTop);
      return v.state.doc.lineAt(v.lineBlockAtHeight(y).from).number - 1;
    });
    return () => { onInsertReady?.(null); onGotoReady?.(null); onWhereReady?.(null); v.destroy(); view.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // the Aa panel changed the font, size or spacing: measure the lines again
  const reading = useReading();
  useEffect(() => { view.current?.requestMeasure(); }, [reading]);
  // the Aa panel's Editor: Live preview or the Markdown as written
  useEffect(() => {
    view.current?.dispatch({ effects: preview.current.reconfigure(reading.editor === "live" ? [livePreview(previewHost(path)), blocks(path)] : []) });
  }, [reading.editor, path]);

  // changed elsewhere (another device, an earlier version put back, an Undo): take it, keeping the cursor about where it was
  useEffect(() => {
    const v = view.current;
    const text = v && file.take(cb.current.fileNow(), () => v.state.doc.toString());
    if (!v || text == null) return;
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: text }, selection: { anchor: Math.min(v.state.selection.main.head, text.length) } });
  });

  return (
    <>
      <div className="editor" ref={host} />
      {touch && focused && view.current && <Toolbar view={view.current} path={path} extra={toolbarExtra} menu={menu} />}
      {!touch && formatBar && fmtOn && ready && view.current && <FormatBar view={view.current} path={path} />}
    </>
  );
}
