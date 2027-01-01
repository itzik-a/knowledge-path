/* A PDF shown page by page (PLAN.md §69; components/PdfPages.tsx): which pages are side by side, and where each goes.
   Free of the DOM: tests/curl.test.ts. */
export interface Rect { x: number; y: number; w: number; h: number }
type Size = [number, number];
type View = { w: number; h: number };

/** From this wide (px), two pages side by side when they're nearly as big that way. */
const TWO_FROM = 900;
const padOf = (v: View) => (v.w < 600 ? 8 : 16);
const fit = ([w, h]: Size, maxW: number, maxH: number) => Math.min(maxW / w, maxH / h);

export function twoUp(view: View, page: Size, total: number): boolean {
  const p = padOf(view);
  return total > 1 && view.w >= TWO_FROM && fit(page, view.w / 2 - p, view.h - 2 * p) >= 0.8 * fit(page, view.w - 2 * p, view.h - 2 * p);
}

/** The pages shown with page `n`, in reading order; two side by side are 2–3, 4–5, … as in a printed book, the first
    page alone on the far side (null: nothing there). */
export function spreadOf(n: number, total: number, two: boolean): (number | null)[] {
  if (!two) return [n];
  const a = n - (n % 2);
  return [a >= 1 ? a : null, a + 1 <= total ? a + 1 : null];
}

/** Where a spread's pages go, in a space at least as big as the view: each as big as fits × zoom. */
export function layoutSpread(pages: (number | null)[], sizeOf: (n: number) => Size, view: View, zoom: number, rtl: boolean): View & { spine: number; rects: Map<number, Rect> } {
  const p = padOf(view), two = pages.length === 2;
  const sized = pages.map((n) => {
    if (n == null) return null;
    const s = sizeOf(n), k = fit(s, (two ? view.w / 2 - p : view.w - 2 * p), view.h - 2 * p) * zoom;
    return { n, w: Math.round(s[0] * k), h: Math.round(s[1] * k) };
  });
  const maxW = Math.max(0, ...sized.map((s) => s?.w ?? 0)), maxH = Math.max(0, ...sized.map((s) => s?.h ?? 0));
  const w = Math.max(view.w, (two ? 2 : 1) * maxW + 2 * p), h = Math.max(view.h, maxH + 2 * p);
  const mid = Math.round(w / 2);
  const rects = new Map<number, Rect>();
  sized.forEach((s, i) => {
    if (!s) return;
    const x = !two ? Math.round((w - s.w) / 2) : (i === 0) !== rtl ? mid - s.w : mid;
    rects.set(s.n, { x, y: Math.round((h - s.h) / 2), w: s.w, h: s.h });
  });
  return { w, h, spine: mid, rects };
}

/** Whether a page's text reads right to left: more of its letters are Hebrew or Arabic than not (null: too few to say). */
export function readsRtl(text: string): boolean | null {
  const rtl = text.match(/[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC]/g)?.length ?? 0;
  const ltr = text.match(/[A-Za-z\u00C0-\u024F\u0370-\u052F]/g)?.length ?? 0;
  return rtl + ltr < 40 ? null : rtl > ltr;
}
