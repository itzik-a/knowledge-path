/* The bar above the on-screen keyboard (iPhone and iPad), a floating capsule that scrolls sideways: checkbox, list, heading, bold, italic, link, tag, slash,
   outdent / indent, undo / redo, the pen, find and Ask Claude (no mic: the keyboard's own works in a Home Screen app, the browser's speech recognition there
   may never start; no Done: Safari's own bar under it hides the
   keyboard, and no web page can remove that bar). Only on a touch screen and while the editor
   has focus; it follows the keyboard with the visual viewport. Buttons keep the editor's focus (no blur on press).
   Extra buttons (dictation) come in through `extra`. */
import { addImageOrFileTo, attachTo } from "../../lib/attach";
import { acceptCompletion, completionStatus, currentCompletions, selectedCompletionIndex, setSelectedCompletion, startCompletion } from "@codemirror/autocomplete";
import type { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { openSheet } from "../../lib/sheets";
import { openSearchPanel } from "@codemirror/search";
import { stopDictation } from "./dictation";
import { keyboardUp, listenDockTop, onListenDock, setKbBarBottom } from "../../lib/kbbar";
import { IconSpark, IconSearch, IconCheckbox, IconIndent, IconKeyboardDown, IconList, IconOutdent, IconRedo, IconSketch, IconPaperclip, IconUndo, IconImage } from "../Icons";
import { cycleHeading, indentLess, indentMore, linkSel, redo, toggleTask, undo, wrap } from "./commands";

/** The completion menu open in the editor (slash commands, [[ notes, # tags), for the bar to show. */
export interface Menu { items: { label: string; detail?: string }[]; selected: number }
export function menuOf(state: EditorState): Menu | null {
  if (completionStatus(state) !== "active") return null;
  const items = currentCompletions(state).map((c) => ({ label: c.displayLabel ?? c.label, detail: c.detail }));
  return items.length ? { items, selected: selectedCompletionIndex(state) ?? 0 } : null;
}
export const sameMenu = (a: Menu | null, b: Menu | null) =>
  a === b || (!!a && !!b && a.selected === b.selected && a.items.length === b.items.length && a.items.every((x, i) => x.label === b.items[i].label && x.detail === b.items[i].detail));

/** Is this a touch screen (no fine pointer)? */
export const touchScreen = () => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

// the bottom safe area (the iPhone's home indicator), measured once with a probe
let safeBottom: number | null = null;
function safeAreaBottom(): number {
  if (safeBottom == null) {
    const probe = document.createElement("div");
    probe.style.cssText = "position:fixed;bottom:0;height:env(safe-area-inset-bottom);visibility:hidden;pointer-events:none";
    document.body.appendChild(probe);
    safeBottom = probe.offsetHeight;
    probe.remove();
  }
  return safeBottom;
}

/** Where the bar's bottom goes, in the page's fixed coordinates. With the on-screen keyboard up: where the visible
   area ends (the keyboard's top). Read from the visual viewport alone: on iOS `innerHeight` shrinks with it when the
   keyboard opens, so "innerHeight minus the viewport" comes out 0 and the bar would sit behind the keyboard; whether the
   keyboard is up is `keyboardUp` (lib/kbbar.ts: the viewport well short of the tallest since the app started). With no keyboard (the editor
   focused without a tap, which iOS doesn't answer with one, or a hardware keyboard on the iPad): above the tab bar, or
   the bottom safe area, never in the home indicator's strip, where iOS holds taps back for its swipe. Followed through
   the keyboard's slide-in with a few frames after each change, since iOS reports the size late. */
function useViewportBottom(): number | null {
  const [bottom, setBottom] = useState<number | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    const read = () => {
      const h = vv ? vv.height : window.innerHeight;
      const end = vv ? vv.offsetTop + h : window.innerHeight;
      // with the keyboard up the tab bar and + are hidden (iOS lifts them above the keyboard, under this bar)
      const up = keyboardUp();
      document.documentElement.classList.toggle("kb-up", up);
      if (up) { setBottom(end); return; }
      const tab = document.querySelector<HTMLElement>(".tabbar");
      const tabShown = !!tab && getComputedStyle(tab).display !== "none";
      const b = end - (tabShown ? tab!.offsetHeight : safeAreaBottom());
      // above the reading-aloud dock while it shows, not over it
      const dock = listenDockTop();
      setBottom(dock == null ? b : Math.min(b, dock - 4));
    };
    let frame = 0, until = 0;
    const follow = () => { read(); if (performance.now() < until) frame = requestAnimationFrame(follow); };
    const kick = () => { until = performance.now() + 700; cancelAnimationFrame(frame); follow(); };
    kick();
    vv?.addEventListener("resize", kick);
    vv?.addEventListener("scroll", read);
    window.addEventListener("scroll", read, { passive: true });
    window.addEventListener("orientationchange", kick);
    const offDock = onListenDock(kick);
    return () => {
      offDock();
      cancelAnimationFrame(frame);
      vv?.removeEventListener("resize", kick);
      vv?.removeEventListener("scroll", read);
      window.removeEventListener("scroll", read);
      window.removeEventListener("orientationchange", kick);
    };
  }, []);
  return bottom;
}

