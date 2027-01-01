/* A PDF page by page (PLAN.md §69; the PDF reader's Pages view): one page, or two side by side on a wide screen, each as
   big as fits (× zoom), turned by a swipe, a tap on an edge, the keys, the wheel, or the slider under it. The pages before
   and after are drawn ahead out of sight, so a turn shows them at once. The curl (src/lib/pageTurn.ts) plays on copies of
   the drawn pages, made as the turn starts and let go after it. Zoomed in, a finger moves about the page; taps on the
   edges and the keys still turn it. A document that reads right to left (its own setting, or its text) turns that way. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { layoutSpread, readsRtl, spreadOf, twoUp, type Rect } from "../lib/pdfSpread";
import { usePageTurn, type Dir } from "../lib/pageTurn";
import type { CurlSetup } from "../lib/curl";
import { PdfPage } from "./PdfPage";

const real = (s: (number | null)[]) => s.filter((n): n is number => n != null);
type Size = [number, number];

/** Whether the document turns right to left. */
async function isRtl(doc: PDFDocumentProxy): Promise<boolean> {
  const set = (await doc.getViewerPreferences().catch(() => null))?.get("Direction");
  if (set === "R2L") return true;
  let text = "";
  for (let n = 1; n <= Math.min(5, doc.numPages); n++) {
    const c = await (await doc.getPage(n)).getTextContent();
    text += c.items.map((i) => ("str" in i ? i.str : "")).join(" ");
    const r = text.length > 300 ? readsRtl(text) : null;
    if (r != null) return r;
  }
  return readsRtl(text) ?? false;
}

