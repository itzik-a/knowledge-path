/* Ink for the drawing sheet: the pressure curve, the One-Euro filter, brushes and outlines. */
import { describe, expect, it } from "vitest";
import { brushOptions, PointFilter, pressureCurve, renderInk, thinningFor, type InkPoint } from "../src/lib/ink.ts";

describe("pressure", () => {
  it("lifts light pressure, never reaches zero, keeps full", () => {
    expect(pressureCurve(0.2)).toBeGreaterThan(0.3);
    expect(pressureCurve(0)).toBeGreaterThan(0);
    expect(pressureCurve(1)).toBe(1);
    expect(pressureCurve(2)).toBe(1);
  });
});

describe("the One-Euro filter", () => {
  const run = (f: PointFilter, pts: [number, number, number][]) => pts.map(([x, y, t]) => f.next(x, y, t));
  it("starts where the pen is", () => expect(new PointFilter().next(5, 7, 100)).toEqual([5, 7]));
  it("takes out jitter when slow", () => {
    // a pen held still, wobbling ±1 unit at 240 readings a second
    const pts = Array.from({ length: 120 }, (_, i) => [100 + (i % 2 ? 1 : -1), 100, i * 4.2] as [number, number, number]);
    const out = run(new PointFilter(), pts).slice(40);
    const spread = Math.max(...out.map((p) => p[0])) - Math.min(...out.map((p) => p[0]));
    expect(spread).toBeLessThan(0.6); // the raw spread is 2
  });
  it("hardly lags a fast stroke", () => {
    // 1000 units a second for 200 ms
    const pts = Array.from({ length: 48 }, (_, i) => [i * 4.2, 0, i * 4.2] as [number, number, number]);
    const out = run(new PointFilter(), pts);
    const lag = pts[47][0] - out[47][0];
    expect(lag).toBeLessThan(15); // about 15 ms worth at most
    expect(lag).toBeGreaterThan(0);
  });
  it("copes with readings stamped alike", () => {
    const f = new PointFilter();
    f.next(0, 0, 10);
    const p = f.next(4, 0, 10);
    expect(Number.isFinite(p[0])).toBe(true);
    expect(p[0]).toBeGreaterThan(0);
  });
});

describe("brushes", () => {
  it("ballpoint keeps its width, fountain follows the pressure", () => {
    expect(brushOptions("ballpoint", 4, false).thinning).toBeLessThan(0.2);
    expect(brushOptions("fountain", 6, false).thinning).toBeGreaterThan(0.4);
    expect(brushOptions("highlighter", 30, false).thinning).toBe(0);
    expect(brushOptions("ballpoint", 4, true).simulatePressure).toBe(true);
    expect(brushOptions("fountain", 6, false).streamline).toBeLessThan(brushOptions("fountain", 6, true).streamline!);
  });
  it("draws a closed outline from points", () => {
    const pts: InkPoint[] = Array.from({ length: 20 }, (_, i) => [i * 5, 10, 0.5]);
    const d = renderInk(pts, "ballpoint", 4, false);
    expect(d).toMatch(/^M[\d.,-]+ Q.* Z$/);
    expect(renderInk([], "ballpoint", 4, false)).toBe("");
  });
});

describe("filling in sparse readings", async () => {
  const { densify } = await import("../src/lib/ink.ts");
  it("adds points along a curve through the readings, keeping the readings", () => {
    const pts = [[0, 0, 0.2], [10, 0, 0.6], [20, 10, 0.6]];
    const out = densify(pts, 2);
    expect(out[0]).toEqual(pts[0]);
    expect(out).toContainEqual(pts[1]);
    expect(out[out.length - 1]).toEqual(pts[2]);
    for (let i = 1; i < out.length; i++) expect(Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1])).toBeLessThanOrEqual(2.6);
    expect(out[2][2]).toBeGreaterThan(0.2); // pressure goes straight from 0.2 to 0.6
    expect(densify([[1, 1, 0.5]])).toEqual([[1, 1, 0.5]]);
  });
});

