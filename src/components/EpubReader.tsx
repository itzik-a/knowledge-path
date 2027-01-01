/* The EPUB reader (PLAN.md §45; lazy; sheet { kind: "epub", path: <the book's page>, chapter? }), full screen, in
   pages like a Kindle. A chapter (src/lib/epub.ts, cleaned) is set in the app's reading type (the Aa panel: font,
   size, spacing, alignment, theme) in CSS columns the height of the screen: one page, or two side by side when the
   window is wide. The page box is the multi-column element itself, overflow hidden, and turning a page sets its
   scrollLeft by one page (the box's width plus the gap); a right-to-left book's columns run the other way.
   Turning: a swipe, a tap on the left or right edge, the arrow keys, Space / Shift-Space, Page Up / Down, a
   trackpad's sideways swipe or the wheel. Past a chapter's last page comes the next chapter in the spine (books'
   "non-linear" items, such as notes, only through their links). The page curls over like paper, under the finger when
   it's swiped (PLAN.md §69, src/lib/pageTurn.ts): on copies of the chapter laid out just as the page is, kept ready in
   the stage over it.
   Where I am is the chapter and the number of characters before the page's first one, so a different window or
   text size opens at the same words; kept per book in `.hub/books/places.json` (src/state/bookPlaces.ts).
   Highlights: selecting a passage offers Highlight and Claude (as in the PDF reader); a highlight goes into the
   book page's `## Highlights` with its chapter as the comment (`chapterLink`), and the chapter's highlights are
   marked with the CSS Custom Highlight API (`::highlight(kp-epub)`), so the page's text is never changed. Opened
   with `find` (a highlight's quote), the reader turns to the page it's on.
   PLAN.md §46: Search (the bar's magnifier, ⌘F) lists the book's matches by chapter (components/EpubSearch.tsx); a
   tap turns to the match, marked (`::highlight(kp-epub-find)`), and the footer then steps through them (⌘G, ⇧⌘G).
   A footnote link opens its note in a pop-up by the link (`footnoteOf`), with Go to the note for the whole page. */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { chapterLink, chapterOf, epubOf, firstWordOn, fragOf, pathOf, progressOf } from "../../shared/epubs.ts";
import { cleanSelection, rangesFor } from "../../shared/pdfs.ts";
import { parseHighlights } from "../../shared/vault.ts";
import { addHighlight } from "../state/actions";
import { showToast } from "../lib/toast";
import { useHeldSelection } from "../lib/selection";
import { ExplainSheet, aroundOf, type ExplainTarget } from "./Explain";
import { WordDrawer, type DrawerWord } from "./WordDrawer";
import { oneWord } from "../../shared/translate.ts";
import { chapterTitle, flatToc, footnoteOf, openEpub, readChapter, spineIndexOf, type EpubBook } from "../lib/epub";
import { swallowClick } from "../lib/backdrop";
import { EpubSearchPanel, useBookSearch } from "./EpubSearch";
import { loadPdf } from "../state/pdfs";
import { closeBook, placeOf, setPlace } from "../state/bookPlaces";
import { useIndex } from "../state/store";
import { useReading } from "../lib/reading";
import { curls, usePageTurn, type Dir } from "../lib/pageTurn";
import type { CurlSetup } from "../lib/curl";
import { ReadingButton } from "./ReadingPanel";
import { IconBack, IconClose, IconList, IconNext, IconQuote, IconSearch, IconSpark } from "./Icons";

/** The space between columns (and on each side of the page, but on a phone), in px. */
const GAP = 48;
/** From this wide (px of page box), two pages side by side. */
const TWO_FROM = 900;

/** A file bigger than this (a whole book in one chapter) turns without the curl: laying out its copies would hold each turn up. */
const CURL_MAX = 1_000_000;

type Pos = { ch: number; char: number };
/** A page of a chapter; "last" before the chapter is laid out. */
type Spot = { ch: number; p: number | "last" };

const textNodesIn = (root: Element | null) => {
  const out: Text[] = [];
  if (!root) return out;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) out.push(n as Text);
  return out;
};

