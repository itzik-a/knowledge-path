/* Find on the page (⌘F while reading, "Find on page" in a page's More menu, a chapter's magnifier, or a search result
   opened with `?find=<words>` in its hash): a bar stuck to the top of the page with the count, ↑ ↓ and close. Matches
   are marked without touching the DOM (src/lib/find.ts) and found again when the page's text changes. Mounted by
   DocPage, so elsewhere ⌘F stays the browser's own. */
import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { clearMarks, fallbackTerms, FIND_EVENT, findRanges, firstFromScreen, markRanges, openFind, revealRange, type FindRequest } from "../lib/find";
import { readHash } from "../lib/route";
import { IconChevronDown, IconClose, IconSearch } from "./Icons";

/** The note column when a note is open beside the Notes list (views/NotesView.tsx), else the page. */
const root = () => document.querySelector(".note-col") ?? document.querySelector("main.main");
/** How much of the top of the screen the sticky bars cover (the iPhone's top bar, and the find bar itself). */
function topClear(bar: HTMLElement | null): number {
  const top = document.querySelector(".topbar")?.getBoundingClientRect();
  const own = bar?.getBoundingClientRect();
  return Math.max(top && top.height ? top.bottom : 0, own ? own.bottom : 0);
}

/** The words a search result was opened with: taken off the hash at once, so Back to this page doesn't find again. */
function takeFindParam(): string | null {
  const r = readHash();
  const q = r.params.get("find");
  if (q == null) return null;
  r.params.delete("find");
  const rest = r.params.toString();
  history.replaceState(history.state, "", location.hash.slice(0, location.hash.indexOf("?")) + (rest ? `?${rest}` : ""));
  return q;
}

export function FindHost() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [count, setCount] = useState(0);
  const [cur, setCur] = useState(-1);
  const [again, setAgain] = useState(0); // a search result opened again with the same words
  const openRef = useRef(false);
  openRef.current = open;
  const ranges = useRef<Range[]>([]);
  const curRef = useRef(-1);
  const bar = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  const show = useCallback((rs: Range[], i: number, reveal: boolean) => {
    ranges.current = rs;
    curRef.current = rs.length ? Math.min(Math.max(i, 0), rs.length - 1) : -1;
    setCount(rs.length);
    setCur(curRef.current);
    markRanges(rs, rs[curRef.current]);
    if (reveal && rs[curRef.current]) revealRange(rs[curRef.current], topClear(bar.current));
  }, []);

  const step = useCallback((by: number) => {
    const rs = ranges.current;
    if (!rs.length) return;
    show(rs, (curRef.current + by + rs.length) % rs.length, true);
  }, [show]);

  const close = useCallback(() => {
    setOpen(false);
    ranges.current = [];
    curRef.current = -1;
    clearMarks();
  }, []);

  // opened from a search result: the words searched for, else the longest of them that's on the page; nothing → stay shut
  const fromSearch = useCallback((words: string) => {
    let tries = 0;
    const attempt = () => {
      const el = root();
      if (!el) return;
      for (const t of [words, ...fallbackTerms(words)]) {
        const rs = findRanges(el, t);
        if (rs.length) { setQ(t); setOpen(true); setAgain((n) => n + 1); return; }
      }
      if (++tries < 3) setTimeout(attempt, 300); // the page may still be filling in (embeds, a lazy part)
    };
    requestAnimationFrame(attempt);
  }, [show]);

  useEffect(() => {
    const onReq = (e: Event) => {
      const { q: want } = (e as CustomEvent<FindRequest>).detail ?? {};
      // rendered at once and focused within the tap, or the iPhone won't bring up the keyboard
      flushSync(() => { setOpen(true); if (want != null) setQ(want); });
      input.current?.focus();
      input.current?.select();
    };
    const onHash = () => { const w = takeFindParam(); if (w) fromSearch(w); };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && openRef.current && !e.defaultPrevented && !document.querySelector("dialog[open], [role=menu]")) { close(); return; }
      const mod = e.metaKey || e.ctrlKey;
      if (!mod || e.altKey || e.defaultPrevented || document.querySelector("dialog[open]")) return;
      const k = e.key.toLowerCase();
      if (k === "f" && !e.shiftKey) { e.preventDefault(); void openFind(); }
      else if (k === "g" && ranges.current.length) { e.preventDefault(); step(e.shiftKey ? -1 : 1); }
    };
    window.addEventListener(FIND_EVENT, onReq);
    window.addEventListener("hashchange", onHash);
    window.addEventListener("keydown", onKey);
    onHash();
    return () => {
      window.removeEventListener(FIND_EVENT, onReq);
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener("keydown", onKey);
      clearMarks();
    };
  }, [fromSearch, step, close]);

  // typing: find again, from the first match on screen
  useEffect(() => {
    if (!open) return;
    const el = root();
    if (!el || !q.trim()) { show([], -1, false); return; }
    const rs = findRanges(el, q);
    show(rs, firstFromScreen(rs, topClear(bar.current)), true);
  }, [open, q, show, again]);

  // the page's text changed (sync, a lazy part, a folded callout opened): find again, keeping the place
  useEffect(() => {
    const el = root();
    if (!open || !el) return;
    let t = 0;
    const mo = new MutationObserver((list) => {
      if (list.every((m) => bar.current?.contains(m.target))) return;
      clearTimeout(t);
      t = window.setTimeout(() => { if (q.trim()) show(findRanges(el, q), curRef.current, false); }, 150);
    });
    mo.observe(el, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["open", "hidden", "class"] });
    return () => { mo.disconnect(); clearTimeout(t); };
  }, [open, q, show]);

  if (!open) return null;
  return (
    <div className="find-bar" ref={bar} role="search">
      <label className="search sm">
        <IconSearch />
        <input ref={input} type="search" dir="auto" enterKeyHint="search" placeholder="Find on page" aria-label="Find on page" value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); step(e.shiftKey ? -1 : 1); }
            else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
          }} />
        {q.trim() && <span className="find-count muted small" aria-live="polite">{count ? `${cur + 1} of ${count}` : "None"}</span>}
      </label>
      <button type="button" className="icon-btn subtle" onClick={() => step(-1)} disabled={!count} aria-label="Previous match" title="Previous (⇧↩)"><IconChevronDown className="flip-y" /></button>
      <button type="button" className="icon-btn subtle" onClick={() => step(1)} disabled={!count} aria-label="Next match" title="Next (↩)"><IconChevronDown /></button>
      <button type="button" className="icon-btn subtle" onClick={close} aria-label="Close find" title="Close (Esc)"><IconClose /></button>
    </div>
  );
}

/** A magnifier that opens find, for pages without a More menu (a book's chapter). */
export function FindButton() {
  return <button type="button" className="icon-btn subtle" onClick={() => void openFind()} aria-label="Find on page" title="Find on page (⌘F)"><IconSearch /></button>;
}

/** The More menus' item. */
export const findItem = { label: "Find on page", run: () => void openFind() };
