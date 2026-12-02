/* Ink for the drawing sheet (PLAN.md §18): brushes and their perfect-freehand options, the Pencil's pressure
   curve, the One-Euro filter that steadies the pen without lagging it, and a stroke's outline from its points.
   DOM-free, so tests run it in Node (tests/ink.test.ts). */
import { getStroke, type StrokeOptions } from "perfect-freehand";
import { outlineToPath } from "../../shared/sketch.ts";

/** ballpoint: near-constant width (writing, maths); fountain: the width follows the pressure; pencil: thin graphite
    with a grain (a mask, shared/sketch.ts grainMarkup), the width following the pressure; highlighter: flat and wide */
export type Brush = "ballpoint" | "fountain" | "pencil" | "highlighter";
export const BRUSHES: Brush[] = ["ballpoint", "fountain", "pencil", "highlighter"];
/** the pens the pressure setting applies to, and where each starts (per device after that) */
export type Pen = "ballpoint" | "fountain" | "pencil";
export const PENS: Pen[] = ["ballpoint", "fountain", "pencil"];
export const DEFAULT_PRESSURE: Record<Pen, PressureLevel> = { ballpoint: "normal", fountain: "strong", pencil: "normal" };
/** fine / medium / thick, in page units (1000 across) */
export const BRUSH_SIZES: Record<Brush, readonly [number, number, number]> = {
  ballpoint: [3, 4.5, 8],
  fountain: [3.5, 6, 11],
  pencil: [2, 3.2, 5.5],
  highlighter: [20, 30, 44],
};

/** A point of a stroke: x, y in page units and the pressure 0–1. */
export type InkPoint = [number, number, number];

/** How much the Pencil's pressure changes the width, per device: off (even lines from both pens), normal
    (the ballpoint a little, the fountain pen a lot) or strong (both more, and a light touch draws thinner). */
export type PressureLevel = "off" | "normal" | "strong";
export const PRESSURE_LEVELS: PressureLevel[] = ["off", "normal", "strong"];

/** The Pencil's pressure as the ink sees it, never zero. Normal lifts light pressure (a gentle curve up) so
    light writing isn't hairline; strong keeps it straight, so the width follows the hand more. */
export const pressureCurve = (p: number, level: PressureLevel = "normal") =>
  Math.pow(Math.min(1, Math.max(0.02, p)), level === "strong" ? 1 : 0.7);

/** perfect-freehand's thinning (how much the pressure narrows the line) for a pen at a pressure level. */
export function thinningFor(brush: Brush, sim: boolean, level: PressureLevel = "normal"): number {
  if (brush === "highlighter" || level === "off") return 0;
  if (brush === "ballpoint") return level === "strong" ? (sim ? 0.25 : 0.35) : sim ? 0.1 : 0.15;
  if (brush === "pencil") return level === "strong" ? (sim ? 0.55 : 0.75) : sim ? 0.4 : 0.6;
  return level === "strong" ? (sim ? 0.6 : 0.75) : sim ? 0.45 : 0.55;
}

/** How steady the Pencil's line is made, per device (Less / Normal / More): the smallest step between kept
    points, perfect-freehand's streamline, and the One-Euro filter's cutoff and speed factor. More steadiness is
    smoother edges and a line a little further behind the pen. Fingers and the mouse always get SIM_STEADY
    (whole-pixel readings at 60 Hz need it). */
export interface Steady { step: number; streamline: number; minCutoff: number; beta: number }
export type SteadyLevel = "less" | "normal" | "more";
export const STEADY: Record<SteadyLevel, Steady> = {
  less: { step: 1, streamline: 0.2, minCutoff: 8, beta: 0.08 },
  normal: { step: 1.5, streamline: 0.3, minCutoff: 6, beta: 0.06 },
  more: { step: 2.5, streamline: 0.45, minCutoff: 3, beta: 0.04 },
};
export const SIM_STEADY: Steady = { step: 2, streamline: 0.5, minCutoff: 4, beta: 0.05 };

/** perfect-freehand's options for a brush. `sim`: no real pressure (a finger or the mouse), so it's made up from
    the speed. */