export function PdfPages({ doc, cur, onPage, zoom, first, marks, dlg, scroller, busyTap }: {
  doc: PDFDocumentProxy; cur: number; onPage: (n: number) => void; zoom: number;
  /** page 1's size, for the pages not read yet */
  first: Size;
  marks: Map<number, string[]>;
  dlg: React.RefObject<HTMLDialogElement | null>;
  scroller: React.RefObject<HTMLDivElement | null>;
  /** a press on the page that only closes what's open over it (the word drawer): true when it did */
  busyTap: () => boolean;
}) {
  const total = doc.numPages;
  const wrap = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ w: 0, h: 0 });
  const [sizes, setSizes] = useState<Map<number, Size>>(new Map());
  const [rtl, setRtl] = useState(false);
  useEffect(() => { let alive = true; isRtl(doc).then((r) => { if (alive) setRtl(r); }, () => {}); return () => { alive = false; }; }, [doc]);
  useLayoutEffect(() => {
    const el = wrap.current!;
    const ro = new ResizeObserver(() => setView({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const two = twoUp(view, first, total);
  const spread = spreadOf(cur, total, two);
  const shown = real(spread);
  const sizeOf = (n: number) => sizes.get(n) ?? first;
  const layoutOf = (s: (number | null)[]) => layoutSpread(s, sizeOf, view, zoom, rtl);
  const L = layoutOf(spread);
  const wide = L.w > view.w + 1, tall = L.h > view.h + 1; // zoomed past the view: it scrolls

  const next = shown[shown.length - 1] < total ? spreadOf(shown[shown.length - 1] + 1, total, two) : null;
  const prev = shown[0] > 1 ? spreadOf(shown[0] - 1, total, two) : null;
  const go = (n: number) => { onPage(real(spreadOf(Math.min(total, Math.max(1, n)), total, two))[0]); scroller.current?.scrollTo({ top: 0 }); };

  // the pages around are drawn once this one has settled (after a turn, not during it), and not when zoomed far in
  const [rest, setRest] = useState(0);
  useEffect(() => { const t = setTimeout(() => { if (!turner.busy()) setRest(cur); }, 350); return () => clearTimeout(t); }, [cur]); // eslint-disable-line react-hooks/exhaustive-deps
  const kept = useMemo(() => {
    const out = new Set<number>();
    if (rest && zoom <= 1.25) {
      const here = real(spreadOf(rest, total, two));
      for (const n of [here[0] - 1, here[0], here[here.length - 1] + 1]) if (n >= 1 && n <= total) for (const p of real(spreadOf(n, total, two))) out.add(p);
    }
    return out;
  }, [rest, zoom, total, two]);
  const drawn = [...new Set([...shown, ...kept])].sort((a, b) => a - b);

  // the size of each page that may show next
  const want = [...new Set([...drawn, ...real(next ?? []), ...real(prev ?? [])])].join();
  useEffect(() => {
    let alive = true;
    void Promise.all(want.split(",").map(Number).map(async (n) => {
      const v = (await doc.getPage(n)).getViewport({ scale: 1 });
      return [n, [v.width, v.height]] as [number, Size];
    })).then((all) => {
      if (alive) setSizes((m) => (all.every(([n, s]) => m.get(n)?.[0] === s[0] && m.get(n)?.[1] === s[1]) ? m : new Map([...m, ...all])));
    }, () => {});
    return () => { alive = false; };
  }, [doc, want]);

  // zoomed in: the middle of the page to begin with
  useLayoutEffect(() => { const el = scroller.current; if (el && wide) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2; }, [zoom, wide, scroller]);

  // ── turning ──
  /** A copy of a spread as it shows (or will), moved by how far it's scrolled. */
  const copy = (l: typeof L, off: { x: number; y: number }, faint = false) => {
    const layer = document.createElement("div");
    layer.className = "curl-page";
    for (const [n, r] of l.rects) {
      const src = scroller.current?.querySelector<HTMLElement>(`[data-page="${n}"] .pdf-page`);
      const page = document.createElement("div");
      page.className = "pdf-page";
      Object.assign(page.style, { position: "absolute", left: `${r.x - off.x}px`, top: `${r.y - off.y}px`, width: `${r.w}px`, height: `${r.h}px` });
      const from = src?.querySelector("canvas");
      if (from?.width) {
        const c = document.createElement("canvas");
        const k = faint ? 0.5 : 1; // hardly seen through the paper: half the pixels do
        c.width = Math.max(1, Math.round(from.width * k));
        c.height = Math.max(1, Math.round(from.height * k));
        c.className = "pdf-canvas";
        c.style.width = `${r.w}px`;
        c.style.height = `${r.h}px`;
        c.getContext("2d")?.drawImage(from, 0, 0, c.width, c.height);
        page.append(c);
        const text = src!.querySelector(".textLayer");
        if (!faint && text?.querySelector("mark")) { // the highlights are in the text laid over the page
          page.style.setProperty("--total-scale-factor", src!.style.getPropertyValue("--total-scale-factor"));
          page.append(text.cloneNode(true));
        }
      }
      layer.append(page);
    }
    stage.current!.append(layer);
    return layer;
  };
  const prepare = (dir: Dir): CurlSetup | null => {
    const to = dir > 0 ? next : prev, el = scroller.current;
    if (!to || !el || !view.w || !stage.current) return null;
    const T = layoutOf(to);
    const now = { x: el.scrollLeft, y: el.scrollTop }, then = { x: Math.min(now.x, Math.max(0, T.w - view.w)), y: 0 };
    const at = (r: Rect, off: { x: number; y: number }): Rect => ({ ...r, x: r.x - off.x, y: r.y - off.y });
    if (!two) {
      const folded = dir < 0;
      const a = { l: L, off: now }, b = { l: T, off: then };
      const [low, top] = folded ? [a, b] : [b, a]; // the page under, and the one that turns
      const r = at([...top.l.rects.values()][0], top.off);
      return {
        under: copy(low.l, low.off), flat: copy(top.l, top.off), back: copy(top.l, top.off, true), one: true, folded,
        leaf: { spine: rtl ? r.x + r.w : r.x, w: r.w, top: r.y, h: r.h, dir: rtl ? -1 : 1 },
      };
    }
    // the leaf has the page that goes on one side and the page that comes on the other
    const goes = L.rects.get((dir > 0 ? spread[1] : spread[0]) ?? 0), comes = T.rects.get((dir > 0 ? to[0] : to[1]) ?? 0);
    const sides = [goes && at(goes, now), comes && at(comes, then)].filter((r): r is Rect => !!r);
    if (!sides.length) return null;
    const top = Math.min(...sides.map((r) => r.y));
    return {
      under: copy(T, then), flat: copy(L, now), back: copy(T, then), one: false,
      leaf: { spine: L.spine - now.x, w: Math.max(...sides.map((r) => r.w)), top, h: Math.max(...sides.map((r) => r.y + r.h)) - top, dir: (dir > 0) !== rtl ? 1 : -1 },
    };
  };
  const selecting = () => { const s = document.getSelection(); return !!s && !s.isCollapsed; };
  const turner = usePageTurn({
    stage, rtl,
    has: (dir) => !!(dir > 0 ? next : prev),
    prepare,
    commit: (dir) => { const to = dir > 0 ? next : prev; if (to) go(real(to)[0]); },
    free: () => !selecting() && !wide,
    done: () => {
      for (const c of stage.current?.querySelectorAll("canvas") ?? []) c.width = c.height = 0; // iOS keeps a canvas's memory until told
      stage.current?.replaceChildren();
      setRest(curRef.current);
    },
  });
  const curRef = useRef(cur);
  curRef.current = cur;
  useEffect(() => turner.stop, [turner, view, zoom, two]); // a new layout ends a turn half way

  /** Down (or up) a screen on a page zoomed past the view; false at its end. */
  const scrollOn = (dir: Dir) => {
    const el = scroller.current;
    if (!el || !tall || (dir > 0 ? el.scrollTop + el.clientHeight >= el.scrollHeight - 2 : el.scrollTop <= 2)) return false;
    el.scrollBy({ top: dir * el.clientHeight * 0.9, behavior: "smooth" });
    return true;
  };
  const keys = useRef((_: KeyboardEvent) => {});
  keys.current = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest?.("input, textarea, select, .menu-list, .word-drawer, dialog dialog")) return;
    const fwd = rtl ? "ArrowLeft" : "ArrowRight", bwd = rtl ? "ArrowRight" : "ArrowLeft";
    const paging: Dir | 0 = e.key === "PageDown" || (e.key === " " && !e.shiftKey) ? 1 : e.key === "PageUp" || (e.key === " " && e.shiftKey) ? -1 : 0;
    const dir: Dir | 0 = e.key === fwd ? 1 : e.key === bwd ? -1 : paging;
    if (dir) { e.preventDefault(); if (!paging || !scrollOn(dir)) turner.turn(dir, e.repeat); }
    else if (e.key === "Home") { e.preventDefault(); go(1); }
    else if (e.key === "End") { e.preventDefault(); go(total); }
  };
  useEffect(() => {
    const el = dlg.current;
    const on = (e: KeyboardEvent) => keys.current(e);
    el?.addEventListener("keydown", on);
    return () => el?.removeEventListener("keydown", on);
  }, [dlg]);

  const onClick = (e: React.MouseEvent) => {
    if (busyTap() || selecting() || e.detail > 1 || turner.swiped()) return;
    const r = wrap.current!.getBoundingClientRect(), x = (e.clientX - r.left) / r.width;
    const dir: Dir | 0 = x < 0.25 ? (rtl ? 1 : -1) : x > 0.75 ? (rtl ? -1 : 1) : 0;
    if (!dir) return;
    const by = (e.nativeEvent as PointerEvent).pointerType;
    if (by === "touch" || by === "pen") turner.turn(dir);
    else window.setTimeout(() => { if (!selecting()) turner.turn(dir); }, 260); // maybe the first of a double-click on a word
  };
  const wheel = useRef({ acc: 0, until: 0 });
  const onWheel = (e: React.WheelEvent) => {
    const side = Math.abs(e.deltaX) > Math.abs(e.deltaY), w = wheel.current, now = Date.now();
    if (e.ctrlKey || (side ? wide : tall) || now < w.until) return; // it scrolls about the page
    w.acc += side ? (rtl ? -e.deltaX : e.deltaX) : e.deltaY;
    if (Math.abs(w.acc) < 40) return;
    turner.turn(w.acc > 0 ? 1 : -1);
    w.acc = 0;
    w.until = now + 450;
  };

  // the slider: the page shows when it's let go
  const [slide, setSlide] = useState<number | null>(null);
  const slid = () => { if (slide != null) { setSlide(null); if (!shown.includes(slide)) { turner.stop(); go(slide); } } };
  const at = slide == null ? shown : real(spreadOf(slide, total, two));
  return (
    <>
      <div className="pdf-view" ref={wrap}>
        <div className={`pdf-scroll paged${wide ? " pans" : ""}`} ref={scroller} onClick={onClick} {...turner.touch} onWheel={onWheel}>
          {view.w > 0 && (
            <div className="pdf-spread" style={{ width: L.w, height: L.h }}>
              {drawn.map((n) => {
                const on = shown.includes(n);
                const r = (on ? L : layoutOf(spreadOf(n, total, two))).rects.get(n)!;
                return <PdfPage key={n} doc={doc} n={n} width={r.w} ratio={r.h / r.w} root={scroller} marks={marks.get(n)} at={{ x: r.x, y: r.y, hidden: !on }} />;
              })}
            </div>
          )}
        </div>
        <div ref={stage} className="curl-stage" aria-hidden="true" />
      </div>
      <footer className="pdf-foot muted small">
        {total > 1 && (
          <input type="range" min={1} max={total} value={slide ?? shown[0]} dir={rtl ? "rtl" : "ltr"} aria-label="Page" aria-valuetext={`Page ${slide ?? shown[0]} of ${total}`}
            onChange={(e) => setSlide(Number(e.target.value))} onPointerUp={(e) => { slid(); e.currentTarget.blur(); }} onKeyUp={slid} onBlur={slid} />
        )}
        <span aria-live="polite">{at.join("–")} of {total}</span>
      </footer>
    </>
  );
}
