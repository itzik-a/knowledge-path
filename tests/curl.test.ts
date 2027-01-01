/* A page turned like paper: where it folds and what shows of it; and a PDF's pages side by side. */
import { describe, expect, it } from "vitest";
import { apply, clampFold, foldTo, shapeOf, type Leaf, type Pt } from "../src/lib/curl.ts";
import { layoutSpread, readsRtl, spreadOf, twoUp } from "../src/lib/pdfSpread.ts";

const phone: Leaf = { spine: 0, w: 400, top: 0, h: 700, dir: 1 };
const stage = { w: 400, h: 700 };
const area = (p: Pt[]) => Math.abs(p.reduce((s, [x, y], i) => { const [a, b] = p[(i + 1) % p.length]; return s + x * b - a * y; }, 0)) / 2;
const near = (p: Pt, q: Pt) => { expect(p[0]).toBeCloseTo(q[0], 3); expect(p[1]).toBeCloseTo(q[1], 3); };

describe("the fold", () => {
  it("is halfway to the finger, straight when the finger moves straight across", () => {
    expect(foldTo(phone, 350, 200, 350)).toEqual({ x: 300, tilt: -0 });
    expect(foldTo(phone, 350, 400, 350)).toEqual({ x: 400, tilt: 0 });
    expect(foldTo(phone, 350, -400, 350).x).toBe(0);
  });
  it("leans as the finger goes up or down, bringing the touched edge to the finger", () => {
    const f = foldTo(phone, 600, 250, 560);
    expect(f.tilt).toBeLessThan(0); // pulled up: more of the bottom is folded
    near(apply(shapeOf(phone, f, stage).over, [400, 600]), [250, 560]);
  });
  it("starts from nothing, whichever way the finger goes", () => {
    for (const y of [200, 340, 360, 500]) {
      const s = shapeOf(phone, foldTo(phone, 350, 396, y), stage);
      expect(area(s.lifted)).toBeLessThan(0.02 * 400 * 700);
    }
  });
  it("never crosses the spine, and lies straight when all turned", () => {
    for (let x = 0; x <= 400; x += 10) for (const tilt of [-3, -0.2, 0.2, 3]) {
      const f = clampFold({ x, tilt }, phone);
      expect(f.x - Math.abs(f.tilt) * 350).toBeGreaterThanOrEqual(-1e-9);
    }
    expect(Math.abs(clampFold({ x: 0, tilt: 1 }, phone).tilt)).toBe(0);
  });
});

describe("what shows of the page", () => {
  it("all of it flat, none of it turned over", () => {
    const flat = shapeOf(phone, { x: 400, tilt: 0 }, stage);
    expect(area(flat.flat)).toBe(400 * 700);
    expect(area(flat.lifted)).toBe(0);
    const over = shapeOf(phone, { x: 0, tilt: 0 }, stage);
    expect(area(over.flat)).toBe(0);
    expect(area(over.lifted)).toBe(400 * 700);
  });
  it("the flat part and the folded part are the whole page", () => {
    const s = shapeOf(phone, { x: 260, tilt: -0.1 }, stage);
    expect(Math.abs(area(s.flat) + area(s.lifted) - 400 * 700)).toBeLessThan(0.7 * 720);
  });
  it("the folded part is mirrored over the fold, toward the spine", () => {
    const s = shapeOf(phone, { x: 300, tilt: 0 }, stage);
    near(apply(s.over, [400, 100]), [200, 100]);
    near(apply(s.over, [300, 100]), [300, 100]);
  });
  it("with two pages, the next page comes to lie in its own place", () => {
    const right: Leaf = { spine: 500, w: 500, top: 0, h: 700, dir: 1 }, two = { w: 1000, h: 700 };
    const done = shapeOf(right, { x: 0, tilt: 0 }, two);
    near(apply(done.backOver, [120, 80]), [120, 80]);
    expect(Math.min(...done.backLifted.map((p) => p[0]))).toBe(0);
    // half way its outer edge is over the turning page, and reads the right way round
    const half = shapeOf(right, { x: 400, tilt: 0 }, two);
    near(apply(half.backOver, [0, 80]), [800, 80]);
    near(apply(half.backOver, [100, 80]), [900, 80]);
  });
  it("turns the other way from the left", () => {
    const left: Leaf = { spine: 500, w: 500, top: 20, h: 700, dir: -1 };
    const s = shapeOf(left, { x: 400, tilt: 0 }, { w: 1000, h: 740 });
    near(apply(s.over, [0, 50]), [200, 50]);
    expect(Math.max(...s.lifted.map((p) => p[0]))).toBe(100);
    near(apply(shapeOf(left, { x: 0, tilt: 0 }, { w: 1000, h: 740 }).backOver, [700, 50]), [700, 50]);
  });
});

describe("a PDF's pages side by side", () => {
  it("as in a printed book: the first alone, then 2–3, 4–5", () => {
    expect([1, 2, 3, 4, 5, 6].map((n) => spreadOf(n, 6, true))).toEqual([[null, 1], [2, 3], [2, 3], [4, 5], [4, 5], [6, null]]);
    expect(spreadOf(3, 6, false)).toEqual([3]);
  });
  it("two on a wide screen, when that doesn't make them much smaller", () => {
    expect(twoUp({ w: 1440, h: 800 }, [595, 842], 10)).toBe(true);
    expect(twoUp({ w: 1180, h: 690 }, [595, 842], 10)).toBe(true);
    expect(twoUp({ w: 820, h: 1050 }, [595, 842], 10)).toBe(false);
    expect(twoUp({ w: 1440, h: 800 }, [960, 540], 10)).toBe(false); // slides
    expect(twoUp({ w: 1440, h: 800 }, [595, 842], 1)).toBe(false);
  });
  it("meet at the spine, in reading order", () => {
    const at = (rtl: boolean) => layoutSpread([2, 3], () => [600, 800], { w: 1400, h: 832 }, 1, rtl);
    const l = at(false), r = at(true);
    expect([l.spine, l.rects.get(2), l.rects.get(3)]).toEqual([700, { x: 100, y: 16, w: 600, h: 800 }, { x: 700, y: 16, w: 600, h: 800 }]);
    expect([r.rects.get(2)!.x, r.rects.get(3)!.x]).toEqual([700, 100]);
  });
  it("one page fits the view, and zoomed it's bigger than it", () => {
    const at = (zoom: number) => layoutSpread([1], () => [600, 800], { w: 390, h: 700 }, zoom, false);
    expect(at(1)).toMatchObject({ w: 390, h: 700 });
    expect(at(1).rects.get(1)).toEqual({ x: 8, y: 101, w: 374, h: 499 });
    expect(at(2)).toMatchObject({ w: 748 + 16, h: 997 + 16 });
  });
  it("tells a Hebrew document from an English one", () => {
    expect(readsRtl("השביל יוצא מהכפר בין שתי חומות אבן ומטפס אל הרכס, עם PDF אחד")).toBe(true);
    expect(readsRtl("The path leaves the village between two stone walls, שלום")).toBe(false);
    expect(readsRtl("12")).toBe(null);
  });
});
