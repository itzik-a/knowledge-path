/* A page turned like paper (PLAN.md §69): the leaf folds along a line that runs from its free edge to the spine, and
   what's past the line lies folded back over it, as in Apple Books. Used by the EPUB and PDF readers through
   src/lib/pageTurn.ts.
   It works on copies of the pages in a stage over the reader, each as big as the stage, so the real page under it can
   change at once: `under`, the page that comes into view; `flat`, the page being turned, cut at the fold; `back`, what's
   on the leaf's other side, cut the same way and mirrored over the fold. Only clip-path, transform and opacity change
   from frame to frame, so nothing is laid out or painted again.
   The geometry (above `Curl`) is free of the DOM: tests/curl.test.ts. */

export type Pt = [number, number];
/** The leaf being turned, in the stage's px. `dir`: the side of the spine it lies on (1 right, -1 left). */
export interface Leaf { spine: number; w: number; top: number; h: number; dir: 1 | -1 }
/** Where the leaf is folded: `x` px from the spine at half its height (0 all turned, the leaf's width flat), leaning by
    `tilt` px for each px further down. */
export interface Fold { x: number; tilt: number }

const MAX_TILT = 0.35;
const within = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The fold kept to what paper does: never past the spine it's bound at. (Leaning, it may be past the free edge at half
    the height: then only a corner is folded.) */
export function clampFold(f: Fold, leaf: Leaf): Fold {
  const x = within(f.x, 0, leaf.w + (MAX_TILT * leaf.h) / 2);
  const most = Math.min(MAX_TILT, (2 * x) / leaf.h);
  return { x, tilt: within(f.tilt, -most, most) };
}

/** The fold that brings the leaf's free edge at height `from` to (x, y), all measured from the spine and the leaf's top:
    halfway between the two, square to the way the edge moved (near the edge less so, or it would leap up as the finger
    starts). */
export function foldTo(leaf: Leaf, from: number, x: number, y: number): Fold {
  const nx = leaf.w - x, ny = from - y;
  if (nx < 0.5) return { x: leaf.w, tilt: 0 };
  const most = Math.min(MAX_TILT, (3 * nx) / leaf.h);
  const tilt = within(-ny / nx, -most, most);
  return clampFold({ x: (leaf.w + x) / 2 + tilt * (leaf.h / 2 - (from + y) / 2), tilt }, leaf);
}

/** The part of a polygon on one side of the line through `m` with the normal `n` (1: where the normal points). */
export function cut(poly: Pt[], m: Pt, n: Pt, side: 1 | -1): Pt[] {
  const d = (p: Pt) => ((p[0] - m[0]) * n[0] + (p[1] - m[1]) * n[1]) * side;
  const out: Pt[] = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length], da = d(a), db = d(b);
    if (da >= 0) out.push(a);
    if ((da > 0 && db < 0) || (da < 0 && db > 0)) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  });
  return out.length > 2 ? out : [];
}

/** A CSS matrix() (a, b, c, d, e, f). */
export type Matrix = [number, number, number, number, number, number];
export const apply = ([a, b, c, d, e, f]: Matrix, [x, y]: Pt): Pt => [a * x + c * y + e, b * x + d * y + f];
/** The mirror image over the line through `m` with the normal `n`. */
export function mirror(m: Pt, n: Pt): Matrix {
  const k = 2 * (m[0] * n[0] + m[1] * n[1]);
  return [1 - 2 * n[0] * n[0], -2 * n[0] * n[1], -2 * n[0] * n[1], 1 - 2 * n[1] * n[1], k * n[0], k * n[1]];
}

const rect = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

export interface Shape {
  /** a point of the fold, and the way from it to the leaf's free edge, in the stage */
  m: Pt; n: Pt;
  /** what still shows of the page being turned (all of the stage on the spine's side of the fold) */
  flat: Pt[];
  /** the folded part as it lay before, and the mirror that folds it over */
  lifted: Pt[]; over: Matrix;
  /** the same for the page on the leaf's other side, in that page's own place (across the spine) */
  backLifted: Pt[]; backOver: Matrix;
  /** the folded part with room around it for its shadow, up to the fold */
  round: Pt[];
}

/** How far the folded part's shadow reaches, in px. */
const SHADOW = 48;