describe("the partial eraser", async () => {
  const { cutPoints } = await import("../src/lib/ink.ts");
  const line = Array.from({ length: 11 }, (_, i) => [i * 10, 0, 0.5]); // 0 … 100 along y = 0
  it("cuts a stroke in two where the eraser crossed it", () => {
    const pieces = cutPoints(line, [[50, 2]], 5)!;
    expect(pieces).toHaveLength(2);
    expect(pieces[0][0]).toEqual([0, 0, 0.5]);
    expect(Math.max(...pieces[0].map((p) => p[0]))).toBeLessThan(46);
    expect(Math.min(...pieces[1].map((p) => p[0]))).toBeGreaterThan(54);
    expect(pieces[1][pieces[1].length - 1]).toEqual([100, 0, 0.5]);
  });
  it("leaves a stroke it didn't touch, and removes one it covered", () => {
    expect(cutPoints(line, [[50, 30]], 5)).toBeNull();
    expect(cutPoints([[0, 0, 0.5], [1, 0, 0.5]], [[0.5, 0]], 5)).toEqual([]);
  });
  it("trims an end", () => {
    const pieces = cutPoints(line, [[100, 0]], 12)!;
    expect(pieces).toHaveLength(1);
    expect(Math.max(...pieces[0].map((p) => p[0]))).toBeLessThan(89);
  });
});

describe("shapes", async () => {
  const { recognizeShape, shapePoints, snapShape } = await import("../src/lib/ink.ts");
  let seed = 3; const wob = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 3;
  it("a wobbly straight stroke is a line", () => {
    const pts = Array.from({ length: 50 }, (_, i) => [100 + i * 6 + wob(), 200 + i * 2 + wob(), 0.5]);
    const s = recognizeShape(pts)!;
    expect(s.kind).toBe("line");
  });
  it("a loop is a circle, a flat loop an ellipse", () => {
    const loop = (rx: number, ry: number) => Array.from({ length: 80 }, (_, i) => [300 + rx * Math.cos(i / 12.7) + wob(), 300 + ry * Math.sin(i / 12.7) + wob(), 0.5]);
    const c = recognizeShape(loop(80, 76))!;
    expect(c.kind).toBe("ellipse");
    if (c.kind === "ellipse") { expect(c.rx).toBe(c.ry); expect(Math.abs(c.rx - 78)).toBeLessThan(5); }
    const e = recognizeShape(loop(120, 50))!;
    expect(e.kind).toBe("ellipse");
    if (e.kind === "ellipse") expect(e.rx).toBeGreaterThan(e.ry * 2);
  });
  it("a box is a rectangle", () => {
    const c = [[100, 100], [300, 100], [300, 200], [100, 200], [102, 103]];
    const pts: number[][] = [];
    for (let i = 1; i < c.length; i++) for (let k = 0; k < 20; k++) pts.push([c[i - 1][0] + ((c[i][0] - c[i - 1][0]) * k) / 20 + wob() * 0.5, c[i - 1][1] + ((c[i][1] - c[i - 1][1]) * k) / 20 + wob() * 0.5, 0.5]);
    expect(recognizeShape(pts)?.kind).toBe("rect");
  });
  it("handwriting isn't a shape", () => {
    const scrawl = Array.from({ length: 120 }, (_, i) => [100 + i * 2 + 9 * Math.cos(i / 3), 100 + 12 * Math.sin(i / 3), 0.5]);
    expect(recognizeShape(scrawl)).toBeNull();
    expect(recognizeShape([[0, 0], [3, 3], [5, 1], [6, 6]])).toBeNull();
  });
  it("draws shapes as points, and snaps them to the grid", () => {
    const line = shapePoints({ kind: "line", a: [0, 0], b: [10, 0] });
    expect(line[0]).toEqual([0, 0, 0.5]);
    expect(line[line.length - 1]).toEqual([10, 0, 0.5]);
    const circle = shapePoints({ kind: "ellipse", cx: 0, cy: 0, rx: 20, ry: 20 });
    expect(Math.hypot(circle[0][0] - circle[circle.length - 1][0], circle[0][1] - circle[circle.length - 1][1])).toBeLessThan(1e-9);
    expect(snapShape({ kind: "line", a: [13, 26], b: [61, 49] }, 25)).toEqual({ kind: "line", a: [25, 25], b: [50, 50] });
    expect(snapShape({ kind: "ellipse", cx: 260, cy: 238, rx: 87, ry: 87 }, 25)).toEqual({ kind: "ellipse", cx: 250, cy: 250, rx: 75, ry: 75 }); // a circle stays round
    expect(snapShape({ kind: "ellipse", cx: 260, cy: 240, rx: 120, ry: 40 }, 25)).toEqual({ kind: "ellipse", cx: 262.5, cy: 237.5, rx: 112.5, ry: 37.5 });
    expect(snapShape({ kind: "rect", x0: 3, y0: 3, x1: 8, y1: 9 }, 25)).toEqual({ kind: "rect", x0: 3, y0: 3, x1: 8, y1: 9 }); // would collapse
  });
});

