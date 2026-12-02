/* Ink for the drawing sheet (PLAN.md §18): brushes and their perfect-freehand options, the Pencil's pressure
   curve, the One-Euro filter that steadies the pen without lagging it, and a stroke's outline from its points.
   DOM-free, so tests run it in Node (tests/ink.test.ts). */
import { getStroke, type StrokeOptions } from "perfect-freehand";
import { outlineToPath } from "../../shared/sketch.ts";

/** ballpoint: near-constant width (writing, maths); fountain: the width follows the pressure; highlighter: flat and wide */
export type Brush = "ballpoint" | "fountain" | "highlighter";
export const BRUSHES: Brush[] = ["ballpoint", "fountain", "highlighter"];
/** fine / medium / thick, in page units (1000 across) */
export const BRUSH_SIZES: Record<Brush, readonly [number, number, number]> = {
  ballpoint: [3, 4.5, 8],
  fountain: [3.5, 6, 11],
  highlighter: [20, 30, 44],
};

/** A point of a stroke: x, y in page units and the pressure 0–1. */
export type InkPoint = [number, number, number];

/** The Pencil's pressure as the ink sees it: light writing isn't hairline (a gentle curve up), never zero. */
export const pressureCurve = (p: number) => Math.pow(Math.min(1, Math.max(0.02, p)), 0.7);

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
export function brushOptions(brush: Brush, size: number, sim: boolean, last = true, steady: Steady = sim ? SIM_STEADY : STEADY.normal): StrokeOptions {
  const streamline = steady.streamline;
  if (brush === "highlighter") return { size, thinning: 0, smoothing: 0.6, streamline, simulatePressure: false, last };
  const thinning = brush === "ballpoint" ? (sim ? 0.1 : 0.15) : sim ? 0.45 : 0.55;
  return { size, thinning, smoothing: 0.55, streamline, simulatePressure: sim, last, start: { cap: true }, end: { cap: true } };
}

/** A stroke's outline as SVG path data ("" for nothing to draw). */
export const renderInk = (points: InkPoint[] | number[][], brush: Brush, size: number, sim: boolean, last = true, steady?: Steady) =>
  points.length ? outlineToPath(getStroke(densify(points), brushOptions(brush, size, sim, last, steady))) : "";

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