export function shapeOf(leaf: Leaf, fold: Fold, stage: { w: number; h: number }): Shape {
  const len = Math.hypot(1, fold.tilt);
  const m: Pt = [leaf.spine + leaf.dir * fold.x, leaf.top + leaf.h / 2];
  const n: Pt = [leaf.dir / len, -fold.tilt / len];
  const lifted = cut(rect(Math.min(leaf.spine, leaf.spine + leaf.dir * leaf.w), leaf.top, leaf.w, leaf.h), m, n, 1);
  const over = mirror(m, n);
  const hair = lifted.length ? 0.7 : 0;
  const [a, b, c, d, e, f] = over;
  return {
    m, n, lifted, over,
    // a hair short of the fold (the folded part lies over it there), so its edge doesn't show past the fold as a light line
    flat: cut(rect(0, 0, stage.w, stage.h), [m[0] - n[0] * hair, m[1] - n[1] * hair], n, -1),
    round: cut(rect(Math.min(leaf.spine, leaf.spine + leaf.dir * leaf.w) - SHADOW, leaf.top - SHADOW, leaf.w + 2 * SHADOW, leaf.h + 2 * SHADOW), m, n, 1),
    backLifted: lifted.map(([x, y]) => [2 * leaf.spine - x, y]),
    backOver: [-a, -b, c, d, e + 2 * leaf.spine * a, f + 2 * leaf.spine * b],
  };
}

export interface CurlSetup {
  under: HTMLElement;
  flat: HTMLElement;
  back: HTMLElement;
  /** one page at a time: the back is the turned page's own, its print faintly through the paper, and the leaf goes out of
      sight past the spine. Two pages: the back is the next page, which comes to lie on the other side. */
  one: boolean;
  /** it starts turned over and comes back (one page at a time, going back) */
  folded?: boolean;
  leaf: Leaf;
}

/** How long a whole turn takes, in ms: one page, and the longer way over two. */
const ONE_MS = 520, TWO_MS = 640;
/** How far the bottom corner leads as a page turns by itself, and how a finger near the top or bottom tilts the fold. */
const LEAD = 0.15;

const px = (v: number) => `${Math.round(v * 100) / 100}px`;
const polygon = (p: Pt[]) => (p.length ? `polygon(${p.map(([x, y]) => `${px(x)} ${px(y)}`).join(",")})` : "polygon(0 0)");
const matrix = (m: Matrix) => `matrix(${m.map((v) => Math.round(v * 1e5) / 1e5).join(",")})`;

/** One turn on the stage. Draw it with `drag` (a finger) and let go with `run`; it clears the stage when done. */
export class Curl {
  private readonly fx: HTMLElement[] = [];
  private readonly cast: HTMLElement;
  private readonly edge: HTMLElement;
  private readonly shade: HTMLElement;
  private readonly size: { w: number; h: number };
  private fold: Fold;
  private raf = 0;
  private over = false;
  private finger: { x: number; y: number } | null = null;

  private readonly stage: HTMLElement;
  private readonly s: CurlSetup;
  private readonly done: () => void;

  constructor(stage: HTMLElement, s: CurlSetup, done: () => void) {
    this.stage = stage;
    this.s = s;
    this.done = done;
    const { leaf } = s;
    this.size = { w: stage.clientWidth, h: stage.clientHeight };
    this.fold = { x: s.folded ? 0 : leaf.w, tilt: 0 };
    const part = (cls: string, into: HTMLElement, ...kids: HTMLElement[]) => {
      const el = document.createElement("div");
      el.className = cls;
      el.append(...kids);
      into.append(el);
      this.fx.push(el);
      return el;
    };
    const left = Math.min(leaf.spine, leaf.spine + leaf.dir * leaf.w);
    const long = Math.ceil(2 * Math.hypot(leaf.w, leaf.h));
    // the shadow on the page that comes into view, along the fold
    const castBox = part("curl-cast", stage);
    Object.assign(castBox.style, { left: px(left), top: px(leaf.top), width: px(leaf.w), height: px(leaf.h) });
    this.cast = part("curl-strip", castBox);
    // the shadow the folded part throws around it: the whole leaf's, folded over with it and cut at the fold
    this.edge = part("curl-edge", stage);
    Object.assign(part("curl-leaf", this.edge).style, { left: px(left), top: px(leaf.top), width: px(leaf.w), height: px(leaf.h) });
    // the round of the paper at the fold
    this.shade = part("curl-shade", s.back);
    Object.assign(this.cast.style, { width: px(leaf.w * 0.3), height: px(long) });
    Object.assign(this.shade.style, { width: px(leaf.w * 0.5), height: px(long) });
    s.under.dataset.role = "under";
    s.flat.dataset.role = "flat";
    s.back.dataset.role = "back";
    s.back.classList.toggle("through", s.one);
    // one page: the leaf goes out of sight at the spine
    stage.style.clipPath = !s.one ? "" : leaf.dir > 0 ? `inset(0 0 0 ${px(Math.max(0, leaf.spine))})` : `inset(0 ${px(Math.max(0, this.size.w - leaf.spine))} 0 0)`;
    stage.classList.add("on");
    this.draw();
  }