describe("the ruler", async () => {
  const { fromRuler, rulerEdge, snapAngle, toRuler, RULER_W } = await import("../src/lib/ink.ts");
  const r = { x: 500, y: 400, angle: 30 };
  it("maps page points to its frame and back", () => {
    const [u, v] = toRuler(r, 600, 450);
    const [x, y] = fromRuler(r, u, v);
    expect(x).toBeCloseTo(600); expect(y).toBeCloseTo(450);
    const [ex, ey] = fromRuler(r, 100, 0);
    expect(ex).toBeCloseTo(500 + 100 * Math.cos(Math.PI / 6)); expect(ey).toBeCloseTo(400 + 100 * Math.sin(Math.PI / 6));
  });
  it("a start along an edge follows it, half a stroke outside; elsewhere nothing", () => {
    const [x, y] = fromRuler(r, 0, RULER_W / 2 + 10);
    expect(rulerEdge(r, x, y, 3)).toBe(RULER_W / 2 + 4);
    const [x2, y2] = fromRuler(r, 0, -RULER_W / 2 - 5);
    expect(rulerEdge(r, x2, y2, 3)).toBe(-RULER_W / 2 - 4);
    const [x3, y3] = fromRuler(r, 0, 200);
    expect(rulerEdge(r, x3, y3, 3)).toBeNull();
  });
  it("snaps to 15° when close", () => {
    expect(snapAngle(44)).toBe(45);
    expect(snapAngle(40)).toBe(40);
    expect(snapAngle(361)).toBe(0);
    expect(snapAngle(-179)).toBe(180);
  });
});

describe("the pressure setting", () => {
  it("off: even lines from both pens; strong: more than normal", () => {
    expect(thinningFor("fountain", false, "off")).toBe(0);
    expect(thinningFor("ballpoint", false, "off")).toBe(0);
    expect(thinningFor("ballpoint", false, "strong")).toBeGreaterThan(thinningFor("ballpoint", false, "normal"));
    expect(thinningFor("fountain", false, "strong")).toBeGreaterThan(thinningFor("fountain", false, "normal"));
    expect(thinningFor("highlighter", false, "strong")).toBe(0);
    expect(brushOptions("fountain", 6, true, true, undefined, 0).simulatePressure).toBe(false);
  });
  it("strong follows a light touch more closely", () => {
    expect(pressureCurve(0.2, "strong")).toBeCloseTo(0.2);
    expect(pressureCurve(0.2, "normal")).toBeGreaterThan(0.3);
  });
  it("a thinner line where the Pencil pressed lighter", () => {
    const pts = (p: number) => Array.from({ length: 30 }, (_, i) => [i * 4, 0, i < 15 ? p : 1]);
    const width = (d: string, x: number) => { const ys = [...d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((m) => [+m[1], +m[2]]).filter(([px]) => Math.abs(px - x) < 3).map(([, y]) => y); return Math.max(...ys) - Math.min(...ys); };
    const d = renderInk(pts(0.1), "fountain", 10, false, true, undefined, thinningFor("fountain", false, "strong"));
    expect(width(d, 20)).toBeLessThan(width(d, 100) * 0.6);
  });
});

describe("tilt", async () => {
  const { tiltOf, shadeSize, SHADE_AT } = await import("../src/lib/ink.ts");
  it("reads the lean from the altitude, or from tiltX / tiltY", () => {
    expect(tiltOf({ altitudeAngle: Math.PI / 2 })).toBe(0);
    expect(tiltOf({ altitudeAngle: Math.PI / 4 })).toBeCloseTo(0.5);
    expect(tiltOf({ tiltX: 0, tiltY: 0 })).toBe(0);
    expect(tiltOf({ tiltX: 45, tiltY: 0 })).toBeCloseTo(0.5);
    expect(tiltOf({ tiltX: 80, tiltY: 0 })).toBeGreaterThan(0.85);
    expect(tiltOf({})).toBe(0);
  });
  it("shades wider the flatter it lies", () => {
    expect(shadeSize(2, SHADE_AT)).toBe(5);
    expect(shadeSize(2, 1)).toBe(15);
  });
});