/** The CSS Custom Highlight API, where there is one. */
const marker = () => {
  const reg = (CSS as unknown as { highlights?: Map<string, unknown> }).highlights;
  const HL = (window as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
  return reg && HL ? { set: (name: string, r: Range[]) => { if (r.length) reg.set(name, new HL(...r)); else reg.delete(name); }, clear: (name: string) => { reg.delete(name); } } : null;
};

export function EpubReader({ path, chapter, find, onClose }: { path: string; chapter?: number; find?: string; onClose: () => void }) {
  const ix = useIndex();
  const d = ix.docs.get(path);
  const epub = d ? epubOf(d.fm) : undefined;
  const reading = useReading();
  const dlg = useRef<HTMLDialogElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [book, setBook] = useState<EpubBook | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ch, setCh] = useState(-1);
  const [pg, setPg] = useState(0);
  const [pages, setPages] = useState(1);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [toc, setToc] = useState(false);
  const [back, setBack] = useState<Pos[]>([]);
  // the place I'm at, or on my way to: a character, the last page, an element's id, a quote. Only moving in the book
  // changes it; a new size or type, a picture or a font that comes late, lays the chapter out again and lands on it again.
  // (Until 2026-12-25 they went by the page shown, measured in the new layout: a picture that came while a book was
  // opening left it a page early, and turning the phone kept the page's number, not its words.)
  const land = useRef<{ char?: number; last?: boolean; frag?: string; quote?: string }>({});
  const urls = useRef(new Map<string, string>());
  const [dlgEl, setDlgEl] = useState<HTMLDialogElement | null>(null);

  useEffect(() => { dlg.current?.showModal(); setDlgEl(dlg.current); }, []);
  const close = () => dlg.current?.close();

  // open the book: from this device, else downloaded from the vault
  useEffect(() => {
    if (!epub) return;
    let alive = true;
    (async () => {
      try {
        const blob = await loadPdf(epub);
        const b = openEpub(new Uint8Array(await blob.arrayBuffer()));
        if (!alive) return;
        setBook(b);
        const was = placeOf(epub);
        const start = chapter != null ? Math.min(Math.max(0, chapter - 1), b.spine.length - 1) : was && was.chapter < b.spine.length ? was.chapter : Math.max(0, b.spine.findIndex((s) => s.linear));
        land.current = chapter != null ? { quote: find } : { char: was?.chapter === start ? was.char : 0 };
        setCh(start);
      } catch (e) {
        if (alive) setErr((e as Error).message || "Couldn't open the EPUB");
      }
    })();
    const all = urls.current;
    return () => { alive = false; for (const u of all.values()) URL.revokeObjectURL(u); all.clear(); };
  }, [epub, chapter]);

  // the page box's size follows the window
  useEffect(() => {
    const el = view.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // the margin on each side: narrower on a phone
  const side = size.w < 600 ? 24 : GAP;
  const boxW = Math.max(0, size.w - side * 2);
  const cols = boxW >= TWO_FROM ? 2 : 1;
  const step = boxW + GAP;
  const rtl = !!book?.meta.rtl;

  const chapterData = useMemo(() => (book && ch >= 0 ? readChapter(book, book.spine[ch].href) : null), [book, ch]);
  const title = book && ch >= 0 ? chapterTitle(book, ch, chapterData?.heading) : d?.title ?? "Book";

  // ── measuring: which page a character is on, which character starts a page ──
  const pageOfX = useCallback((r: DOMRect) => {
    const b = box.current!;
    const br = b.getBoundingClientRect();
    const x = rtl ? br.right - r.right - b.scrollLeft : r.left - br.left + b.scrollLeft;
    return Math.max(0, Math.floor((x + 1) / step));
  }, [rtl, step]);

  const textNodes = useCallback(() => textNodesIn(box.current), []);

  const rectAt = (t: Text, i: number) => {
    const r = document.createRange();
    r.setStart(t, i);
    r.setEnd(t, Math.min(t.length, i + 1));
    return r.getClientRects()[0] ?? null;
  };

  const pageOfChar = useCallback((char: number) => {
    let acc = 0;
    for (const t of textNodes()) {
      if (acc + t.length > char) {
        const rect = rectAt(t, Math.max(0, char - acc));
        return rect ? pageOfX(rect) : 0;
      }
      acc += t.length;
    }
    return Number.MAX_SAFE_INTEGER;
  }, [textNodes, pageOfX]);

  /** The first word on page `p`: inside a paragraph when one runs over from the page before (a long one can fill pages,
      and the next one's start would be further on than I am). */
  const charOfPage = useCallback((p: number) => {
    const on = (t: Text, i: number) => { const r = rectAt(t, i); return !!r && pageOfX(r) >= p; };
    let acc = 0, before: { t: Text; at: number } | null = null; // the last text that starts on an earlier page
    const over = () => { const i = before ? firstWordOn(before.t.data, (n) => on(before!.t, n)) : -1; return i < 0 ? -1 : before!.at + i; };
    for (const t of textNodes()) {
      const i = t.data.search(/\S/);
      if (i >= 0) {
        if (on(t, i)) { const o = over(); return o < 0 ? acc + i : o; }
        before = { t, at: acc };
      }
      acc += t.length;
    }
    const o = over();
    return o < 0 ? acc : o;
  }, [textNodes, pageOfX]);

  // ── laying out a chapter ──
  const goPage = useCallback((p: number) => {
    const b = box.current;
    if (!b) return;
    b.scrollLeft = (rtl ? -1 : 1) * p * step;
    setPg(p);
  }, [rtl, step]);

  const layout = useCallback(() => {
    const b = box.current;
    if (!b || !boxW) return;
    const n = Math.max(1, Math.round((b.scrollWidth + GAP) / step));
    setPages(n);
    const l = land.current;
    let p = 0;
    if (l.last) p = n - 1;
    else if (l.frag) {
      const el = b.querySelector(`[data-eid="${CSS.escape(l.frag)}"]`);
      if (el) p = pageOfX(el.getBoundingClientRect());
    } else if (l.quote) {
      const nodes = textNodes();
      const at = rangesFor(nodes.map((t) => t.data), l.quote)[0];
      const rect = at ? rectAt(nodes[at.i], at.from) : null;
      if (rect) p = pageOfX(rect);
    } else if (l.char) p = pageOfChar(l.char);
    goPage(Math.min(n - 1, Math.max(0, p)));
  }, [boxW, step, pageOfX, pageOfChar, goPage, textNodes]);

  // a picture inside the EPUB as a URL, made once
  const srcOf = useCallback((p: string) => {
    let u = urls.current.get(p);
    if (!u && book) {
      const bytes = book.bytes(p);
      if (bytes) { u = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: book.types.get(p) || "image/jpeg" })); urls.current.set(p, u); }
    }
    return u;
  }, [book]);

  const relayout = useRef(layout);
  relayout.current = layout;

  // a chapter's HTML goes in (pictures from inside the EPUB), then it's laid out
  useLayoutEffect(() => {
    const b = box.current;
    if (!b || !book || !chapterData) return;
    b.innerHTML = chapterData.html;
    for (const img of b.querySelectorAll<HTMLImageElement>("img[data-src]")) {
      const u = srcOf(img.dataset.src!);
      if (u) img.src = u;
      // a picture changes the layout when it arrives
      img.addEventListener("load", () => relayout.current(), { once: true });
    }
    layout();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book, chapterData]);

  const pgRef = useRef(pg);
  pgRef.current = pg;
  // a new size or type
  useLayoutEffect(() => {
    if (chapterData && boxW) layout();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boxW, size.h, cols, reading.font, reading.size, reading.spacing, reading.align]);
  useEffect(() => { void document.fonts?.ready.then(() => { if (box.current) layout(); }); }, [layout]);

  // the box must stay on its page (a drag-selection or the browser's find would scroll it)
  useEffect(() => {
    const b = box.current;
    if (!b) return;
    const keep = () => { const want = (rtl ? -1 : 1) * pgRef.current * step; if (Math.abs(b.scrollLeft - want) > 1) b.scrollLeft = want; };
    b.addEventListener("scroll", keep);
    return () => b.removeEventListener("scroll", keep);
  }, [rtl, step]);

  // ── where I am ──
  const lengths = useMemo(() => book?.spine.map((s) => s.size) ?? [], [book]);
  const char = useMemo(() => (chapterData && box.current ? land.current.char ?? charOfPage(pg) : 0), [chapterData, pg, pages, charOfPage]); // eslint-disable-line react-hooks/exhaustive-deps
  const progress = book && ch >= 0 ? progressOf(lengths, ch, char) : 0;
  /** when I last moved in the book since opening it (a page, the contents, a link, a search); 0: not yet */
  const moved = useRef(0);
  useEffect(() => {
    if (!epub || !book || ch < 0 || !moved.current) return;
    setPlace(epub, { chapter: ch, char, progress }, moved.current);
  }, [epub, book, ch, char, progress]);
  useEffect(() => {
    if (!epub) return;
    const bye = () => closeBook(path, epub);
    addEventListener("pagehide", bye);
    return () => { removeEventListener("pagehide", bye); bye(); };
  }, [path, epub]);

  // ── highlights ──
  const quotes = useMemo(() => parseHighlights(d?.body ?? "").map((h) => ({ ch: (chapterOf(h.comment) ?? 0) - 1, quote: h.quote })), [d?.body]);
  const [found, setFound] = useState<{ ch: number; start: number; end: number } | null>(null);
  // the copies that turn (below), and the chapter each holds
  const copies = useRef<{ page: HTMLDivElement | null; text: HTMLDivElement | null; ch: number }[]>([0, 1, 2].map(() => ({ page: null, text: null, ch: -1 })));
  /** Marks the highlights and the search's match, on the page and on its copies. */
  const mark = useCallback(() => {
    const m = marker();
    if (!m) return;
    const kept: Range[] = [], match: Range[] = [];
    for (const { text, ch: c } of [{ text: box.current, ch }, ...copies.current]) {
      const qs = quotes.filter((q) => q.ch === c);
      if (c < 0 || (!qs.length && found?.ch !== c)) continue;
      const nodes = textNodesIn(text);
      const range = (a: Text, from: number, b: Text, to: number) => { const r = document.createRange(); r.setStart(a, from); r.setEnd(b, to); return r; };
      for (const q of qs) for (const { i, from, to } of rangesFor(nodes.map((t) => t.data), q.quote)) kept.push(range(nodes[i], from, nodes[i], to));
      if (found?.ch !== c) continue;
      let acc = 0, start: { t: Text; at: number } | null = null;
      for (const t of nodes) {
        if (!start && acc + t.length > found.start) start = { t, at: found.start - acc };
        if (start && acc + t.length >= found.end) { match.push(range(start.t, start.at, t, found.end - acc)); break; }
        acc += t.length;
      }
    }
    m.set("kp-epub", kept);
    m.set("kp-epub-find", match);
  }, [quotes, found, ch]);
  useEffect(() => { if (chapterData) mark(); }, [mark, chapterData]);
  useEffect(() => () => { const m = marker(); m?.clear("kp-epub"); m?.clear("kp-epub-find"); }, []);

  const chRef = useRef(ch);
  chRef.current = ch;
  const { sel, buttonProps } = useHeldSelection(box, (sl) => {
    const text = cleanSelection(sl.toString());
    return text ? { text, ch: chRef.current, around: aroundOf(sl) } : null;
  });
  const [explain, setExplain] = useState<ExplainTarget | null>(null);
  // one word selected: the word drawer (PLAN.md §45) in place of the buttons
  const [drawer, setDrawer] = useState<(DrawerWord & { ch: number }) | null>(null);
  const single = sel ? oneWord(sel.text) : null;
  useEffect(() => {
    if (!sel) return;
    const w = oneWord(sel.text);
    setDrawer(w ? { word: w, around: sel.around, ch: sel.ch } : null);
  }, [sel]);
  const keep = (v: { text: string; ch: number }) => {
    if (!epub || !book) return;
    addHighlight(path, v.text, chapterLink(epub, v.ch + 1, chapterTitle(book, v.ch)));
    showToast("Highlighted");
  };

  // ── turning ──
  const nextLinear = (from: number, dir: 1 | -1) => {
    if (!book) return -1;
    for (let i = from + dir; i >= 0 && i < book.spine.length; i += dir) if (book.spine[i].linear) return i;
    return -1;
  };
  /** The page a turn goes to. */
  const spotAt = (dir: Dir): Spot | null => {
    const p = pgRef.current + dir;
    if (!book || ch < 0) return null;
    if (p >= 0 && p < pages) return { ch, p };
    const to = nextLinear(ch, dir);
    return to < 0 ? null : { ch: to, p: dir > 0 ? 0 : "last" };
  };
  const commit = (dir: Dir) => {
    const to = spotAt(dir);
    if (!to) return;
    setNote(null);
    moved.current = Date.now();
    if (to.ch === ch) { const p = to.p as number; land.current = { char: charOfPage(p) }; goPage(p); return; }
    land.current = dir > 0 ? {} : { last: true };
    setCh(to.ch);
  };

  // ── the copies a turn plays on (PLAN.md §69) ──
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => { for (const c of copies.current) { c.ch = -1; c.text?.replaceChildren(); } }, [book]);
  /** A copy for each chapter asked for, those that hold it already first; the others get its text. */
  const copiesOf = (want: number[]) => {
    const free = [...copies.current];
    const take = (ok: (c: (typeof free)[number]) => boolean) => { const i = free.findIndex(ok); return i < 0 ? undefined : free.splice(i, 1)[0]; };
    const out = want.map((c) => take((x) => x.ch === c));
    let filled = false;
    want.forEach((c, i) => {
      if (out[i]) return;
      const x = take(() => true)!;
      out[i] = x;
      if (!x.text || !book) return;
      x.text.innerHTML = c === ch && chapterData ? chapterData.html : readChapter(book, book.spine[c].href).html;
      for (const img of x.text.querySelectorAll<HTMLImageElement>("img[data-src]")) { const u = srcOf(img.dataset.src!); if (u) img.src = u; }
      x.ch = c;
      filled = true;
    });
    if (filled) mark();
    return out as typeof free;
  };
  const one = cols === 1;
  const big = (c: number) => (book?.spine[c]?.size ?? 0) > CURL_MAX;
  /** Gets a turn ready: what's on each side of the leaf, and the leaf. Going back with one page, the page before comes
      back over this one; with two, the left leaf turns to the right. */
  const prepare = (dir: Dir): CurlSetup | null => {
    const to = spotAt(dir);
    if (!to || !boxW || big(ch) || big(to.ch)) return null;
    const now: Spot = { ch, p: pgRef.current };
    const folded = one && dir < 0;
    const spots = [folded ? now : to, folded ? to : now, one && !folded ? now : to]; // under, flat, back
    const [under, flat, back] = copiesOf(spots.map((s) => s.ch)).map((c, i) => {
      const t = c.text, p = spots[i].p;
      // a picture still on its way would put the words elsewhere than on the page
      if (!t || !c.page || [...t.querySelectorAll("img")].some((m) => m.src && !m.complete)) return null;
      const n = p === "last" ? Math.max(1, Math.round((t.scrollWidth + GAP) / step)) - 1 : p;
      t.scrollLeft = (rtl ? -1 : 1) * n * step;
      return c.page;
    });
    if (!under || !flat || !back) return null;
    const right = one ? !rtl : (dir > 0) !== rtl;
    return { under, flat, back, one, folded, leaf: { spine: one ? (rtl ? size.w : 0) : size.w / 2, w: one ? size.w : size.w / 2, top: 0, h: size.h, dir: right ? 1 : -1 } };
  };
  const warm = useRef(() => {});
  warm.current = () => {
    if (!book || ch < 0 || !boxW || big(ch) || !curls() || turner.busy()) return;
    const next = pg >= pages - 1 ? nextLinear(ch, 1) : -1, prev = pg === 0 ? nextLinear(ch, -1) : -1;
    const other = next >= 0 ? next : prev;
    if (other >= 0 && big(other)) return;
    for (const c of copiesOf(other < 0 ? [ch, ch, ch] : [ch, other, next >= 0 && prev >= 0 ? prev : one && next >= 0 ? ch : other])) void c.text?.scrollWidth; // laid out now, not in the turn
  };
  const selecting = () => { const s = document.getSelection(); return !!s && !s.isCollapsed; };
  const turner = usePageTurn({ stage, rtl, has: (dir) => !!spotAt(dir), prepare, commit, free: () => !selecting(), done: () => { setTimeout(() => warm.current(), 60); } });
  const turn = turner.turn;
  // the copies are made ready once the page has settled, so a turn starts at once
  useEffect(() => {
    const t = setTimeout(() => warm.current(), 300);
    return () => clearTimeout(t);
  }, [book, ch, pg, pages, boxW, size.h, reading]);
  useEffect(() => turner.stop, [turner, boxW, size.h, reading]); // a new layout ends a turn half way

  const goTo = useCallback((href: string, remember = true) => {
    if (!book) return;
    const i = spineIndexOf(book, href);
    if (i < 0) return;
    moved.current = Date.now();
    if (remember) setBack((s) => [...s, { ch, char }]);
    const frag = fragOf(href);
    land.current = frag ? { frag } : {};
    if (i === ch) layout(); else setCh(i);
    setToc(false);
  }, [book, ch, char, layout]);

  const goBack = () => {
    const last = back[back.length - 1];
    if (!last) return;
    moved.current = Date.now();
    setBack((s) => s.slice(0, -1));
    land.current = { char: last.char };
    if (last.ch === ch) layout(); else setCh(last.ch);
  };

  // ── searching (PLAN.md §46) ──
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const search = useBookSearch(book, query);
  const [hitAt, setHitAt] = useState(-1);
  const searchBack = useRef(false); // Back returns to where the search started, once per search
  useEffect(() => { setHitAt(-1); searchBack.current = false; if (search.query.length < 2) setFound(null); }, [search.query]);
  const goToHit = useCallback((i: number) => {
    const h = search.hits[i];
    if (!h || !book) return;
    moved.current = Date.now();
    if (!searchBack.current) { setBack((s) => [...s, { ch, char }]); searchBack.current = true; }
    setHitAt(i);
    setFound({ ch: h.ch, start: h.start, end: h.end });
    setSearchOpen(false);
    setToc(false);
    setNote(null);
    land.current = { char: h.start };
    if (h.ch === ch) layout(); else setCh(h.ch);
  }, [search.hits, book, ch, char, layout]);
  const stepHit = useCallback((dir: 1 | -1) => {
    const n = search.hits.length;
    if (n) goToHit(hitAt < 0 ? 0 : (hitAt + dir + n) % n);
  }, [search.hits.length, hitAt, goToHit]);
  const endSearch = () => { setFound(null); setHitAt(-1); setQuery(""); };

  // ── a footnote in a pop-up (PLAN.md §46) ──
  const [note, setNote] = useState<{ html: string; href: string; r: DOMRect } | null>(null);
  const noteBox = useRef<HTMLDivElement>(null);
  const [notePos, setNotePos] = useState<React.CSSProperties | null>(null);
  useLayoutEffect(() => {
    const el = noteBox.current;
    if (!note || !el) { setNotePos(null); return; }
    for (const img of el.querySelectorAll<HTMLImageElement>("img[data-src]")) { const u = srcOf(img.dataset.src!); if (u) img.src = u; }
    const vw = window.innerWidth, vh = window.visualViewport?.height ?? window.innerHeight;
    const w = el.offsetWidth, h = el.offsetHeight, r = note.r;
    const top0 = 60, bottom0 = vh - 56;
    let top = r.bottom + 8;
    if (top + h > bottom0) top = Math.max(top0, r.top - 8 - h);
    const left = Math.min(Math.max(12, r.left + r.width / 2 - w / 2), vw - w - 12);
    setNotePos({ top, left });
  }, [note, srcOf]);
  useEffect(() => {
    if (!note) return;
    const off = (e: Event) => { if (!noteBox.current?.contains(e.target as Node)) { setNote(null); swallowClick(); } };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setNote(null); } };
    document.addEventListener("pointerdown", off, true);
    document.addEventListener("keydown", esc, true);
    return () => { document.removeEventListener("pointerdown", off, true); document.removeEventListener("keydown", esc, true); };
  }, [note]);
  /** A link inside the book: a footnote opens in the pop-up, anything else goes there. */
  const follow = (a: HTMLAnchorElement, to: string) => {
    const fn = book ? footnoteOf(book, to, { etype: a.dataset.etype, text: a.textContent ?? "", sup: !!a.closest("sup") || !!a.querySelector("sup") }) : null;
    if (fn) { setDrawer(null); setNote({ html: fn.html, href: to, r: a.getBoundingClientRect() }); }
    else goTo(to);
  };

  // keys
  useEffect(() => {
    const el = dlg.current;
    if (!el) return;
    const key = (e: KeyboardEvent) => {
      const mod = (e.metaKey || e.ctrlKey) && !e.altKey;
      if (mod && e.key.toLowerCase() === "f") { e.preventDefault(); setToc(false); setSearchOpen(true); return; }
      if (mod && e.key.toLowerCase() === "g") { e.preventDefault(); stepHit(e.shiftKey ? -1 : 1); return; }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.target as HTMLElement).closest?.("input, textarea, select, .read-panel")) return;
      const fwd = rtl ? "ArrowLeft" : "ArrowRight", bwd = rtl ? "ArrowRight" : "ArrowLeft";
      if (e.key === fwd || e.key === "PageDown" || (e.key === " " && !e.shiftKey)) { e.preventDefault(); turn(1, e.repeat); } // a key held down flips through without the curl
      else if (e.key === bwd || e.key === "PageUp" || (e.key === " " && e.shiftKey)) { e.preventDefault(); turn(-1, e.repeat); }
    };
    el.addEventListener("keydown", key);
    return () => el.removeEventListener("keydown", key);
  }, [turn, rtl, stepHit]);

  // taps on the edges and the trackpad (a finger's swipe is the turner's)
  const wheel = useRef({ acc: 0, until: 0 });
  // the drawer showing when the press began: a double-click, a drag or a long press opens the drawer before its own
  // click arrives, and that click must not close it again
  const pressedOn = useRef<typeof drawer>(null);
  const onClick = (e: React.MouseEvent) => {
    const a = (e.target as HTMLElement).closest("a");
    if (a) {
      const to = a.getAttribute("data-href");
      if (to) { e.preventDefault(); follow(a, to); }
      return; // an outside link opens by itself
    }
    if (drawer) { if (pressedOn.current === drawer) setDrawer(null); return; } // a tap on the page closes the drawer first
    if (selecting() || e.detail > 1 || turner.swiped()) return;
    const r = view.current!.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const dir: 0 | 1 | -1 = x < 0.25 ? (rtl ? 1 : -1) : x > 0.75 ? (rtl ? -1 : 1) : 0;
    if (!dir) return;
    // a mouse's click may be the first of a double-click that selects a word: wait to see
    const mouse = (e.nativeEvent as PointerEvent).pointerType !== "touch" && (e.nativeEvent as PointerEvent).pointerType !== "pen";
    if (!mouse) { turn(dir); return; }
    window.setTimeout(() => { if (!selecting()) turn(dir); }, 260);
  };
  const onWheel = (e: React.WheelEvent) => {
    const w = wheel.current;
    const now = Date.now();
    if (now < w.until) return;
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? (rtl ? -e.deltaX : e.deltaX) : e.deltaY;
    w.acc += delta;
    if (Math.abs(w.acc) < 40) return;
    turn(w.acc > 0 ? 1 : -1);
    w.acc = 0;
    w.until = now + 450;
  };

  const flat = useMemo(() => (book ? flatToc(book.toc) : []), [book]);
  const pct = Math.round(progress * 100);
  // the page and its copies are laid out the same
  const textProps = { className: "epub-text prose", dir: rtl ? "rtl" : undefined, lang: book?.meta.language };
  const textStyle = { width: boxW, height: Math.max(0, size.h - 56), columnCount: cols, columnGap: GAP, "--page-h": `${Math.max(0, size.h - 56)}px` } as React.CSSProperties;
  return (
    <dialog ref={dlg} className="cook-dlg pdf-dlg epub-dlg" aria-label={`Reading ${d?.title ?? "a book"}`} onClose={onClose}>
      <header className="cook-bar pdf-bar epub-bar">
        <button type="button" className="icon-btn" onClick={close} aria-label="Close the book"><IconClose /></button>
        {back.length > 0 && <button type="button" className="btn ghost sm" onClick={goBack}><IconBack /> Back</button>}
        <h2 className="cook-title" dir="auto">{title}</h2>
        {book && <button type="button" className="icon-btn subtle" aria-label="Search in this book" title="Search in this book (⌘F)" aria-expanded={searchOpen} onClick={() => { setToc(false); setSearchOpen((o) => !o); }}><IconSearch /></button>}
        {book && flat.length > 0 && <button type="button" className="icon-btn subtle" aria-label="Contents" title="Contents" aria-expanded={toc} onClick={() => { setSearchOpen(false); setToc((t) => !t); }}><IconList /></button>}
        <ReadingButton inside={dlgEl} book />
      </header>
      <div ref={view} className="epub-view" onPointerDownCapture={() => { pressedOn.current = drawer; }} onClick={onClick} {...turner.touch} onWheel={onWheel}>
        {!epub && <p className="pdf-msg muted">This page has no EPUB.</p>}
        {epub && !book && !err && <p className="pdf-msg muted">Opening… (the first time on this device it's downloaded from the vault)</p>}
        {err && <p className="pdf-msg">Couldn't open it: {err}</p>}
        <div ref={box} {...textProps} style={{ ...textStyle, visibility: book ? undefined : "hidden" }} />
        <div ref={stage} className="curl-stage" aria-hidden="true">
          {copies.current.map((c, i) => <div key={i} ref={(el) => { c.page = el; }} className="curl-page"><div ref={(el) => { c.text = el; }} {...textProps} style={textStyle} /></div>)}
        </div>
      </div>
      {book && (
        <footer className="epub-foot muted small" aria-live="polite">
          {hitAt >= 0 && search.hits.length > 0 ? (
            <span className="epub-find">
              <button type="button" className="icon-btn subtle" aria-label="The previous match" title="The previous match (⇧⌘G)" onClick={() => stepHit(-1)}><IconBack width={18} height={18} /></button>
              <button type="button" className="link" onClick={() => setSearchOpen(true)} title="The matches">
                <span>{hitAt + 1} of {search.hits.length}{search.done ? "" : "…"} · <bdi>“{search.query}”</bdi></span>
              </button>
              <button type="button" className="icon-btn subtle" aria-label="The next match" title="The next match (⌘G)" onClick={() => stepHit(1)}><IconNext width={18} height={18} /></button>
              <button type="button" className="icon-btn subtle" aria-label="End the search" onClick={endSearch}><IconClose /></button>
            </span>
          ) : <span>{pages > 1 ? `Page ${pg + 1} of ${pages} in this chapter` : "\u00a0"}</span>}
          <span>{pct}%</span>
          <span className="epub-progress" aria-hidden="true" dir={rtl ? "rtl" : undefined}><span style={{ width: `${pct}%` }} /></span>
        </footer>
      )}
      {toc && book && (
        <nav className="epub-toc card" aria-label="Contents">
          <div className="row-between"><h2>Contents</h2><button type="button" className="icon-btn subtle" aria-label="Close the contents" onClick={() => setToc(false)}><IconClose /></button></div>
          <ol>
            {flat.map((t, i) => {
              const here = spineIndexOf(book, t.href) === ch && (!fragOf(t.href) || i === flat.findIndex((x) => pathOf(x.href) === pathOf(t.href)));
              return (
                <li key={i} style={{ paddingInlineStart: t.depth * 16 }}>
                  <button type="button" className={`link${here ? " on" : ""}`} aria-current={here || undefined} dir="auto" onClick={() => goTo(t.href, false)}>{t.label}</button>
                </li>
              );
            })}
          </ol>
        </nav>
      )}
      {searchOpen && book && (
        <EpubSearchPanel book={book} query={query} setQuery={setQuery} search={search} current={hitAt} onPick={goToHit} onClose={() => setSearchOpen(false)} />
      )}
      {note && (
        <div ref={noteBox} className="epub-note card" role="dialog" aria-label="Note" style={notePos ?? { visibility: "hidden", top: 0, left: 0 }}>
          <div className="epub-note-text prose" dir={rtl ? "rtl" : "auto"} lang={book?.meta.language} dangerouslySetInnerHTML={{ __html: note.html }}
            onClick={(e) => {
              const a = (e.target as HTMLElement).closest("a");
              const to = a?.getAttribute("data-href");
              if (to) { e.preventDefault(); setNote(null); goTo(to); }
            }} />
          <div className="epub-note-foot">
            <button type="button" className="btn ghost sm" onClick={() => { const to = note.href; setNote(null); goTo(to); }}>Go to the note</button>
            <button type="button" className="icon-btn subtle" aria-label="Close the note" onClick={() => setNote(null)}><IconClose /></button>
          </div>
        </div>
      )}
      {sel && !single && (
        <div className="hl-float text-actions pdf-hl-btn">
          <button type="button" className="btn" {...buttonProps((v) => setExplain({ path, title: `${d?.title ?? "Book"}, ${book ? chapterTitle(book, v.ch) : ""}`, quote: v.text, around: v.around, highlight: false }))}>
            <IconSpark /> Claude
          </button>
          <button type="button" className="btn primary" {...buttonProps(keep)}>
            <IconQuote /> Highlight
          </button>
        </div>
      )}
      {drawer && book && (
        <WordDrawer key={drawer.word} w={drawer} lang={book.meta.language} book={d?.title} claude
          onHighlight={() => keep({ text: drawer.word, ch: drawer.ch })} onClose={() => { setDrawer(null); document.getSelection()?.removeAllRanges(); }} />
      )}
      {explain && <ExplainSheet key={explain.quote} target={explain} onClose={() => setExplain(null)} />}
    </dialog>
  );
}