export function brushOptions(brush: Brush, size: number, sim: boolean, last = true, steady: Steady = sim ? SIM_STEADY : STEADY.normal, thinning = thinningFor(brush, sim)): StrokeOptions {
  const streamline = steady.streamline;
  if (brush === "highlighter") return { size, thinning: 0, smoothing: 0.6, streamline, simulatePressure: false, last };
  // a pen at pressure off draws an even line, even from a finger (no width made up from the speed)
  if (thinning === 0) return { size, thinning: 0, smoothing: 0.55, streamline, simulatePressure: false, last, start: { cap: true }, end: { cap: true } };
  return { size, thinning, smoothing: 0.55, streamline, simulatePressure: sim, last, start: { cap: true }, end: { cap: true } };
}

/** A stroke's outline as SVG path data ("" for nothing to draw). */
export const renderInk = (points: InkPoint[] | number[][], brush: Brush, size: number, sim: boolean, last = true, steady?: Steady, thinning?: number) =>
  points.length ? outlineToPath(getStroke(densify(points), brushOptions(brush, size, sim, last, steady, thinning))) : "";

/** Points filled in along a Catmull-Rom curve wherever two are more than `gap` apart: perfect-freehand bends
    the outline at every point, so sparse readings (a fast stroke, 60 Hz without coalesced readings) would
    show as corners along the edge. Pressure is filled in straight. */
export function densify(points: number[][], gap = 2): number[][] {
  if (points.length < 2) return points;
  const out: number[][] = [points[0]];
  for (let i = 0; i + 1 < points.length; i++) {
    const p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(points.length - 1, i + 2)];
    const n = Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / gap);
    for (let k = 1; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const cr = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
      out.push([cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1]), (p1[2] ?? 0.5) + ((p2[2] ?? 0.5) - (p1[2] ?? 0.5)) * t]);
    }
    out.push(p2);
  }
  return out;
}

/** How far the Pencil leans: 0 upright … 1 flat on the glass. From `altitudeAngle` (π/2 upright) where the
    browser has it, else from `tiltX` / `tiltY` (degrees from upright along each axis); a mouse or finger is 0. */
export function tiltOf(e: { altitudeAngle?: number; tiltX?: number; tiltY?: number }): number {
  if (typeof e.altitudeAngle === "number" && e.altitudeAngle > 0) return Math.min(1, Math.max(0, 1 - e.altitudeAngle / (Math.PI / 2)));
  const tx = ((e.tiltX ?? 0) * Math.PI) / 180, ty = ((e.tiltY ?? 0) * Math.PI) / 180;
  if (!tx && !ty) return 0;
  const alt = Math.atan(1 / Math.hypot(Math.tan(tx), Math.tan(ty)));
  return Math.min(1, Math.max(0, 1 - alt / (Math.PI / 2)));
}
/** the pencil shades (a wide, soft stroke) when it leans at least this far (about 45°) */
export const SHADE_AT = 0.5;
/** a shading stroke's width: from 2.5× the pencil's size at SHADE_AT to 7.5× laid flat */
export const shadeSize = (size: number, tilt: number) => size * (2.5 + 5 * Math.min(1, Math.max(0, (tilt - SHADE_AT) / (1 - SHADE_AT))));

const alpha = (cutoff: number, dt: number) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));

/** The One-Euro filter (Casiez et al. 2012) on a 2-D position: at low speed a low cutoff takes out the jitter,
    and the cutoff rises with the speed, so a fast stroke isn't dragged behind the pen. Speeds in units a second.
    Readings with no time between them (some browsers stamp coalesced readings alike) are taken as 4 ms apart. */