/** Type text at the cursor (a space first after a word), then maybe open the completion menu. */
function type(view: EditorView, text: string, after = "", complete = false) {
  const r = view.state.selection.main;
  const prev = view.state.sliceDoc(r.from - 1, r.from);
  const space = prev && !/\s|\(/.test(prev) && text !== "[[" ? " " : "";
  view.dispatch({ changes: { from: r.from, to: r.to, insert: space + text + after }, selection: { anchor: r.from + space.length + text.length } });
  if (complete) startCompletion(view);
}

/** The gap between the floating bar and the keyboard or the tab bar (styles.css .kb-bar --kb-gap). */
export const KB_GAP = 8;

export function Toolbar({ view, path, extra, menu }: { view: EditorView; path?: string; extra?: ReactNode; menu?: Menu | null }) {
  const bottom = useViewportBottom();
  const bar = useRef<HTMLDivElement>(null);
  // the bar's height (taller with the menu open), measured after each render; when it changes the cursor is
  // scrolled clear of it
  const [h, setH] = useState(48);
  useLayoutEffect(() => {
    const n = bar.current?.offsetHeight;
    if (!n || n === h) return;
    setH(n);
    view.dispatch({ effects: EditorView.scrollIntoView(view.state.selection.main.head, { y: "nearest", yMargin: n + KB_GAP + 16 }) });
  });
  // leaving the editor (Safari's own keyboard bar hides the keyboard) ends dictation too
  useEffect(() => () => stopDictation(), []);
  // tell the floating Done where the bar's bottom is (lib/kbbar.ts), and that it's gone when it goes
  useLayoutEffect(() => { setKbBarBottom(bottom == null ? null : bottom - KB_GAP); }, [bottom]);
  useEffect(() => () => { setKbBarBottom(null); document.documentElement.classList.remove("kb-up"); }, []);
  const run = (f: (v: EditorView) => unknown) => () => { f(view); if (view.contentDOM.isConnected && document.activeElement !== document.body) view.focus(); };
  const b = (label: string, f: (v: EditorView) => unknown, icon: ReactNode, cls = "") => (
    <button type="button" className={`kb-btn ${cls}`} aria-label={label} title={label}
      onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={run(f)}>{icon}</button>
  );
  return createPortal(
    <div ref={bar} className="kb-bar" role="toolbar" aria-label="Formatting"
      style={{ transform: `translateY(${(bottom ?? 0) - h - KB_GAP}px)`, visibility: bottom == null ? "hidden" : undefined }}>
      {menu && (
        <ul className="kb-menu" role="listbox" aria-label="Suggestions">
          {menu.items.map((it, i) => (
            <li key={i + it.label} role="option" aria-selected={i === menu.selected}>
              <button type="button" onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}
                onClick={() => { view.dispatch({ effects: setSelectedCompletion(i) }); acceptCompletion(view); view.focus(); }}>
                <span className="kb-menu-label" dir="auto">{it.label}</span>
                {it.detail && <span className="kb-menu-detail" dir="auto">{it.detail}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="kb-row">
      <div className="kb-scroll">
        {b("Checkbox", toggleTask, <IconCheckbox />)}
        {b("Bullet list", (v) => { const l = v.state.doc.lineAt(v.state.selection.main.head); if (!/^\s*[-*+] /.test(l.text)) v.dispatch({ changes: { from: l.from, insert: "- " } }); }, <IconList />)}
        {b("Heading (tap again for smaller)", cycleHeading, <span className="kb-txt">H</span>)}
        {b("Bold", wrap("**"), <span className="kb-txt b">B</span>)}
        {b("Italic", wrap("*"), <span className="kb-txt i">I</span>)}
        {b("Link a note", linkSel, <span className="kb-txt">[[</span>)}
        {b("Tag", (v) => type(v, "#", "", true), <span className="kb-txt">#</span>)}
        {b("Slash commands", (v) => type(v, "/", "", true), <span className="kb-txt">/</span>)}
        {b("Outdent", indentLess, <IconOutdent />)}
        {b("Indent", indentMore, <IconIndent />)}
        {b("Undo", undo, <IconUndo />)}
        {b("Redo", redo, <IconRedo />)}
        {path && b("Image/File", () => addImageOrFileTo(path), <IconImage />)}
        {path && b("Sketch", () => openSheet({ kind: "sketch", note: path }), <IconSketch />)}
        {path && b("Attach a file (encrypted)", () => attachTo(path), <IconPaperclip />)}
        {b("Find and replace", openSearchPanel, <IconSearch />)}
        {path && b("Ask Claude about this note", () => openSheet({ kind: "ask", path }), <IconSpark />)}
        {extra}
      </div>
      <button type="button" className="kb-btn kb-hide" aria-label="Hide the keyboard" title="Hide the keyboard"
        onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={() => view.contentDOM.blur()}><IconKeyboardDown /></button>
      </div>
    </div>,
    document.body,
  );
}
