/* The ⓘ panel of a note, a person or a journal day (PLAN.md §33), like Bear's: Statistics (words, characters,
   paragraphs, read time, when it was made and changed), Contents (its headings, the one at the top of the window
   marked; a click goes there) and Links (what links to it, where it's named without a link, related pages). A popover
   by the button from 768 px, a sheet on the iPhone. The tab shown last is kept per device. */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { countWords, headingsOf, type Heading } from "./editor/outline";
import { IconBacklink, IconInfo, IconOutline, IconStats } from "./Icons";
import { Seg, Sheet, useLocalState, useMedia } from "./ui";
import { swallowClick } from "../lib/backdrop";
import { gotoInEditor, whereInEditor } from "../lib/insert";
import { medDate } from "../lib/dates";

type Tab = "stats" | "contents" | "links";
const TITLES: Record<Tab, string> = { stats: "Statistics", contents: "Contents", links: "Links" };
const PANEL_W = 340;

export interface NoteInfoProps {
  path: string;
  body: string;
  created?: string;
  updated?: string;
  /** Linked from, Unlinked mentions, Related: each renders nothing when it has nothing */
  links: ReactNode;
}

export function InfoButton(p: NoteInfoProps) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={btn} type="button" className={`icon-btn subtle${open ? " on" : ""}`} aria-label="Info: statistics, contents and links" title="Info"
        aria-expanded={open} onClick={() => setOpen((o) => !o)}><IconInfo /></button>
      {open && <InfoPanel {...p} anchor={btn} onClose={() => setOpen(false)} />}
    </>
  );
}

function InfoPanel({ anchor, onClose, ...p }: NoteInfoProps & { anchor: React.RefObject<HTMLButtonElement | null>; onClose: () => void }) {
  const big = useMedia("(min-width: 768px)");
  const [tab, setTab] = useLocalState<Tab>("knowledgePath.infoTab", "stats");
  const body = <InfoBody {...p} tab={tab} setTab={setTab} onGo={onClose} />;
  if (!big) return <Sheet title={TITLES[tab]} onClose={onClose}>{body}</Sheet>;
  return <Popover anchor={anchor} onClose={onClose} label={TITLES[tab]}>{body}</Popover>;
}

/** By the button, its right edge under the button's (Bear's), inside the window; closes on a press outside or Esc. */
function Popover({ anchor, onClose, label, children }: { anchor: React.RefObject<HTMLButtonElement | null>; onClose: () => void; label: string; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<CSSProperties>({ visibility: "hidden" });
  useLayoutEffect(() => {
    const at = () => {
      const b = anchor.current?.getBoundingClientRect();
      if (!b) return;
      const left = Math.max(8, Math.min(b.right - PANEL_W, innerWidth - PANEL_W - 8));
      setPlace({ left, top: b.bottom + 6, maxHeight: innerHeight - b.bottom - 20 });
    };
    at();
    addEventListener("resize", at);
    return () => removeEventListener("resize", at);
  }, [anchor]);
  useEffect(() => {
    panel.current?.focus({ preventScroll: true });
    const off = (e: Event) => { const t = e.target as Node; if (!panel.current?.contains(t) && !anchor.current?.contains(t)) { onClose(); swallowClick(); } };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); anchor.current?.focus(); } };
    document.addEventListener("pointerdown", off);
    document.addEventListener("keydown", esc, true);
    return () => { document.removeEventListener("pointerdown", off); document.removeEventListener("keydown", esc, true); };
  }, [onClose, anchor]);
  return createPortal(
    <div ref={panel} className="info-panel" style={place} role="dialog" aria-label={label} tabIndex={-1}>
      <h2 className="info-title">{label}</h2>
      {children}
    </div>,
    document.body,
  );
}

function InfoBody({ path, body, created, updated, links, tab, setTab, onGo }: NoteInfoProps & { tab: Tab; setTab: (t: Tab) => void; onGo: () => void }) {
  const tabs: { id: Tab; label: ReactNode }[] = [
    { id: "stats", label: <><IconStats width={18} height={18} /><span className="visually-hidden">Statistics</span></> },
    { id: "contents", label: <><IconOutline width={18} height={18} /><span className="visually-hidden">Contents</span></> },
    { id: "links", label: <><IconBacklink width={18} height={18} /><span className="visually-hidden">Links</span></> },
  ];
  return (
    <div className="info-body">
      <Seg className="info-tabs" label="Show" value={tab} options={tabs} onChange={setTab} />
      {tab === "stats" && <Stats body={body} created={created} updated={updated} />}
      {tab === "contents" && <Contents path={path} body={body} onGo={onGo} />}
      {tab === "links" && <div className="info-links">{links}</div>}
    </div>
  );
}

/** Lines with text outside code fences' markers: Bear's paragraphs. */
export function paragraphsOf(body: string): number {
  return body.split("\n").filter((l) => l.trim() && !/^\s*(```|~~~)/.test(l)).length;
}

/** "12 Dec 2026 at 11:32" (or the day alone). */
const longWhen = (v: string) => `${medDate(v.slice(0, 10))}${v.length > 10 ? ` at ${v.slice(11, 16)}` : ""}`;

function Stats({ body, created, updated }: { body: string; created?: string; updated?: string }) {
  const words = countWords(body);
  const read = words ? Math.max(1, Math.round(words / 230)) : 0;
  const tiles: [string, string][] = [
    [words.toLocaleString("en-GB"), words === 1 ? "Word" : "Words"],
    [body.replace(/\n/g, "").length.toLocaleString("en-GB"), "Characters"],
    [paragraphsOf(body).toLocaleString("en-GB"), "Paragraphs"],
    [`${read}m`, "Read time"],
  ];
  return (
    <>
      <div className="info-tiles">
        {tiles.map(([n, l]) => <div key={l} className="info-tile"><b>{n}</b><span>{l}</span></div>)}
      </div>
      {(updated || created) && (
        <div className="info-dates">
          {updated && <div><b>{longWhen(updated)}</b><span>Modified</span></div>}
          {created && <div><b>{longWhen(created)}</b><span>Created</span></div>}
        </div>
      )}
    </>
  );
}

function Contents({ path, body, onGo }: { path: string; body: string; onGo: () => void }) {
  const hs = headingsOf(body);
  // the heading at the top of the window: the last one above the editor's top line
  const [at] = useState(() => {
    const top = whereInEditor(path);
    if (top == null) return -1;
    let cur = -1;
    hs.forEach((h, i) => { if (h.line <= top) cur = i; });
    return cur;
  });
  if (!hs.length) return <p className="muted small info-empty">No headings yet. A line starting with # is one.</p>;
  const top = Math.min(...hs.map((h) => h.level));
  const go = (h: Heading) => { gotoInEditor(path, h.line); onGo(); };
  return (
    <ul className="info-toc">
      {hs.map((h, i) => (
        <li key={`${h.line}`}>
          <button type="button" dir="auto" aria-current={i === at ? "location" : undefined} style={{ paddingInlineStart: 10 + (h.level - top) * 14 }} onClick={() => go(h)}>{h.text}</button>
        </li>
      ))}
    </ul>
  );
}
