/* Ink for the drawing sheet: the pressure curve, the One-Euro filter, brushes and outlines. */
import { describe, expect, it } from "vitest";
import { brushOptions, PointFilter, pressureCurve, renderInk, type InkPoint } from "../src/lib/ink.ts";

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
