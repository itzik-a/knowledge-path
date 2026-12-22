/* Searching inside a book (PLAN.md §46), for the EPUB reader: a panel with a field, the matches listed by chapter
   with the words around them; a tap turns the reader to the match (EpubReader marks it). The search runs on this
   device over the chapters' text as the reader shows it (src/lib/epub.ts `chapterText`), folded so case, accents
   and Hebrew points don't matter (shared/epubs.ts `findInText`); a few chapters at a time, so typing stays smooth. */
import { useEffect, useMemo, useRef, useState } from "react";
import { excerptOf, findInText } from "../../shared/epubs.ts";
import { chapterText, chapterTitle, type EpubBook } from "../lib/epub";
import { IconClose, IconSearch } from "./Icons";

/** At most this many matches are listed. */
const MAX_HITS = 500;

export interface BookHit { ch: number; start: number; end: number; pre: string; hit: string; post: string }

export interface BookSearch { query: string; hits: BookHit[]; done: boolean; searched: number; titles: Map<number, string> }

/** The matches for `query` in `book` (two characters or more), found a few chapters at a time. */
export function useBookSearch(book: EpubBook | null, query: string): BookSearch {
  const texts = useRef(new Map<number, string>());
  const titles = useRef(new Map<number, string>());
  const [res, setRes] = useState<BookSearch>({ query: "", hits: [], done: true, searched: 0, titles: titles.current });
  useEffect(() => { texts.current.clear(); titles.current.clear(); }, [book]);
  useEffect(() => {
    const q = query.trim();
    if (!book || q.length < 2) { setRes({ query: q, hits: [], done: true, searched: 0, titles: titles.current }); return; }
    let alive = true;
    const t = setTimeout(async () => {
      const hits: BookHit[] = [];
      let last = performance.now();
      for (let i = 0; i < book.spine.length && hits.length < MAX_HITS; i++) {
        let text = texts.current.get(i);
        if (text == null) {
          const c = chapterText(book, i);
          text = c.text;
          texts.current.set(i, text);
          titles.current.set(i, chapterTitle(book, i, c.heading));
        }
        for (const h of findInText(text, q, MAX_HITS - hits.length)) hits.push({ ch: i, ...h, ...excerptOf(text, h) });
        if (performance.now() - last > 40) {
          setRes({ query: q, hits: [...hits], done: false, searched: i + 1, titles: titles.current });
          await new Promise((r) => setTimeout(r, 0));
          if (!alive) return;
          last = performance.now();
        }
      }
      if (alive) setRes({ query: q, hits, done: true, searched: book.spine.length, titles: titles.current });
    }, 220);
    return () => { alive = false; clearTimeout(t); };
  }, [book, query]);
  return res;
}

export function EpubSearchPanel({ book, query, setQuery, search, current, onPick, onClose }: {
  book: EpubBook; query: string; setQuery: (q: string) => void; search: BookSearch; current: number;
  onPick: (i: number) => void; onClose: () => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => { field.current?.focus(); field.current?.select(); }, []);
  // Esc closes the panel, not the reader
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(); } };
    document.addEventListener("keydown", esc, true);
    return () => document.removeEventListener("keydown", esc, true);
  }, [onClose]);
  const groups = useMemo(() => {
    const out: { ch: number; items: { h: BookHit; i: number }[] }[] = [];
    search.hits.forEach((h, i) => {
      const g = out[out.length - 1];
      if (g?.ch === h.ch) g.items.push({ h, i }); else out.push({ ch: h.ch, items: [{ h, i }] });
    });
    return out;
  }, [search.hits]);
  const q = query.trim();
  const n = search.hits.length;
  const status = q.length < 2 ? "Two letters or more"
    : !search.done ? `Searching… ${n ? `${n} so far` : ""}`
    : !n ? "Not in this book"
    : n >= MAX_HITS ? `The first ${MAX_HITS} matches` : n === 1 ? "1 match" : `${n} matches`;
  return (
    <section className="epub-toc epub-search card" aria-label="Search in this book">
      <form className="epub-search-field" role="search" onSubmit={(e) => { e.preventDefault(); if (n) onPick(Math.max(0, current)); }}>
        <IconSearch />
        <input ref={field} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search in this book"
          aria-label="Search in this book" dir="auto" lang={book.meta.language} enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} />
        <button type="button" className="icon-btn subtle" aria-label="Close the search" onClick={onClose}><IconClose /></button>
      </form>
      <p className="epub-search-status muted small" aria-live="polite">{status}</p>
      {groups.map((g) => (
        <div key={g.ch} className="epub-search-group">
          <h3 className="small" dir="auto">{search.titles.get(g.ch) ?? chapterTitle(book, g.ch)}</h3>
          <ol>
            {g.items.map(({ h, i }) => (
              <li key={i}>
                <button type="button" className={`link${i === current ? " on" : ""}`} aria-current={i === current || undefined} dir="auto" onClick={() => onPick(i)}>
                  {h.pre}<mark>{h.hit}</mark>{h.post}
                </button>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </section>
  );
}