export class PointFilter {
  private x = 0; private y = 0; private dx = 0; private dy = 0; private t = -1;
  private minCutoff: number; private beta: number; private dCutoff: number;
  constructor(minCutoff = 6, beta = 0.06, dCutoff = 1) { this.minCutoff = minCutoff; this.beta = beta; this.dCutoff = dCutoff; }
  next(x: number, y: number, tMs: number): [number, number] {
    if (this.t < 0) { this.x = x; this.y = y; this.t = tMs; return [x, y]; }
    const t = tMs > this.t ? tMs : this.t + 4;
    const dt = (t - this.t) / 1000;
    this.t = t;
    const ad = alpha(this.dCutoff, dt);
    this.dx += ((x - this.x) / dt - this.dx) * ad;
    this.dy += ((y - this.y) / dt - this.dy) * ad;
    const a = alpha(this.minCutoff + this.beta * Math.hypot(this.dx, this.dy), dt);
    this.x += (x - this.x) * a;
    this.y += (y - this.y) * a;
    return [this.x, this.y];
  }
}

/** The partial eraser: the pieces of a stroke left after taking out every point within `r` of the eraser's
    readings (`at`), or null when nothing was hit. The stroke is filled in first (densify), so a cut lands where
    the eraser touched rather than at the nearest kept reading; a piece needs two points to stay. */
export function cutPoints(pts: number[][], at: number[][], r: number): number[][][] | null {
  const dense = densify(pts, 1.5);
  const r2 = r * r;
  let hit = false;
  const pieces: number[][][] = [];
  let run: number[][] = [];
  for (const p of dense) {
    if (at.some(([x, y]) => (p[0] - x) ** 2 + (p[1] - y) ** 2 <= r2)) {
      hit = true;
      if (run.length > 1) pieces.push(run);
      run = [];
    } else run.push(p);
  }
  if (!hit) return null;
  if (run.length > 1) pieces.push(run);
  return pieces;
}

// ── shapes: draw, hold still, and the stroke becomes a clean line, circle, ellipse or rectangle ──

export type Shape =
  | { kind: "line"; a: number[]; b: number[] }
  | { kind: "ellipse"; cx: number; cy: number; rx: number; ry: number }
  | { kind: "rect"; x0: number; y0: number; x1: number; y1: number };

/** What a stroke was meant to be, or null for handwriting and anything else. A line: every point close to the
    start–end chord. A closed stroke (its ends near each other): an ellipse when the points sit on the ellipse in
    its box (a circle when that's nearly round), a rectangle when they sit on the box's edges, whichever fits
    better. Small scribbles aren't shapes. */
export function recognizeShape(pts: number[][]): Shape | null {
  if (pts.length < 4) return null;
  const a = pts[0], b = pts[pts.length - 1];
  let len = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const [x, y] = pts[i];
    if (i) len += Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1]);
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  const chord = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (chord >= 20 && len < chord * 1.15) {
    const dev = Math.max(...pts.map(([x, y]) => Math.abs((b[0] - a[0]) * (a[1] - y) - (a[0] - x) * (b[1] - a[1])) / chord));
    if (dev <= Math.max(4, chord * 0.06)) return { kind: "line", a: [a[0], a[1]], b: [b[0], b[1]] };
  }
  const w = x1 - x0, h = y1 - y0, size = Math.max(w, h);
  if (size < 24 || Math.min(w, h) < 8 || chord > size * 0.3 || len < size * 2) return null;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = w / 2, ry = h / 2;
  const ellErr = pts.reduce((s, [x, y]) => s + Math.abs(Math.hypot((x - cx) / rx, (y - cy) / ry) - 1), 0) / pts.length;
  const recErr = pts.reduce((s, [x, y]) => s + Math.min(x - x0, x1 - x, y - y0, y1 - y), 0) / pts.length / Math.min(w, h);
  if (ellErr < 0.11 && ellErr * 0.6 <= recErr) {
    const round = rx / ry > 0.85 && rx / ry < 1.18;
    const r = (rx + ry) / 2;
    return { kind: "ellipse", cx, cy, rx: round ? r : rx, ry: round ? r : ry };
  }
  if (recErr < 0.07) return { kind: "rect", x0, y0, x1, y1 };
  return null;
}