  private draw() {
    const { s, size, fold } = this, { leaf } = s;
    const g = shapeOf(leaf, fold, size);
    const turned = 1 - fold.x / leaf.w;
    const spin = Math.atan2(g.n[1], g.n[0]), long = Math.hypot(leaf.w, leaf.h);
    s.flat.style.clipPath = polygon(g.flat);
    s.back.style.clipPath = polygon(s.one ? g.lifted : g.backLifted);
    s.back.style.transform = matrix(s.one ? g.over : g.backOver);
    const left = Math.min(leaf.spine, leaf.spine + leaf.dir * leaf.w);
    this.cast.style.transform = `translate(${px(g.m[0] - left)}, ${px(g.m[1] - leaf.top)}) rotate(${spin}rad) translate(-1.5px, ${px(-long)})`; // from just under the folded part, or its edge shows as a light line
    this.edge.style.clipPath = polygon(g.round);
    this.edge.style.transform = matrix(g.over);
    // in the back's own place: as it is for the page's own back, across the spine for the next page
    const mx = s.one ? g.m[0] : 2 * leaf.spine - g.m[0];
    this.shade.style.transform = `translate(${px(mx)}, ${px(g.m[1])}) rotate(${s.one ? spin : Math.PI - spin}rad) translate(-1.5px, ${px(-long)})`;
    // shadows come as the leaf lifts and go as it lies down
    const lift = within(Math.min(turned, 1 - turned) * 6, 0, 1);
    this.cast.style.opacity = this.edge.style.opacity = String(lift);
    this.shade.style.opacity = String(within((1 - turned) * 4, 0, 1));
  }

  /** The finger, in the stage's px. The free edge comes to it from wherever it was touched. */
  drag(x: number, y: number) {
    if (this.over) return;
    const { leaf, folded } = this.s;
    const fx = (x - leaf.spine) * leaf.dir, fy = y - leaf.top;
    this.finger ??= { x: fx, y: fy };
    const from = this.finger;
    const caught = Math.min(1, Math.abs(fx - from.x) / (leaf.w * (folded ? 0.6 : 0.35)));
    const at = fx + ((folded ? -leaf.w : leaf.w) - from.x) * (1 - caught);
    const f = foldTo(leaf, from.y, within(at, -leaf.w, leaf.w), fy);
    const u = Math.min(1, f.x / leaf.w);
    this.fold = clampFold({ x: f.x, tilt: f.tilt - LEAD * 4 * u * (1 - u) * within((2 * from.y) / leaf.h - 1, -1, 1) }, leaf);
    this.draw();
  }

  /** On by itself: to the next page (`turn`), or back to where it was. */
  run(turn: boolean) {
    if (this.over) return;
    const { leaf, one, folded } = this.s;
    const from = this.fold, to = turn !== !!folded ? 0 : leaf.w;
    const held = !!this.finger;
    const full = one ? ONE_MS : TWO_MS;
    // let go of halfway, only the rest of the way is left
    const ms = held ? within(full * 0.9 * (Math.abs(to - from.x) / leaf.w), 140, full) : full;
    let t0 = 0;
    const step = (t: number) => {
      t0 ||= t;
      const p = Math.min(1, (t - t0) / ms);
      const e = held ? 1 - (1 - p) ** 3 : p * p * (3 - 2 * p);
      const x = from.x + (to - from.x) * e, u = x / leaf.w;
      this.fold = clampFold({ x, tilt: held ? from.tilt * (1 - e) : -LEAD * 4 * u * (1 - u) }, leaf);
      this.draw();
      if (p < 1) this.raf = requestAnimationFrame(step); else this.end();
    };
    this.raf = requestAnimationFrame(step);
  }

  /** Done, now: the stage is cleared and the real page shows. */
  end() {
    if (this.over) return;
    this.over = true;
    cancelAnimationFrame(this.raf);
    const { stage, s } = this;
    stage.classList.remove("on");
    stage.style.clipPath = "";
    for (const el of this.fx) el.remove();
    for (const el of [s.under, s.flat, s.back]) { delete el.dataset.role; el.classList.remove("through"); el.style.clipPath = el.style.transform = ""; }
    this.done();
  }
}