/** A shape as the points of a stroke (every ~2 units, all with one pressure). */
export function shapePoints(s: Shape, p = 0.5): number[][] {
  const seg = (a: number[], b: number[], out: number[][]) => {
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
    for (let i = out.length ? 1 : 0; i <= n; i++) out.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n, p]);
    return out;
  };
  if (s.kind === "line") return seg(s.a, s.b, []);
  if (s.kind === "rect") {
    const c = [[s.x0, s.y0], [s.x1, s.y0], [s.x1, s.y1], [s.x0, s.y1], [s.x0, s.y0]];
    const out: number[][] = [];
    for (let i = 1; i < c.length; i++) seg(c[i - 1], c[i], out);
    return out;
  }
  const per = Math.PI * (3 * (s.rx + s.ry) - Math.sqrt((3 * s.rx + s.ry) * (s.rx + 3 * s.ry)));
  const n = Math.max(24, Math.ceil(per / 2));
  return Array.from({ length: n + 1 }, (_, i) => [s.cx + s.rx * Math.cos((i / n) * 2 * Math.PI - Math.PI / 2), s.cy + s.ry * Math.sin((i / n) * 2 * Math.PI - Math.PI / 2), p]);
}

/** A shape with its ends or box on the nearest grid lines (grid and dot paper); a circle with its centre on a
    grid point and a radius of whole squares. A shape that would collapse keeps its size. */
export function snapShape(s: Shape, gap: number): Shape {
  const g = (v: number) => Math.round(v / gap) * gap;
  if (s.kind === "line") return { kind: "line", a: [g(s.a[0]), g(s.a[1])], b: [g(s.b[0]), g(s.b[1])] };
  if (s.kind === "rect") {
    const r = { kind: "rect" as const, x0: g(s.x0), y0: g(s.y0), x1: g(s.x1), y1: g(s.y1) };
    return r.x1 > r.x0 && r.y1 > r.y0 ? r : s;
  }
  // a circle stays round: its centre on a grid point, its radius whole squares
  if (s.rx === s.ry) return { kind: "ellipse", cx: g(s.cx), cy: g(s.cy), rx: Math.max(gap, g(s.rx)), ry: Math.max(gap, g(s.rx)) };
  const x0 = g(s.cx - s.rx), x1 = g(s.cx + s.rx), y0 = g(s.cy - s.ry), y1 = g(s.cy + s.ry);
  return x1 > x0 && y1 > y0 ? { kind: "ellipse", cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, rx: (x1 - x0) / 2, ry: (y1 - y0) / 2 } : s;
}

// ── the ruler: a straightedge on the page; a stroke started along one of its edges follows the edge ──

export interface Ruler { x: number; y: number; angle: number }
/** length and width in page units */
export const RULER_LEN = 900, RULER_W = 90;

/** A page point in the ruler's own frame (x along it, y across, from its middle). */
export function toRuler(r: Ruler, x: number, y: number): number[] {
  const t = (-r.angle * Math.PI) / 180, dx = x - r.x, dy = y - r.y;
  return [dx * Math.cos(t) - dy * Math.sin(t), dx * Math.sin(t) + dy * Math.cos(t)];
}
export function fromRuler(r: Ruler, u: number, v: number): number[] {
  const t = (r.angle * Math.PI) / 180;
  return [r.x + u * Math.cos(t) - v * Math.sin(t), r.y + u * Math.sin(t) + v * Math.cos(t)];
}
/** Which edge a stroke starting here follows: the line across the ruler (its y in the ruler's frame) to hold
    the pen's centre on, half a stroke outside the edge, or null when the start isn't along an edge. */
export function rulerEdge(r: Ruler, x: number, y: number, halfWidth: number, reach = 30): number | null {
  const [u, v] = toRuler(r, x, y);
  if (Math.abs(u) > RULER_LEN / 2 + reach) return null;
  for (const side of [-1, 1]) {
    const edge = (side * RULER_W) / 2;
    if (Math.abs(v - edge) <= reach) return edge + side * (halfWidth + 1);
  }
  return null;
}
/** An angle snapped to the nearest 15° when it's within 2° of it, in −180…180. */
export function snapAngle(a: number): number {
  const n = ((((a + 180) % 360) + 360) % 360) - 180;
  const near = Math.round(n / 15) * 15;
  return Math.abs(n - near) <= 2 ? (near === -180 ? 180 : near) : n;
}
