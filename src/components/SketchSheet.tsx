/* Drawing a sketch, full screen: ballpoint (near-constant width) and fountain pen (its width follows the Apple
   Pencil's pressure), highlighter,
   eraser (it takes whole strokes), lasso (draw a loop around strokes, then drag them somewhere else, or
   delete them), four ink colours, three sizes, undo and redo.

   The Pencil draws and fingers scroll and pinch, so a resting palm never marks the page. Until this device
   has seen a Pencil, fingers draw too (on the iPhone); the hand button switches that by hand. The mouse
   or trackpad draws on the Mac. The page is 1000 units wide whatever the screen, and gets longer as you
   draw near the bottom; it's saved trimmed to the drawing.

   Feel (PLAN.md §18): the Pencil reports up to ~240 readings a second (coalesced events). Each goes through a
   One-Euro filter (src/lib/ink.ts: steady when slow, no lag when fast); points closer than MIN_STEP are
   dropped; the pressure goes through a curve and a short running average, and the lift's pressure (always 0)
   is ignored. Predicted readings (getPredictedEvents, where there are any) draw a short tail ahead of the pen,
   never kept. The stroke being drawn, the lasso loop and a dragged selection are written straight into the SVG
   once per frame without React; a long stroke's start is frozen into pieces (FREEZE_AT) so a frame redraws only
   its end, and the whole stroke is drawn once at the lift. The eraser tests only strokes whose box is near the
   pen, once per frame. Pen readings (the foot) shows readings a second, whether coalesced and predicted
   readings arrive, and the time a frame takes. The last tool, ink and sizes are kept per device.

   Points (milestone 80): every new stroke keeps the points it was drawn from (`Stroke.ink`, data-pts in the
   file). Tapping the eraser again switches it between whole strokes and part of a stroke (cuts strokes that have
   points, `cutPoints`, and draws the pieces again; a stroke from before goes whole). A lasso selection can be
   recoloured (the bar above it) and resized from its corner handle (`scaleStroke`).

   Zoom and gestures (milestone 81): 1×–4×, two fingers pinch and pan (touch events on the scroller, the
   point under the fingers stays under them); on the Mac the trackpad's pinch (a ctrl wheel) and ⌘+ / ⌘− / ⌘0;
   the foot has − / % / +. Widths stay in page units, so zoomed in the pen writes finer. Two fingers tapped =
   undo, three = redo (short, not moved, not a pinch). A second finger landing cancels a stroke a finger started
   (it was a gesture). Hover (an iPad Pencil above the glass, a mouse) shows a ring the size of the nib or the
   eraser where it would land.

   Shapes and the ruler (milestone 82): draw and hold still for HOLD_MS and the stroke becomes a line, circle,
   ellipse or rectangle (`recognizeShape`); holding on after a line moves its end with the pen. On grid or dot
   paper the ends and boxes snap to the grid. The ruler button puts a straightedge on the page: fingers (or the
   mouse) move it, two fingers turn it (15° steps pull it in, `snapAngle`), the scroll wheel turns it on the
   Mac; a stroke started along an edge is held to that edge (`rulerEdge`), half a stroke outside it.

   Any colour: the colour group's last swatch opens the system's colour picker (a native <input type=color>
   over the swatch); the colour chosen stays there, per device, and the lasso bar has it too. Pressure (the
   foot, per device and per pen; the fountain pen starts strong, the others normal): off (an even line), normal,
   strong (`thinningFor`, `pressureCurve`); each stroke keeps its thinning (`data-th`) so it draws the same when
   cut or redrawn. Pinned colours (milestone 84): picking a colour offers to pin it (a toast); pinned ones sit after
   the fixed four, synced (`sketchColors`); tapping a selected pinned colour offers to unpin it. The pencil: thin graphite, its width following the pressure, with a grain (a mask,
   `grainMarkup`). Text boxes (milestone 86): the text tool's tap opens a text field there (a textarea kept in
   the page, focused within the tap so the iPad's keyboard or Scribble comes up); tapping a text box edits it; it's
   saved as a text stroke whose `d` is its measured box (`boxPath`), right-aligned for Hebrew. A finger tap places
   one too (fingers still scroll: only a short tap that didn't move counts). The lasso (milestone 87) also
   copies (⌘C, ⌘X cuts), pastes (⌘V or the foot's Paste; the copy lasts while the app is open, so it goes from one
   sketch to another), duplicates (⌘D) and turns (the handle below the selection; 15° steps pull it in).
   Images (milestone 88): the image button (Photos, the camera or Files on the iPad), a pasted image or one dropped
   on the page goes in the middle of what's on screen, made at most 1600 px (JPEG, or PNG when small) and kept in
   the SVG; the lasso moves and resizes it, the eraser never touches it. Handwriting (milestone 89, Claude from this
   device's key, src/lib/handwriting.ts): the lasso bar's To text turns the selected writing into a text box (⌘Z
   brings the strokes back). Laid on its side (`tiltOf` ≥ SHADE_AT, milestone 85) it shades: a stroke 2.5–7.5× as wide
   with little pressure thinning and a lighter grain (`soft`). The foot is a bar below the page (not in the scroll), one row that scrolls sideways.

   Paper: plain, lined, grid or dots (PLAN.md §18), chosen per sketch from the paper button; a new sketch starts
   on the default (synced, `sketchPaper` in .hub/settings.json). The saved height is whole rows. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import {
  boundsOf, boxPath, grainMarkup, paperRow, TEXT_FONT, TEXT_LH, textLayout, HIGHLIGHT, HIGHLIGHT_OPACITY, INK, inLasso, layered, moveStroke, PAPER_GAPS, PAPER_KINDS, paperMarkup, parseSketch,
  PEN_COLORS, rotateStroke, samePaper, scaleStroke, serializeSketch, SKETCH_WIDTH, trimmedHeight, type Paper, type PaperKind, type Stroke, type StrokeInk,
} from "../../shared/sketch.ts";
import { confirmAsk } from "../lib/confirm";
import { showToast } from "../lib/toast";
import { textDir } from "../lib/dir";
import { BRUSH_SIZES, SHADE_AT, shadeSize, tiltOf, cutPoints, DEFAULT_PRESSURE, PENS, PRESSURE_LEVELS, thinningFor, type Pen, type PressureLevel, fromRuler, recognizeShape, RULER_LEN, RULER_W, rulerEdge, shapePoints, snapAngle, snapShape, toRuler, type Ruler, type Shape, PointFilter, pressureCurve, renderInk, SIM_STEADY, STEADY, type Brush, type InkPoint, type Steady, type SteadyLevel } from "../lib/ink";
import { deleteSketch, lockedSketches, saveSketch } from "../state/sketches";
import { readHandwriting } from "../lib/handwriting";
import { claudeKey } from "../lib/claude";
import { openSheet } from "../lib/sheets";
import { MAX_PINNED_COLORS, pinSketchColor, setSketchPaper, sketchColorsOf, sketchPaperOf, unpinSketchColor, useSettings } from "../state/settings";
import { isLocked, readFile } from "../state/store";
import { useNarrow } from "../lib/narrow";
import { uploadNow } from "../state/sync";
import { IconEraser, IconFountain, IconHand, IconHighlighter, IconLasso, IconCopy, IconDuplicate, IconImage, IconPaper, IconPencil, IconRedo, IconRuler, IconText, IconSketch, IconTrash, IconUndo, IconMore } from "./Icons";

type Tool = Brush | "eraser" | "lasso" | "text";
const isBrush = (t: Tool): t is Brush => t === "ballpoint" || t === "fountain" || t === "pencil" || t === "highlighter";
const isPen = (t: Tool): t is Pen => (PENS as Tool[]).includes(t);
const inks = (t: Tool) => isPen(t) || t === "text";
/** a text box's font sizes: small / medium / large (page units) */
const TEXT_SIZES = [18, 26, 40];
/** A text's width in page units at a font size (the widest line). */
const measureCtx = typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null;
function textWidth(body: string, size: number): number {
  if (!measureCtx) return body.length * size * 0.55;
  measureCtx.font = `${size}px ${TEXT_FONT}`;
  return Math.max(...body.split("\n").map((l) => measureCtx.measureText(l).width));
}
const COLOR_NAMES: Record<string, string> = { [INK]: "Ink", "#2A78D6": "Blue", "#E34948": "Red", "#1BAF7A": "Green" };
const ERASE_R = 10;
/** the partial eraser's radius: fine / medium / thick (page units) */
const ERASER_SIZES = [6, 14, 28];
const r1 = (n: number) => Math.round(n * 10) / 10;
/** A stroke's outline drawn again from its points (a piece the partial eraser left). */
const inkPath = (k: StrokeInk, pts: number[][]) => renderInk(pts, k.brush, k.size, !!k.sim, true, { ...STEADY.normal, streamline: k.sl }, k.th);
const HEX = /^#[0-9a-f]{6}$/i;
/** what the lasso copied: kept while the app is open, so it can go into another sketch */
let clipboard: Stroke[] = [];
const PASTE_OFFSET = 24;

/** An image file as a data URL small enough to keep in the SVG: at most 1600 px on its longer side; a PNG while
    that stays under ~600 KB (screenshots, line art, transparency), else a JPEG on white. */
async function imageData(file: Blob): Promise<{ href: string; w: number; h: number }> {
  const bmp = await createImageBitmap(file).catch(() => { throw new Error("That file isn't an image this browser can open"); });
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bmp.width * k));
  c.height = Math.max(1, Math.round(bmp.height * k));
  const g = c.getContext("2d")!;
  if (file.type === "image/png") {
    g.drawImage(bmp, 0, 0, c.width, c.height);
    const png = c.toDataURL("image/png");
    if (png.length < 600_000) { bmp.close(); return { href: png, w: c.width, h: c.height }; }
    g.clearRect(0, 0, c.width, c.height);
  }
  g.fillStyle = "#fff";
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return { href: c.toDataURL("image/jpeg", 0.82), w: c.width, h: c.height };
}
/** how much each new Pencil pressure reading counts (the rest is the running average) */
const PRESSURE_EASE = 0.4;
/** a stroke being drawn freezes its start into a piece once this many points haven't been frozen */
const FREEZE_AT = 120;
/** predicted readings drawn ahead of the pen, at most */
const PREDICT = 3;
/** room around a selection that still grabs it (in page units) */
const SEL_PAD = 14;
const GROW_AT = 260, GROW_BY = 700;
/** holding the pen this still (px) for this long (ms) turns the stroke into a shape */
const HOLD_PX = 5, HOLD_MS = 500;
const ZOOM_MIN = 1, ZOOM_MAX = 4;
const ZOOM_STEPS = [1, 1.5, 2, 3, 4];
const clampZoom = (z: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
const PENCIL_KEY = "knowledgePath.pencil";
const TOOLS_KEY = "knowledgePath.sketchTools";
const STATS_KEY = "knowledgePath.penStats";
const STEADY_KEY = "knowledgePath.penSteady";
const loadSteady = (): SteadyLevel => { const v = localStorage.getItem(STEADY_KEY); return v === "less" || v === "more" ? v : "normal"; };
const PRESSURE_KEY = "knowledgePath.penPressure";
/** the pressure setting per pen ({ ballpoint, fountain, pencil }); anything else (an older single value): the defaults */
function loadPressure(): Record<Pen, PressureLevel> {
  const out = { ...DEFAULT_PRESSURE };
  try {
    const j = JSON.parse(localStorage.getItem(PRESSURE_KEY) ?? "{}") as Record<string, unknown>;
    if (j && typeof j === "object") for (const p of PENS) if ((PRESSURE_LEVELS as unknown[]).includes(j[p])) out[p] = j[p] as PressureLevel;
  } catch { /* the defaults */ }
  return out;
}

/** The last tool, ink and size per brush, per device. */
interface ToolPrefs { tool: Tool; color: string; sizes: Record<Brush, number>; eraserPart: boolean; eraserSize: number; custom?: string; textSize: number }
function loadPrefs(): ToolPrefs {
  const def: ToolPrefs = { tool: "ballpoint", color: INK, sizes: { ballpoint: 1, fountain: 1, pencil: 1, highlighter: 1 }, eraserPart: false, eraserSize: 1, textSize: 1 };
  try {
    const j = JSON.parse(localStorage.getItem(TOOLS_KEY) ?? "{}") as Partial<ToolPrefs>;
    const tool = (["ballpoint", "fountain", "pencil", "highlighter", "eraser", "lasso", "text"] as Tool[]).includes(j.tool as Tool) ? j.tool! : def.tool;
    const color = (PEN_COLORS as readonly string[]).includes(j.color ?? "") || HEX.test(j.color ?? "") ? j.color! : def.color;
    const custom = HEX.test(j.custom ?? "") ? j.custom : undefined;
    const sizes = { ...def.sizes };
    for (const b of Object.keys(sizes) as Brush[]) { const v = j.sizes?.[b]; if (v === 0 || v === 1 || v === 2) sizes[b] = v; }
    const eraserSize = j.eraserSize === 0 || j.eraserSize === 2 ? j.eraserSize : 1;
    const textSize = j.textSize === 0 || j.textSize === 2 ? j.textSize : 1;
    return { tool: tool === "lasso" ? "ballpoint" : tool, color, sizes, eraserPart: j.eraserPart === true, eraserSize, custom, textSize };
  } catch { return def; }
}

interface Live {
  id: number; brush: Brush; size: number; color: string; sim: boolean; steady: Steady; thinning: number; pressureLevel: PressureLevel;
  /** a pencil shading on its side */
  soft: boolean;
  /** started by a finger (a second finger landing cancels it: it was a gesture) */
  touch: boolean;
  /** what the stroke became after a hold */
  shape?: Shape;
  /** following the ruler: the line across it (in its frame) the pen is held to */
  edge?: number;
  /** where the pen was when it last moved more than HOLD_PX, and the timer that waits for a hold */
  holdAt: number[]; hold: number;
  points: InkPoint[]; pressure: number; filter: PointFilter;
  /** points before this index are drawn in frozen pieces */
  frozen: number;
  /** predicted readings, drawn after the points this frame only */
  ahead: InkPoint[];
}

/** what Pen readings counts */
interface Stats { since: number; readings: number; events: number; predicted: number; frames: number; frameMs: number; tilt: number }
const newStats = (): Stats => ({ since: performance.now(), readings: 0, events: 0, predicted: 0, frames: 0, frameMs: 0, tilt: -1 });

export function SketchSheet({ path: opened, note, onClose }: { path?: string; note?: string; onClose: () => void }) {
  const initial = useMemo(() => (opened ? parseSketch(readFile(opened) ?? "") : null), [opened]);
  // the sketch's file: the one opened, or the one a new drawing got on ⌘S
  const [path, setPath] = useState(opened);
  const [strokes, setStrokes] = useState<Stroke[]>(() => initial?.strokes ?? []);
  const strokesRef = useRef(strokes);
  strokesRef.current = strokes;
  const [paper, setPaper] = useState<Paper | undefined>(() => (path ? initial?.paper : sketchPaperOf()));
  const hist = useRef<{ undo: Stroke[][]; redo: Stroke[][] }>({ undo: [], redo: [] });
  const prefs0 = useMemo(loadPrefs, []);
  const [tool, setTool] = useState<Tool>(prefs0.tool);
  const [color, setColor] = useState<string>(prefs0.color);
  const [sizes, setSizes] = useState<Record<Brush, number>>(prefs0.sizes);
  const [custom, setCustom] = useState<string | undefined>(prefs0.custom);
  const pinned = sketchColorsOf(useSettings()).filter((c) => !(PEN_COLORS as readonly string[]).some((p) => p.toLowerCase() === c));
  /** a pinned colour tapped: pick it, or (already picked) offer to unpin it */
  function tapPinned(c: string) {
    if (inks(tool) && color.toLowerCase() === c) { showToast("Unpin this colour?", { label: "Unpin", run: () => unpinSketchColor(c) }); return; }
    setColor(c);
  }
  /** a colour picked in the system's picker (the picker closed): offer to pin it */
  function offerPin(c: string) {
    const v = c.toLowerCase();
    if (pinned.includes(v) || (PEN_COLORS as readonly string[]).some((p) => p.toLowerCase() === v)) return;
    showToast(pinned.length >= MAX_PINNED_COLORS ? "Pin this colour? (the oldest pin goes)" : "Pin this colour on every device?", { label: "Pin", run: () => pinSketchColor(v) });
  }
  const [eraserPart, setEraserPart] = useState(prefs0.eraserPart);
  const [eraserSize, setEraserSize] = useState(prefs0.eraserSize);
  const [textSize, setTextSize] = useState(prefs0.textSize);
  const sizeIx = isBrush(tool) ? sizes[tool] : tool === "eraser" && eraserPart ? eraserSize : tool === "text" ? textSize : 1;
  const sized = isBrush(tool) || (tool === "eraser" && eraserPart) || tool === "text";
  useEffect(() => { localStorage.setItem(TOOLS_KEY, JSON.stringify({ tool, color, sizes, eraserPart, eraserSize, custom, textSize })); }, [tool, color, sizes, eraserPart, eraserSize, custom, textSize]);
  const [steady, setSteady] = useState<SteadyLevel>(loadSteady);
  const [pressures, setPressures] = useState<Record<Pen, PressureLevel>>(loadPressure);
  const pressure: PressureLevel = isPen(tool) ? pressures[tool] : "normal";
  const setPressure = (v: PressureLevel) => {
    if (!isPen(tool)) return;
    const next = { ...pressures, [tool]: v };
    setPressures(next);
    localStorage.setItem(PRESSURE_KEY, JSON.stringify(next));
  };
  const [showStats, setShowStats] = useState(() => localStorage.getItem(STATS_KEY) === "1");
  const [statsText, setStatsText] = useState("");
  const stats = useRef<Stats>(newStats());
  const [finger, setFinger] = useState(() => localStorage.getItem(PENCIL_KEY) !== "1");
  const [height, setHeight] = useState(() => (initial?.height ?? 0) + GROW_BY);
  // the page's natural width on screen (px), and the zoom; px per page unit follows from both
  const [base, setBase] = useState(0);
  const [zoom, setZoom] = useState(1);
  const scale = base > 0 ? (base * zoom) / SKETCH_WIDTH : 1;
  /** a page point to keep under a screen point once the zoom has been laid out */
  const anchor = useRef<{ u: number[]; client: number[] } | null>(null);
  const hoverEl = useRef<SVGCircleElement>(null);
  // the text box being typed: where (page units), its size and colour, and the text box it replaces
  const [editing, setEditing] = useState<{ x: number; y: number; size: number; color: string; replacing?: Stroke } | null>(null);
  const editRef = useRef(editing);
  editRef.current = editing;
  const textEl = useRef<HTMLTextAreaElement>(null);
  /** a finger's tap with the text tool: placed on lifting, if it didn't move (a moving finger scrolls) */
  const textTap = useRef<{ id: number; cx: number; cy: number; at: number } | null>(null);
  const [ruler, setRuler] = useState<Ruler | null>(null);
  const rulerRef = useRef(ruler);
  rulerRef.current = ruler;
  /** the ruler's angle before snapping (so small turns add up past a 15° step) */
  const rulerRaw = useRef(0);
  /** the pointers moving the ruler, where they were when the move (re)started, and the ruler then */
  const rulerDrag = useRef<{ now: Map<number, number[]>; from: Map<number, number[]>; base: Ruler; raw: number } | null>(null);
  /** touches that landed on the ruler: not a pinch, not a scroll */
  const rulerTouches = useRef(new Set<number>());
  // the lasso: what's selected, and whether it's being dragged (the drag itself is drawn without React)
  const [sel, setSel] = useState<Set<Stroke>>(() => new Set());
  const [dragging, setDragging] = useState(false);
  const [overSel, setOverSel] = useState(false);
  const dirty = useRef(false);

  const dlg = useRef<HTMLDialogElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const surface = useRef<SVGSVGElement>(null);
  const live = useRef<Live | null>(null);
  const erasing = useRef<{ id: number; before: Stroke[]; now: Stroke[]; queue: number[][]; last?: number[]; part: boolean; r: number } | null>(null);
  const resizing = useRef<{ id: number; ox: number; oy: number; vx: number; vy: number; k: number } | null>(null);
  const turning = useRef<{ id: number; cx: number; cy: number; a0: number; deg: number } | null>(null);
  const [clipCount, setClipCount] = useState(clipboard.length);
  // the selection's bar: measured, so it sits over the selection and stays inside the page
  const selBar = useRef<HTMLDivElement>(null);
  const [selBarW, setSelBarW] = useState(0);
  const lassoing = useRef<{ id: number; points: number[][] } | null>(null);
  const moving = useRef<{ id: number; x: number; y: number; dx: number; dy: number } | null>(null);
  const frame = useRef(0);
  // drawn into directly, once per frame
  const livePath = useRef<SVGPathElement>(null);
  const frozenG = useRef<SVGGElement>(null);
  const loopEl = useRef<SVGPolygonElement>(null);
  const liftG = useRef<SVGGElement>(null);
  const rect = useRef<DOMRect | null>(null);
  const fingerRef = useRef(finger);
  fingerRef.current = finger;

  // ── the dialog ──
  useEffect(() => {
    dlg.current?.showModal();
    (document.activeElement as HTMLElement | null)?.blur(); // no focus ring on Cancel at the start
    document.documentElement.classList.add("sheet-open");
    return () => { document.documentElement.classList.remove("sheet-open"); cancelAnimationFrame(frame.current); };
  }, []);

  // ── page size: 1000 units across the scroller (at most 1000 px from 768 px), times the zoom ──
  useLayoutEffect(() => {
    const el = scroller.current!;
    const fit = () => {
      const cs = getComputedStyle(el);
      const w = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      if (w > 0) setBase(matchMedia("(min-width: 768px)").matches ? Math.min(w, SKETCH_WIDTH) : w);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // at least a screenful tall
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && base > 0) setHeight((h) => Math.max(h, Math.ceil(el.clientHeight / scale) - 80));
  }, [base, scale]);
  // after a zoom: scroll so the anchored page point is back under the fingers (or the cursor)
  useLayoutEffect(() => {
    const a = anchor.current, el = scroller.current, page = surface.current;
    if (!a || !el || !page) return;
    anchor.current = null;
    const r = page.getBoundingClientRect();
    el.scrollLeft += r.left + a.u[0] * scale - a.client[0];
    el.scrollTop += r.top + a.u[1] * scale - a.client[1];
  }, [zoom, scale]);

  /** Zoom to z keeping the page point under (cx, cy) on the screen where it is. */
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  function zoomAt(z: number, cx: number, cy: number) {
    const page = surface.current;
    if (!page) return;
    const next = clampZoom(z);
    const r = page.getBoundingClientRect(), k = r.width / SKETCH_WIDTH;
    const u = [(cx - r.left) / k, (cy - r.top) / k];
    if (Math.abs(next - zoomRef.current) < 1e-4) {
      // the same zoom (two fingers panning, or at a limit): nothing to lay out, just follow the fingers
      const a = anchor.current;
      if (a && scroller.current) { scroller.current.scrollLeft += a.client[0] - cx; scroller.current.scrollTop += a.client[1] - cy; }
      anchor.current = { u, client: [cx, cy] };
      return;
    }
    anchor.current = { u, client: [cx, cy] };
    setZoom(next);
  }
  const zoomAtRef = useRef(zoomAt);
  zoomAtRef.current = zoomAt;
  /** zoom by the buttons and keys: around the middle of what's on screen */
  function zoomStep(dir: 1 | -1 | 0) {
    const el = scroller.current;
    if (!el) return;
    const z = zoomRef.current;
    const next = dir === 0 ? 1 : dir > 0 ? (ZOOM_STEPS.find((v) => v > z + 0.01) ?? ZOOM_MAX) : ([...ZOOM_STEPS].reverse().find((v) => v < z - 0.01) ?? ZOOM_MIN);
    const r = el.getBoundingClientRect();
    zoomAt(next, r.left + r.width / 2, r.top + r.height / 2);
  }

  // ── the Pencil never scrolls, zooms or brings up the magnifier; fingers do, unless they draw ──
  useEffect(() => {
    const el = surface.current!;
    const stop = (e: TouchEvent) => {
      const stylus = [...e.changedTouches].some((t) => (t as Touch & { touchType?: string }).touchType === "stylus");
      if (e.type === "touchstart" && (e.target as Element).closest?.(".ruler")) {
        for (const t of e.changedTouches) rulerTouches.current.add(t.identifier);
      }
      const onRuler = [...e.touches].some((t) => rulerTouches.current.has(t.identifier));
      if (stylus || onRuler || (fingerRef.current && e.touches.length === 1)) e.preventDefault();
    };
    el.addEventListener("touchstart", stop, { passive: false });
    el.addEventListener("touchmove", stop, { passive: false });
    return () => { el.removeEventListener("touchstart", stop); el.removeEventListener("touchmove", stop); };
  }, []);

  // ── fingers: two pinch and pan; a quick tap with two = undo, with three = redo ──
  const undoRef = useRef<() => void>(() => {});
  const redoRef = useRef<() => void>(() => {});
  const cancelTouchRef = useRef<() => void>(() => {});
  useEffect(() => {
    const el = scroller.current!;
    const fingers = (l: TouchList) => [...l].filter((t) => (t as Touch & { touchType?: string }).touchType !== "stylus" && !rulerTouches.current.has(t.identifier));
    let tap: { at: number; max: number; moved: boolean; starts: Map<number, number[]> } | null = null;
    let pinch: { d0: number; z0: number } | null = null;
    const mid = (a: Touch, b: Touch) => [(a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2];
    const dist = (a: Touch, b: Touch) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    const start = (e: TouchEvent) => {
      const f = fingers(e.touches);
      if (!f.length) return;
      if (!tap) tap = { at: performance.now(), max: 0, moved: false, starts: new Map() };
      tap.max = Math.max(tap.max, f.length);
      for (const t of fingers(e.changedTouches)) tap.starts.set(t.identifier, [t.clientX, t.clientY]);
      if (f.length >= 2) {
        cancelTouchRef.current(); // a finger's stroke was the start of a gesture
        pinch = { d0: dist(f[0], f[1]), z0: zoomRef.current };
        anchor.current = null;
        e.preventDefault();
      }
    };
    const move = (e: TouchEvent) => {
      const f = fingers(e.touches);
      if (tap) for (const t of f) { const s0 = tap.starts.get(t.identifier); if (s0 && Math.hypot(t.clientX - s0[0], t.clientY - s0[1]) > 10) tap.moved = true; }
      if (f.length < 2 || !pinch) return;
      e.preventDefault(); // no native scroll or page zoom while two fingers are down
      const [cx, cy] = mid(f[0], f[1]);
      const z = clampZoom(pinch.z0 * (dist(f[0], f[1]) / Math.max(1, pinch.d0)));
      zoomAtRef.current(z, cx, cy); // also pans: the page point under the fingers follows them
    };
    const end = (e: TouchEvent) => {
      for (const t of e.changedTouches) rulerTouches.current.delete(t.identifier);
      const f = fingers(e.touches);
      if (f.length < 2) pinch = null;
      if (f.length || !tap) return;
      const t = tap;
      tap = null;
      if (t.moved || performance.now() - t.at > 350) return;
      if (t.max === 2) undoRef.current();
      else if (t.max === 3) redoRef.current();
    };
    // Safari's own pinch-to-zoom of the whole page
    const gesture = (e: Event) => e.preventDefault();
    el.addEventListener("touchstart", start, { passive: false });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", end);
    el.addEventListener("gesturestart", gesture);
    el.addEventListener("gesturechange", gesture);
    // the Mac's trackpad pinch arrives as a wheel with ctrl
    const wheel = (e: WheelEvent) => {
      // over the ruler, the wheel turns it
      if (!e.ctrlKey && rulerRef.current && (e.target as Element).closest?.(".ruler")) {
        e.preventDefault();
        rulerRaw.current += e.deltaY * 0.25;
        setRuler((r) => r && { ...r, angle: snapAngle(rulerRaw.current) });
        return;
      }
      if (!e.ctrlKey) return;
      e.preventDefault();
      zoomAtRef.current(zoomRef.current * Math.exp(-e.deltaY / 100), e.clientX, e.clientY);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      el.removeEventListener("touchstart", start); el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end); el.removeEventListener("touchcancel", end);
      el.removeEventListener("gesturestart", gesture); el.removeEventListener("gesturechange", gesture);
      el.removeEventListener("wheel", wheel);
    };
  }, []);

  function change(next: Stroke[], before = strokes) {
    hist.current.undo.push(before);
    if (hist.current.undo.length > 200) hist.current.undo.shift();
    hist.current.redo = [];
    dirty.current = true;
    setStrokes(next);
  }
  function undo() {
    const prev = hist.current.undo.pop();
    if (!prev) return;
    hist.current.redo.push(strokes);
    dirty.current = true;
    setSel(new Set());
    setStrokes(prev);
  }
  function redo() {
    const next = hist.current.redo.pop();
    if (!next) return;
    hist.current.undo.push(strokes);
    dirty.current = true;
    setSel(new Set());
    setStrokes(next);
  }
  undoRef.current = undo;
  redoRef.current = redo;
  cancelTouchRef.current = () => {
    const l = live.current;
    if (!l || !l.touch) return;
    clearTimeout(l.hold);
    live.current = null;
    livePath.current?.setAttribute("d", "");
    clearPieces();
  };

  /** Open the text field at a page point (or on a text box to edit it). Runs inside the tap, so focusing the
      field brings up the iPad's keyboard. */
  function startText(x: number, y: number) {
    const hit = [...strokes].reverse().find((s) => { if (!s.text) return false; const b = boundsOf([s]); return !!b && x >= b.x - 6 && x <= b.x + b.w + 6 && y >= b.y - 6 && y <= b.y + b.h + 6; });
    const b = hit ? boundsOf([hit]) : null;
    const size = hit?.text?.size ?? TEXT_SIZES[textSize];
    const next = hit && b
      ? { x: b.x, y: b.y, size, color: hit.fill, replacing: hit }
      : { x: Math.max(0, Math.min(x, SKETCH_WIDTH - 40)), y: Math.max(0, y - size * 0.62), size, color };
    const el = textEl.current;
    if (el) {
      el.value = hit?.text?.body ?? "";
      el.dir = hit?.text?.rtl ? "rtl" : "auto";
      el.focus({ preventScroll: true });
    }
    setEditing(next);
    fitText();
  }
  /** The text field's size follows what's typed. */
  function fitText() {
    const el = textEl.current, ed = editRef.current;
    if (!el || !ed) return;
    const body = el.value || " ";
    el.style.width = `${Math.max(ed.size * 4, textWidth(body, ed.size) + ed.size) * scale}px`;
    el.style.height = `${body.split("\n").length * TEXT_LH * ed.size * scale + 4}px`;
  }
  /** Put what was typed on the page (nothing typed: no text box, or the one being edited goes). Returns the page's strokes
      with it: `strokes` has them only after the next render. */
  function commitText(): Stroke[] {
    const ed = editRef.current, el = textEl.current;
    if (!ed || !el) return strokes;
    editRef.current = null;
    setEditing(null);
    const body = el.value.replace(/\s+$/, "").replace(/\r/g, "");
    el.value = "";
    el.blur();
    const without = ed.replacing ? strokes.filter((s) => s !== ed.replacing) : strokes;
    if (!body.trim()) { if (ed.replacing) change(without); return without; }
    if (ed.replacing?.text?.body === body) return strokes;
    const rtl = textDir(body) === "rtl";
    const w = Math.min(textWidth(body, ed.size) + 2, SKETCH_WIDTH - ed.x);
    const h = body.split("\n").length * TEXT_LH * ed.size;
    const item: Stroke = { d: boxPath(ed.x, ed.y, ed.x + w, ed.y + h), fill: ed.color, text: { body, size: ed.size, ...(rtl ? { rtl: true } : {}) } };
    const at = ed.replacing ? strokes.indexOf(ed.replacing) : -1;
    const next = at >= 0 ? strokes.map((s, i) => (i === at ? item : s)) : [...without, item];
    change(next);
    growIfNear(ed.y + h);
    return next;
  }

  /** Put an image on the page: in the middle of what's on screen, at most 700 units wide and 900 tall. */
  async function addImage(file: Blob) {
    try {
      const { href, w, h } = await imageData(file);
      const k = Math.min(700 / w, 900 / h, 1), iw = w * k, ih = h * k;
      const el = scroller.current, page = surface.current;
      let cx = SKETCH_WIDTH / 2, cy = 300;
      if (el && page) { const r = el.getBoundingClientRect(), pr = page.getBoundingClientRect(); cx = (r.left + r.width / 2 - pr.left) / scale; cy = (r.top + r.height / 2 - pr.top) / scale; }
      const x0 = Math.min(Math.max(0, cx - iw / 2), SKETCH_WIDTH - iw), y0 = Math.max(0, cy - ih / 2);
      const item: Stroke = { d: boxPath(x0, y0, x0 + iw, y0 + ih), fill: INK, image: { href } };
      change([...strokesRef.current, item], strokesRef.current);
      setTool("lasso");
      setSel(new Set([item]));
      growIfNear(y0 + ih);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Couldn't add that image");
    }
  }
  const imageInput = useRef<HTMLInputElement>(null);
  // ⌘V: an image on the clipboard, else what the lasso copied (copying it cleared the clipboard's image, copySelected)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if ((e.target as Element | null)?.closest?.("textarea, input")) return;
      const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/"));
      if (f) { e.preventDefault(); void addImageRef.current(f); }
      else if (clipboard.length) { e.preventDefault(); pasteRef.current(); }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);
  const addImageRef = useRef(addImage);
  addImageRef.current = addImage;
  const pasteRef = useRef(() => {});
  pasteRef.current = () => paste();

  function pick(t: Tool) {
    if (editRef.current) commitText();
    // the eraser again: whole strokes ⇄ part of a stroke
    if (t === "eraser" && tool === "eraser") {
      setEraserPart((p) => { showToast(p ? "Eraser: whole strokes" : "Eraser: part of a stroke"); return !p; });
      return;
    }
    setTool(t);
    setSel(new Set());
  }

  const selected = useMemo(() => strokes.filter((s) => sel.has(s)), [strokes, sel]);
  const box = useMemo(() => boundsOf(selected), [selected]);
  const inBox = (x: number, y: number) => !!box && x >= box.x - SEL_PAD && x <= box.x + box.w + SEL_PAD && y >= box.y - SEL_PAD && y <= box.y + box.h + SEL_PAD;
  function deleteSelected() {
    if (!sel.size) return;
    change(strokes.filter((s) => !sel.has(s)));
    setSel(new Set());
  }
  /** Give the selection's ink strokes another colour (highlighter strokes keep theirs). */
  function recolorSelected(c: string) {
    const next = new Set<Stroke>();
    change(strokes.map((s) => { if (!sel.has(s)) return s; const n = s.opacity == null && !s.image ? { ...s, fill: c } : s; next.add(n); return n; }));
    setSel(next);
  }
  // the resize handle: at the selection's bottom-right corner, a fixed size on screen; the turn handle below its middle
  const handleAt = box ? [box.x + box.w + SEL_PAD, box.y + box.h + SEL_PAD] : null;
  const onHandle = (x: number, y: number) => !!handleAt && Math.hypot(x - handleAt[0], y - handleAt[1]) <= 26 / scale;
  const turnAt = box ? [box.x + box.w / 2, box.y + box.h + SEL_PAD + 34 / scale] : null;
  const onTurn = (x: number, y: number) => !!turnAt && Math.hypot(x - turnAt[0], y - turnAt[1]) <= 24 / scale;

  /** Copy the selection (for ⌘V / Paste, here or in another sketch). */
  function copySelected(cut = false) {
    if (!sel.size) return;
    clipboard = selected;
    setClipCount(clipboard.length);
    // the system's clipboard gets the text boxes' text: an image copied before it isn't what ⌘V pastes any more
    void navigator.clipboard?.writeText(selected.map((s) => s.text?.body).filter(Boolean).join("\n") || "Sketch").catch(() => {});
    if (cut) deleteSelected(); else showToast(`Copied ${selected.length === 1 ? "1 item" : `${selected.length} items`}`);
  }
  /** Put copies on the page a little down and to the right of `items`, kept on the page, and select them. */
  function placeCopies(items: Stroke[]) {
    if (!items.length) return;
    const b = boundsOf(items)!;
    const dx = Math.min(PASTE_OFFSET, SKETCH_WIDTH - b.x - b.w), dy = PASTE_OFFSET;
    const copies = items.map((s) => moveStroke(s, Math.max(-b.x, dx), dy));
    change([...strokes, ...copies]);
    if (tool !== "lasso") setTool("lasso");
    setSel(new Set(copies));
    growIfNear(b.y + b.h + dy);
  }
  const duplicateSelected = () => placeCopies(selected);

  /** The lasso's To text: Claude reads the selected writing; it becomes a text box where it was, in its colour and
      about its size (⌘Z brings the strokes back). */
  const [reading, setReading] = useState(false);
  // not from a locked note's sketch: that never goes to Claude
  const [locked] = useState(() => (!!note && isLocked(note)) || (!!path && lockedSketches().has(path)));
  async function selectionToText() {
    if (locked) return;
    const written = selected.filter((s) => !s.image && !s.text && s.opacity == null);
    if (!written.length) return;
    if (!claudeKey()) { showToast("Reading handwriting needs a Claude key on this device", { label: "Add a key", run: () => openSheet({ kind: "claudeKey" }) }); return; }
    setReading(true);
    try {
      const body = (await readHandwriting(written)).replace(/\s+$/, "");
      if (!body.trim()) { showToast("No writing found there"); return; }
      const b = boundsOf(written)!;
      const lines = body.split("\n").length;
      const size = Math.min(60, Math.max(14, b.h / lines / TEXT_LH));
      const fills = new Map<string, number>();
      for (const s of written) fills.set(s.fill, (fills.get(s.fill) ?? 0) + 1);
      const fill = [...fills].sort((x, y) => y[1] - x[1])[0][0];
      const rtl = textDir(body) === "rtl";
      const w = Math.min(textWidth(body, size) + 2, SKETCH_WIDTH - b.x);
      const item: Stroke = { d: boxPath(b.x, b.y, b.x + w, b.y + lines * TEXT_LH * size), fill, text: { body, size, ...(rtl ? { rtl: true } : {}) } };
      const gone = new Set(written);
      const now = strokesRef.current;
      const at = now.findIndex((s) => gone.has(s));
      const next = now.filter((s) => !gone.has(s));
      next.splice(at < 0 ? next.length : Math.min(at, next.length), 0, item);
      change(next, now);
      setSel(new Set([item]));
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Couldn't read it");
    } finally {
      setReading(false);
    }
  }
  const paste = () => placeCopies(clipboard);

  // ── pointer input ──
  const at = (e: { clientX: number; clientY: number }) => {
    const r = rect.current ?? surface.current!.getBoundingClientRect();
    const k = SKETCH_WIDTH / r.width;
    return [(e.clientX - r.left) * k, (e.clientY - r.top) * k];
  };
  const growIfNear = (y: number) => { if (y > height - GROW_AT) setHeight((h) => (y > h - GROW_AT ? h + GROW_BY : h)); };

  const geo = useMemo(() => new Map<Stroke, { p: Path2D; x0: number; y0: number; x1: number; y1: number }>(), []);
  const hitCtx = useMemo(() => document.createElement("canvas").getContext("2d")!, []);
  function geoOf(s: Stroke) {
    let g = geo.get(s);
    if (!g) {
      const b = boundsOf([s]) ?? { x: 0, y: 0, w: 0, h: 0 };
      g = { p: new Path2D(s.d), x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h };
      geo.set(s, g);
    }
    return g;
  }
  const near = (s: Stroke, x: number, y: number, r: number) => { const g = geoOf(s); return x >= g.x0 - r && x <= g.x1 + r && y >= g.y0 - r && y <= g.y1 + r; };
  function hits(s: Stroke, x: number, y: number, r = ERASE_R) {
    if (!near(s, x, y, r)) return false;
    hitCtx.lineWidth = r * 2;
    return hitCtx.isPointInPath(geoOf(s).p, x, y) || hitCtx.isPointInStroke(geoOf(s).p, x, y);
  }
  /** Erase along the readings that came in since the last frame (and the gaps between them). */
  function eraseQueued() {
    const e = erasing.current;
    if (!e || !e.queue.length) return;
    const pts: number[][] = [];
    for (const q of e.queue) {
      const from = e.last;
      if (from) {
        const n = Math.floor(Math.hypot(q[0] - from[0], q[1] - from[1]) / (e.part ? Math.max(2, e.r / 2) : ERASE_R));
        for (let i = 1; i <= n; i++) pts.push([from[0] + ((q[0] - from[0]) * i) / (n + 1), from[1] + ((q[1] - from[1]) * i) / (n + 1)]);
      }
      pts.push(q);
      e.last = q;
    }
    e.queue = [];
    if (!e.part) {
      const keep = e.now.filter((s) => s.image || !pts.some(([x, y]) => hits(s, x, y)));
      if (keep.length !== e.now.length) { e.now = keep; setStrokes(keep); }
      return;
    }
    // part of a stroke: cut the strokes that have points, take whole the ones that don't
    let changed = false;
    const next: Stroke[] = [];
    for (const s of e.now) {
      if (s.image) { next.push(s); continue; } // writing over a photo and erasing never takes the photo
      const pad = e.r + (s.ink?.size ?? 0);
      const close = pts.filter(([x, y]) => near(s, x, y, pad));
      if (!close.length) { next.push(s); continue; }
      if (!s.ink) { if (close.some(([x, y]) => hits(s, x, y, e.r))) changed = true; else next.push(s); continue; }
      const pieces = cutPoints(s.ink.pts, close, e.r + s.ink.size / 2);
      if (!pieces) { next.push(s); continue; }
      changed = true;
      for (const pc of pieces) { const d = inkPath(s.ink, pc); if (d) next.push({ ...s, d, ink: { ...s.ink, pts: pc } }); }
    }
    if (changed) { e.now = next; setStrokes(next); }
  }

  /** Add a reading to the stroke: through the filter, dropped if it's too close to the last kept point (except
      the lift's, which is always kept); pressure curved and smoothed (a lift's reading, always 0, is skipped). */
  function addPoint(l: Live, rx: number, ry: number, raw: number, t: number, final = false) {
    if (!l.sim && !final) l.pressure += (pressureCurve(raw, l.pressureLevel) - l.pressure) * PRESSURE_EASE;
    let [x, y] = l.filter.next(rx, ry, t);
    const r = rulerRef.current;
    if (l.edge != null && r) [x, y] = fromRuler(r, toRuler(r, x, y)[0], l.edge);
    if (l.shape) {
      // a line's end follows the pen after the hold; a closed shape stays as it was recognised
      if (l.shape.kind === "line") l.shape = gridSnap({ kind: "line", a: l.shape.a, b: [x, y] });
      return;
    }
    const last = l.points[l.points.length - 1];
    if (last && Math.hypot(x - last[0], y - last[1]) < (final ? 0.05 : l.steady.step)) return;
    l.points.push([x, y, l.sim ? 0.5 : l.pressure]);
  }

  /** On grid or dot paper, a shape's ends and box go to the grid. */
  const gridSnap = (sh: Shape): Shape => (paper && (paper.kind === "grid" || paper.kind === "dots") ? snapShape(sh, paper.gap) : sh);

  /** The pen held still: if the stroke so far is a shape, it becomes that shape. */
  function tryShape(l: Live) {
    if (live.current !== l || l.shape || l.edge != null) return;
    const sh = recognizeShape(l.points);
    if (!sh) return;
    l.shape = gridSnap(sh);
    clearPieces();
    l.frozen = 0;
    l.ahead = [];
    schedule();
  }
  /** Each reading: if the pen moved more than HOLD_PX since the last, wait for a hold again from here. */
  function watchHold(l: Live, cx: number, cy: number) {
    if (l.shape || l.edge != null) return;
    if (Math.hypot(cx - l.holdAt[0], cy - l.holdAt[1]) <= HOLD_PX) return;
    l.holdAt = [cx, cy];
    clearTimeout(l.hold);
    l.hold = window.setTimeout(() => tryShape(l), HOLD_MS);
  }

  /** Freeze the start of a long stroke into a piece, so each frame draws only its end. Pieces overlap by two
      points and have round ends, so the joins don't show (not the highlighter's: see-through ink would). */
  function freeze(l: Live) {
    if (l.brush === "highlighter" || l.shape || l.points.length - l.frozen < FREEZE_AT) return;
    const end = l.points.length - 8;
    const d = renderInk(l.points.slice(l.frozen, end), l.brush, l.size, l.sim, true, l.steady, l.thinning);
    const g = frozenG.current;
    if (d && g) {
      const piece = document.createElementNS("http://www.w3.org/2000/svg", "path");
      piece.setAttribute("d", d);
      piece.setAttribute("fill", l.color === INK ? "currentColor" : l.color);
      if (l.brush === "pencil") piece.setAttribute("mask", l.soft ? "url(#kp-sheet-grain-soft)" : "url(#kp-sheet-grain)");
      g.appendChild(piece);
    }
    l.frozen = end - 2;
  }
  const clearPieces = () => frozenG.current?.replaceChildren();

  /** The hover ring: the nib's size for a brush, the eraser's reach for the eraser, nothing for the lasso. */
  function showHover(e: { clientX: number; clientY: number }) {
    const el = hoverEl.current;
    if (!el) return;
    const r = isBrush(tool) ? Math.max(1.5, BRUSH_SIZES[tool][sizeIx] / 2) : tool === "eraser" ? (eraserPart ? ERASER_SIZES[eraserSize] : ERASE_R) : 0;
    if (!r) { hideHover(); return; }
    const [x, y] = at(e);
    el.setAttribute("cx", String(x)); el.setAttribute("cy", String(y)); el.setAttribute("r", String(r));
    el.style.visibility = "visible";
  }
  const hideHover = () => { if (hoverEl.current) hoverEl.current.style.visibility = "hidden"; };

  function renderLive() {
    frame.current = 0;
    const t0 = performance.now();
    const l = live.current, lz = lassoing.current, mv = moving.current;
    if (l) {
      freeze(l);
      const pts = l.shape ? shapePoints(l.shape, l.sim ? 0.5 : l.pressure) : l.ahead.length ? [...l.points.slice(l.frozen), ...l.ahead] : l.points.slice(l.frozen);
      livePath.current?.setAttribute("d", renderInk(pts, l.brush, l.size, l.sim, false, l.steady, l.thinning));
    }
    if (lz) loopEl.current?.setAttribute("points", lz.points.map((p) => `${Math.round(p[0])},${Math.round(p[1])}`).join(" "));
    if (mv) liftG.current?.setAttribute("transform", `translate(${mv.dx} ${mv.dy})`);
    const rs = resizing.current;
    if (rs) liftG.current?.setAttribute("transform", `translate(${rs.ox} ${rs.oy}) scale(${rs.k}) translate(${-rs.ox} ${-rs.oy})`);
    const tn = turning.current;
    if (tn) liftG.current?.setAttribute("transform", `rotate(${tn.deg} ${tn.cx} ${tn.cy})`);
    eraseQueued();
    if (l) { const st = stats.current; st.frames++; st.frameMs += performance.now() - t0; }
  }
  const schedule = () => { if (!frame.current) frame.current = requestAnimationFrame(renderLive); };

  function onDown(e: RPointerEvent<SVGSVGElement>) {
    if (live.current || erasing.current || lassoing.current || moving.current || resizing.current || turning.current) return;
    hideHover();
    if (e.pointerType === "pen" && localStorage.getItem(PENCIL_KEY) !== "1") { localStorage.setItem(PENCIL_KEY, "1"); setFinger(false); }
    // a finger or the mouse on the ruler moves it (the Pencil draws along it)
    if (ruler && e.pointerType !== "pen" && (e.target as Element).closest?.(".ruler")) {
      e.preventDefault();
      surface.current!.setPointerCapture(e.pointerId);
      const d = rulerDrag.current ?? { now: new Map(), from: new Map(), base: ruler, raw: rulerRaw.current };
      d.now.set(e.pointerId, [e.clientX, e.clientY]);
      d.from = new Map(d.now); d.base = ruler; d.raw = rulerRaw.current;
      rulerDrag.current = d;
      return;
    }
    // the text tool: a tap opens a text field (a finger's tap waits for the lift: a moving finger scrolls)
    if (tool === "text") {
      if (editRef.current) { e.preventDefault(); commitText(); return; }
      if (e.pointerType === "touch" && !finger) { textTap.current = { id: e.pointerId, cx: e.clientX, cy: e.clientY, at: e.timeStamp }; return; }
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();
      const [tx, ty] = at(e);
      startText(tx, ty);
      return;
    }
    if (e.pointerType === "touch" && !finger) return; // fingers scroll
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    surface.current!.setPointerCapture(e.pointerId);
    rect.current = surface.current!.getBoundingClientRect();
    const [x, y] = at(e);
    if (tool === "eraser") {
      erasing.current = { id: e.pointerId, before: strokes, now: strokes, queue: [[x, y]], part: eraserPart, r: eraserPart ? ERASER_SIZES[eraserSize] : ERASE_R };
      schedule();
      return;
    }
    if (tool === "lasso") {
      // on the selection: move it; anywhere else: a new loop
      // the corner handle: resize from the box's top-left
      if (sel.size && box && turnAt && onTurn(x, y)) {
        const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
        turning.current = { id: e.pointerId, cx, cy, a0: Math.atan2(y - cy, x - cx), deg: 0 };
        return;
      }
      if (sel.size && box && handleAt && onHandle(x, y)) {
        resizing.current = { id: e.pointerId, ox: box.x, oy: box.y, vx: handleAt[0] - box.x, vy: handleAt[1] - box.y, k: 1 };
        return;
      }
      if (sel.size && inBox(x, y)) { moving.current = { id: e.pointerId, x, y, dx: 0, dy: 0 }; return; }
      setSel(new Set());
      lassoing.current = { id: e.pointerId, points: [[x, y]] };
      loopEl.current?.setAttribute("points", "");
      return;
    }
    if (!isBrush(tool)) return;
    const sim = e.pointerType !== "pen";
    const p0 = sim ? 0.5 : pressureCurve(e.pressure, pressure);
    const st = sim ? SIM_STEADY : STEADY[steady];
    const filter = new PointFilter(st.minCutoff, st.beta);
    filter.next(x, y, e.timeStamp);
    // the pencil on its side shades
    const tilt = e.pointerType === "pen" ? tiltOf(e.nativeEvent) : 0;
    const soft = tool === "pencil" && tilt >= SHADE_AT;
    const size0 = soft ? shadeSize(BRUSH_SIZES.pencil[sizeIx], tilt) : BRUSH_SIZES[tool][sizeIx];
    const edge = ruler ? rulerEdge(ruler, x, y, size0 / 2) ?? undefined : undefined;
    const [sx, sy] = edge != null && ruler ? fromRuler(ruler, toRuler(ruler, x, y)[0], edge) : [x, y];
    const l: Live = { id: e.pointerId, soft, thinning: soft ? 0.25 : thinningFor(tool, sim, pressure), pressureLevel: pressure, touch: e.pointerType === "touch", edge, holdAt: [e.clientX, e.clientY], hold: 0, brush: tool, sim, steady: st, points: [[sx, sy, p0]], pressure: p0, filter, frozen: 0, ahead: [], size: size0, color: tool === "highlighter" ? HIGHLIGHT : color };
    live.current = l;
    if (edge == null) l.hold = window.setTimeout(() => tryShape(l), HOLD_MS);
    clearPieces();
    const el = livePath.current;
    if (el) {
      el.setAttribute("fill", l.color === INK ? "currentColor" : l.color);
      if (l.brush === "pencil") el.setAttribute("mask", l.soft ? "url(#kp-sheet-grain-soft)" : "url(#kp-sheet-grain)"); else el.removeAttribute("mask");
      if (l.brush === "highlighter") el.setAttribute("fill-opacity", String(HIGHLIGHT_OPACITY)); else el.removeAttribute("fill-opacity");
    }
    renderLive();
  }

  function onMove(e: RPointerEvent<SVGSVGElement>) {
    const l = live.current, er = erasing.current, lz = lassoing.current, mv = moving.current, rs = resizing.current;
    const mine = (o: { id: number } | null) => !!o && o.id === e.pointerId;
    const rd = rulerDrag.current;
    if (rd && rd.now.has(e.pointerId)) {
      rd.now.set(e.pointerId, [e.clientX, e.clientY]);
      const ids = [...rd.from.keys()].filter((id) => rd.now.has(id));
      const mid = (m: Map<number, number[]>) => ids.reduce((acc, id) => [acc[0] + m.get(id)![0] / ids.length, acc[1] + m.get(id)![1] / ids.length], [0, 0]);
      const [a, b] = [mid(rd.from), mid(rd.now)];
      let turn = 0;
      if (ids.length >= 2) {
        const ang = (m: Map<number, number[]>) => { const p = m.get(ids[0])!, q = m.get(ids[1])!; return (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI; };
        turn = ang(rd.now) - ang(rd.from);
      }
      rulerRaw.current = rd.raw + turn;
      setRuler({ x: rd.base.x + (b[0] - a[0]) / scale, y: rd.base.y + (b[1] - a[1]) / scale, angle: snapAngle(rulerRaw.current) });
      return;
    }
    const tn = turning.current;
    if (tn && mine(tn)) {
      const [x, y] = at(e);
      tn.deg = snapAngle(((Math.atan2(y - tn.cy, x - tn.cx) - tn.a0) * 180) / Math.PI);
      if (!dragging) setDragging(true);
      schedule();
      return;
    }
    if (rs && mine(rs) && box) {
      const [x, y] = at(e);
      // along the box's diagonal; at least a fifth, at most 5×, and still on the page
      const k = ((x - rs.ox) * rs.vx + (y - rs.oy) * rs.vy) / (rs.vx * rs.vx + rs.vy * rs.vy);
      rs.k = Math.min(Math.max(0.2, k), 5, box.w > 0 ? (SKETCH_WIDTH - rs.ox) / box.w : 5);
      if (!dragging) setDragging(true);
      growIfNear(rs.oy + box.h * rs.k);
      schedule();
      return;
    }
    if (!mine(l) && !mine(er) && !mine(lz) && !mine(mv)) {
      // hovering (mouse, trackpad or a hovering Pencil): a ring where the nib or the eraser would land
      if ((e.pointerType === "pen" || e.pointerType === "mouse") && e.buttons === 0) showHover(e); else hideHover();
      // and show that the selection can be grabbed
      if (tool === "lasso" && sel.size) { const [x, y] = at(e); const over = inBox(x, y) || onHandle(x, y) || onTurn(x, y); if (over !== overSel) setOverSel(over); }
      return;
    }
    if (mv && box) {
      const [x, y] = at(e);
      // keep the selection on the page
      mv.dx = Math.min(Math.max(x - mv.x, -box.x), SKETCH_WIDTH - box.x - box.w);
      mv.dy = Math.max(y - mv.y, -box.y);
      if (!dragging && (mv.dx || mv.dy)) setDragging(true);
      growIfNear(box.y + box.h + mv.dy);
      schedule();
      return;
    }
    const evs = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const ev of evs.length ? evs : [e.nativeEvent]) {
      const [x, y] = at(ev);
      if (er) { er.queue.push([x, y]); continue; }
      if (lz) { const q = lz.points[lz.points.length - 1]; if (Math.hypot(x - q[0], y - q[1]) >= 6) lz.points.push([x, y]); continue; }
      addPoint(l!, x, y, ev.pressure, ev.timeStamp);
      watchHold(l!, ev.clientX, ev.clientY);
    }
    if (l) {
      const st = stats.current;
      st.events++;
      if (e.pointerType === "pen") { const t = tiltOf(e.nativeEvent); if (t > 0 || st.tilt < 0) st.tilt = t > 0 ? t : st.tilt; }
      st.readings += evs.length || 1;
      // a short tail where the pen is about to be, redrawn each frame
      const pred = e.nativeEvent.getPredictedEvents?.() ?? [];
      if (pred.length) st.predicted++;
      l.ahead = l.shape || l.edge != null ? [] : pred.slice(0, PREDICT).map((p) => { const [x, y] = at(p); return [x, y, l.sim ? 0.5 : l.pressure] as InkPoint; });
      growIfNear(l.points[l.points.length - 1][1]);
    }
    schedule();
  }

  function onUp(e: RPointerEvent<SVGSVGElement>) {
    const tt = textTap.current;
    if (tt && tt.id === e.pointerId) {
      textTap.current = null;
      if (e.type === "pointerup" && Math.hypot(e.clientX - tt.cx, e.clientY - tt.cy) < 10 && e.timeStamp - tt.at < 500) { const [tx, ty] = at(e); startText(tx, ty); }
      return;
    }
    const rd = rulerDrag.current;
    if (rd && rd.now.has(e.pointerId)) {
      rd.now.delete(e.pointerId);
      if (!rd.now.size) { rulerDrag.current = null; return; }
      // the fingers left go on from here
      rd.from = new Map(rd.now); rd.base = rulerRef.current ?? rd.base; rd.raw = rulerRaw.current;
      return;
    }
    const lz = lassoing.current, mv = moving.current;
    rect.current = null;
    if (lz && lz.id === e.pointerId) {
      lassoing.current = null;
      loopEl.current?.setAttribute("points", "");
      setSel(new Set(strokes.filter((s) => inLasso(s.d, lz.points))));
      return;
    }
    const tn = turning.current;
    if (tn && tn.id === e.pointerId) {
      turning.current = null;
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      liftG.current?.setAttribute("transform", "");
      setDragging(false);
      if (Math.abs(tn.deg) < 0.5) return;
      const turned = new Set<Stroke>();
      change(strokes.map((s) => { if (!sel.has(s)) return s; const m = rotateStroke(s, tn.cx, tn.cy, tn.deg); turned.add(m); return m; }));
      setSel(turned);
      return;
    }
    const rs = resizing.current;
    if (rs && rs.id === e.pointerId) {
      resizing.current = null;
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      liftG.current?.setAttribute("transform", "");
      setDragging(false);
      if (Math.abs(rs.k - 1) < 0.01) return;
      const scaled = new Set<Stroke>();
      change(strokes.map((s) => { if (!sel.has(s)) return s; const m = scaleStroke(s, rs.ox, rs.oy, rs.k); scaled.add(m); return m; }));
      setSel(scaled);
      return;
    }
    if (mv && mv.id === e.pointerId) {
      moving.current = null;
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      liftG.current?.setAttribute("transform", "");
      setDragging(false);
      if (!mv.dx && !mv.dy) return;
      const moved = new Set<Stroke>();
      change(strokes.map((s) => { if (!sel.has(s)) return s; const m = moveStroke(s, mv.dx, mv.dy); moved.add(m); return m; }));
      setSel(moved);
      return;
    }
    const er = erasing.current;
    if (er && er.id === e.pointerId) {
      eraseQueued();
      erasing.current = null;
      if (er.now !== er.before) change(er.now, er.before);
      return;
    }
    const l = live.current;
    if (!l || l.id !== e.pointerId) return;
    live.current = null;
    clearTimeout(l.hold);
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    if (e.type === "pointercancel" && l.points.length < 3) { livePath.current?.setAttribute("d", ""); clearPieces(); return; }
    const [x, y] = at(e);
    if (!l.shape) addPoint(l, x, y, 0, e.timeStamp, true);
    if (l.shape) l.points = shapePoints(l.shape, l.sim ? 0.5 : l.pressure) as InkPoint[];
    const d = renderInk(l.points, l.brush, l.size, l.sim, true, l.steady, l.thinning);
    if (!d) { livePath.current?.setAttribute("d", ""); clearPieces(); return; }
    // the live path and pieces are cleared once the finished stroke is on screen (no flicker in between)
    const usual = thinningFor(l.brush, l.sim);
    const ink: StrokeInk = { brush: l.brush, size: l.size, sl: l.steady.streamline, ...(l.thinning !== usual ? { th: l.thinning } : {}), ...(l.sim ? { sim: true } : {}), ...(l.soft ? { soft: true } : {}), pts: l.points.map(([px, py, pp]) => [r1(px), r1(py), Math.round(pp * 100) / 100]) };
    change([...strokes, l.brush === "highlighter" ? { d, fill: l.color, opacity: HIGHLIGHT_OPACITY, ink } : { d, fill: l.color, ink }]);
  }

  useLayoutEffect(() => { if (!live.current) { livePath.current?.setAttribute("d", ""); clearPieces(); } }, [strokes]);
  useLayoutEffect(() => { const w = selBar.current?.offsetWidth ?? 0; if (w !== selBarW) setSelBarW(w); });

  // Pen readings: twice a second while it's shown
  useEffect(() => {
    if (!showStats) return;
    stats.current = newStats();
    const tick = setInterval(() => {
      const st = stats.current, secs = (performance.now() - st.since) / 1000;
      if (!st.events) return;
      setStatsText(`${Math.round(st.readings / secs)} readings/s · ${Math.round(st.events / secs)} events/s · ${(st.readings / st.events).toFixed(1)} per event · predicted ${st.predicted ? "yes" : "no"} · tilt ${st.tilt < 0 ? "none" : `${Math.round(st.tilt * 90)}°`} · frame ${(st.frameMs / Math.max(1, st.frames)).toFixed(2)} ms`);
      if (secs > 3) stats.current = newStats();
    }, 500);
    return () => clearInterval(tick);
  }, [showStats]);

  // ── leaving ──
  // text still being typed is taken in first: a tap on Done with the Pencil or a finger doesn't leave its field
  async function cancel() {
    commitText();
    if (dirty.current && !(await confirmAsk({ title: "Discard this drawing?", body: "What you drew since opening it isn't saved.", ok: "Discard" }))) return;
    dlg.current?.close();
  }
  async function done() {
    const strokes = commitText();
    if (!dirty.current) { dlg.current?.close(); return; }
    if (!strokes.length) {
      if (path && (await confirmAsk({ title: "Delete this sketch?", body: "The page is empty. Delete the sketch and take it out of the note?", ok: "Delete" }))) {
        deleteSketch(path, note);
        dlg.current?.close();
      } else if (!path) dlg.current?.close();
      return;
    }
    save(strokes);
    dlg.current?.close();
    uploadNow();
  }
  /** ⌘S: save and keep drawing (the app then sends it to the vault, src/state/sync.ts). */
  function saveHere() {
    const strokes = commitText();
    if (!dirty.current || !strokes.length) return;
    setPath(save(strokes));
    dirty.current = false;
  }
  /** Write the page; what another device drew on it since it was opened stays (`known`: the file as this sheet last read or wrote it). */
  const known = useRef(opened ? readFile(opened) : undefined);
  function save(strokes: Stroke[]): string {
    const s = { width: SKETCH_WIDTH, height: trimmedHeight(strokes, 240, 40, paperRow(paper)), strokes, paper };
    const at = saveSketch(s, { path, note, base: known.current });
    known.current = serializeSketch(s);
    return at;
  }
  async function remove() {
    if (!path || !(await confirmAsk({ title: "Delete this sketch?", body: "It's taken out of the note and deleted from the vault. You can undo for a few seconds after.", ok: "Delete" }))) return;
    deleteSketch(path, note);
    dlg.current?.close();
  }

  // ⌘Z / ⇧⌘Z on the Mac, ⌘S saves; Delete removes the selection
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const cmd = e.metaKey || e.ctrlKey, key = e.key.toLowerCase();
      if (cmd && key === "s" && !e.shiftKey && !e.altKey) { saveHere(); return; }
      if ((e.target as Element | null)?.closest?.("textarea, input")) return; // typing
      if ((e.key === "Backspace" || e.key === "Delete") && sel.size) { e.preventDefault(); deleteSelected(); return; }
      if (cmd && (key === "c" || key === "x") && sel.size) { e.preventDefault(); copySelected(key === "x"); return; }
      if (cmd && key === "d" && sel.size) { e.preventDefault(); duplicateSelected(); return; }
      if ((e.metaKey || e.ctrlKey) && (e.key === "=" || e.key === "+" || e.key === "-" || e.key === "0")) {
        e.preventDefault();
        zoomStep(e.key === "0" ? 0 : e.key === "-" ? -1 : 1);
        return;
      }
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
      e.preventDefault();
      if (e.shiftKey) redo(); else undo();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  const ink = (s: Stroke, i: number) => s.image ? <ImageItem key={i} s={s} /> : s.text ? <TextItem key={i} s={s} hidden={editing?.replacing === s} /> : <path key={i} d={s.d} fill={s.fill === INK ? "currentColor" : s.fill} fillOpacity={s.opacity} mask={s.ink?.brush === "pencil" ? (s.ink.soft ? "url(#kp-sheet-grain-soft)" : "url(#kp-sheet-grain)") : undefined} />;
  const drawn = useMemo(() => layered(strokes.filter((s) => !sel.has(s))).map(ink), [strokes, sel, editing]);
  const lifted = useMemo(() => layered(selected).map(ink), [selected]);
  const notOurs = !!opened && !initial;

  // the iPhone (and any narrow window): one row of tools, colour/size and the rest in panels under it
  const compact = useNarrow();
  const [panel, setPanel] = useState<"style" | "more" | null>(null);
  const [panelAt, setPanelAt] = useState({ top: 0, left: 0 });
  const panelEl = useRef<HTMLDivElement>(null);
  const openPanel = (which: "style" | "more", e: { currentTarget: HTMLElement }) => {
    if (panel === which) { setPanel(null); return; }
    const r = e.currentTarget.getBoundingClientRect(), w = Math.min(320, innerWidth - 16);
    setPanelAt({ top: r.bottom + 8, left: Math.min(Math.max(8, r.right - w + 8), innerWidth - w - 8) });
    setPanel(which);
  };
  useEffect(() => { if (!compact) setPanel(null); }, [compact]);
  useEffect(() => {
    if (!panel) return;
    // a tap outside closes it (and still draws: nothing is stopped); not a tap on its own button, which toggles it
    const off = (e: Event) => {
      const t = e.target as Element;
      if (panelEl.current?.contains(t) || t.closest?.('[aria-expanded="true"]') || t.closest?.(".paper-panel")) return;
      setPanel(null);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector(".paper-panel:not(.tool-panel)")) { e.stopPropagation(); e.preventDefault(); setPanel(null); } };
    document.addEventListener("pointerdown", off);
    document.addEventListener("keydown", esc, true);
    return () => { document.removeEventListener("pointerdown", off); document.removeEventListener("keydown", esc, true); };
  }, [panel]);

  const toolGroup = (
    <div className="tool-group" role="group" aria-label="Tool">
      {([["ballpoint", "Ballpoint: even lines, for writing", IconSketch], ["fountain", "Fountain pen: follows the pressure", IconFountain], ["pencil", "Pencil: graphite, follows the pressure", IconPencil], ["highlighter", "Highlighter", IconHighlighter],
        ["eraser", eraserPart ? "Eraser: part of a stroke (tap again for whole strokes)" : "Eraser: whole strokes (tap again for part of a stroke)", IconEraser],
        ["lasso", "Lasso: select strokes to move, resize or recolour", IconLasso], ["text", "Text: tap the page to type", IconText]] as const).map(([t, label, Icon]) => (
        <button key={t} type="button" className="tool" aria-pressed={tool === t} aria-label={t === "eraser" ? `Eraser, ${eraserPart ? "part of a stroke" : "whole strokes"}` : label.split(":")[0]} title={label} onClick={() => pick(t)}>
          <Icon />
          {t === "eraser" && eraserPart && <span className="tool-badge" aria-hidden="true" />}
        </button>
      ))}
    </div>
  );
  const colourGroup = (
    <div className="tool-group" role="group" aria-label="Colour">
        {PEN_COLORS.map((c) => (
          <button key={c} type="button" className="tool" aria-pressed={inks(tool) && color === c} aria-label={COLOR_NAMES[c]} title={COLOR_NAMES[c]}
            disabled={!inks(tool)} onClick={() => setColor(c)}>
            <span className={`ink-dot${c === INK ? " ink" : ""}`} style={c === INK ? undefined : { background: c }} />
          </button>
        ))}
        {pinned.map((c) => (
          <button key={c} type="button" className="tool" aria-pressed={inks(tool) && color.toLowerCase() === c} aria-label={`Pinned colour ${c}`} title="Pinned colour (tap again to unpin)"
            disabled={!inks(tool)} onClick={() => tapPinned(c)}>
            <span className="ink-dot" style={{ background: c }} />
          </button>
        ))}
        {/* any colour: the system's picker; what was picked stays on this swatch */}
        <span className={`tool color-pick${!inks(tool) ? " off" : ""}${inks(tool) && !!custom && color === custom ? " on" : ""}`} title="Any colour">
          <span className={`ink-dot${custom ? "" : " rainbow"}`} style={custom ? { background: custom } : undefined} />
          <ColorInput label="Any colour" disabled={!inks(tool)} value={custom ?? "#7b4fd0"}
            onOpen={() => { if (custom) setColor(custom); }}
            onPick={(v, done) => { setCustom(v); setColor(v); if (done) offerPin(v); }} />
        </span>
    </div>
  );
  const sizeGroup = (
    <div className="tool-group" role="group" aria-label="Size">
        {[0, 1, 2].map((i) => (
          <button key={i} type="button" className="tool" aria-pressed={sized && sizeIx === i} aria-label={["Fine", "Medium", "Thick"][i]} title={["Fine", "Medium", "Thick"][i]}
            disabled={!sized} onClick={() => { if (isBrush(tool)) setSizes((z) => ({ ...z, [tool]: i })); else if (tool === "text") setTextSize(i); else setEraserSize(i); }}>
            {tool === "text"
              ? <span className="size-text" style={{ fontSize: 11 + i * 5 }}>A</span>
              : <span className={`size-dot${tool === "highlighter" ? " marker" : tool === "eraser" ? " ring" : ""}`}
                style={tool === "highlighter" ? { height: 5 + i * 4 } : { width: 4 + i * 4, height: 4 + i * 4 }} />}
          </button>
        ))}
    </div>
  );
  const historyGroup = (
    <div className="tool-group" role="group" aria-label="History">
      <button type="button" className="tool" onClick={undo} disabled={!hist.current.undo.length} aria-label="Undo" title="Undo (⌘Z)"><IconUndo /></button>
      <button type="button" className="tool" onClick={redo} disabled={!hist.current.redo.length} aria-label="Redo" title="Redo (⇧⌘Z)"><IconRedo /></button>
    </div>
  );
  const optionsGroup = (
    <div className="tool-group" role="group" aria-label="Options">
      <button type="button" className="tool" aria-pressed={finger} onClick={() => setFinger((f) => !f)}
        aria-label="Draw with a finger" title={finger ? "Fingers draw (tap so only the Pencil draws)" : "Only the Pencil draws; fingers scroll"}><IconHand /></button>
      <button type="button" className="tool" aria-pressed={!!ruler} aria-label="Ruler" title={ruler ? "Put the ruler away" : "Ruler: move it with a finger, turn it with two; draw along its edge"}
        onClick={() => {
          setPanel(null);
          if (ruler) { setRuler(null); return; }
          const el = scroller.current, page = surface.current;
          if (!el || !page) return;
          const r = el.getBoundingClientRect(), pr = page.getBoundingClientRect();
          rulerRaw.current = 0;
          setRuler({ x: (r.left + r.width / 2 - pr.left) / scale, y: (r.top + r.height / 2 - pr.top) / scale, angle: 0 });
        }}><IconRuler /></button>
      <button type="button" className="tool" aria-label="Add an image" title="Add an image (or paste or drop one)" onClick={() => { setPanel(null); imageInput.current?.click(); }}><IconImage /></button>
      <input ref={imageInput} type="file" accept="image/*" hidden onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (f) void addImage(f); }} />
      <PaperPicker paper={paper} onChange={(p) => { setPaper(p); dirty.current = true; }} />
      {path && <button type="button" className="tool danger" onClick={() => { setPanel(null); void remove(); }} aria-label="Delete sketch" title="Delete sketch"><IconTrash /></button>}
    </div>
  );

  return (
    <dialog ref={dlg} className="sketch-dlg" aria-label={path ? "Sketch" : "New sketch"} onClose={onClose}
      onCancel={(e) => { e.preventDefault(); if (editRef.current) commitText(); else if (sel.size) setSel(new Set()); else void cancel(); }}>
      <header className="sketch-bar">
        <button type="button" className="btn ghost sm" onClick={() => void cancel()}>Cancel</button>
        {compact && !notOurs ? historyGroup : <h2 className="sketch-title"><IconSketch width={18} height={18} /> {path ? "Sketch" : "New sketch"}</h2>}
        <button type="button" className="btn primary sm" onClick={() => void done()} disabled={notOurs}>Done</button>
      </header>

      {notOurs ? (
        <div className="card empty sketch-note"><p className="muted">This drawing wasn't made in Knowledge Hub, so it can only be shown, not drawn on.</p></div>
      ) : (
        <>
          {compact ? (
            /* the iPhone: one row whose tools scroll sideways (undo / redo are in the header); colour and size in one panel,
               the rest (finger, ruler, image, paper, delete) in another, outside the row (its edge fade would mask it) */
            <>
            {panel && (
              <div ref={panelEl} className="paper-panel tool-panel" role="group" aria-label={panel === "style" ? "Colour and size" : "More"} style={panelAt}>
                {panel === "style" ? <>{inks(tool) && colourGroup}{sized && sizeGroup}</> : optionsGroup}
              </div>
            )}
            <div className="sketch-tools compact" role="toolbar" aria-label="Drawing tools">
              {/* the tools scroll sideways; colour/size and More stay in reach on the right */}
              <div className="tool-scroll">{toolGroup}</div>
              <div className="tool-group" role="group" aria-label="Colour, size and more">
                <button type="button" className="tool" aria-expanded={panel === "style"} disabled={!inks(tool) && !sized}
                  aria-label="Colour and size" title="Colour and size" onClick={(e) => openPanel("style", e)}>
                  <span className={`size-dot${tool === "highlighter" ? " marker" : tool === "eraser" ? " ring" : ""}`}
                    style={{ ...(tool === "highlighter" ? { height: 5 + sizeIx * 4 } : { width: 8 + sizeIx * 5, height: 8 + sizeIx * 5 }), color: inks(tool) ? (color === INK ? "var(--ink)" : color) : undefined }} />
                </button>
                <button type="button" className="tool" aria-expanded={panel === "more"} aria-label="More" title="More" onClick={(e) => openPanel("more", e)}><IconMore /></button>
              </div>
            </div>
            </>
          ) : (
            <div className="sketch-tools" role="toolbar" aria-label="Drawing tools">
              {toolGroup}
              {/* every group stays put (dimmed when it doesn't apply), so the page never shifts under the Pencil */}
              {colourGroup}
              {sizeGroup}
              {historyGroup}
              {optionsGroup}
            </div>
          )}

          <div className="sketch-scroll" ref={scroller}
            onDragOver={(e) => { if ([...e.dataTransfer.items].some((i) => i.type.startsWith("image/"))) e.preventDefault(); }}
            onDrop={(e) => { const f = [...e.dataTransfer.files].find((x) => x.type.startsWith("image/")); if (f) { e.preventDefault(); void addImage(f); } }}>
            <div className="sketch-page" style={zoom > 1 && base > 0 ? { width: base * zoom, maxWidth: "none" } : undefined}>
              {/* the text field: always here (hidden), so a tap can focus it at once and bring up the keyboard */}
              <textarea ref={textEl} className={`sketch-text-edit${editing ? " on" : ""}`} aria-label="Text" dir="auto" spellCheck autoCapitalize="sentences" rows={1}
                style={editing ? {
                  left: editing.x * scale, top: editing.y * scale, fontSize: editing.size * scale,
                  color: editing.color === INK ? "var(--ink)" : editing.color,
                } : undefined}
                onInput={fitText} onBlur={commitText}
                onKeyDown={(e) => {
                  if (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey))) { e.preventDefault(); e.stopPropagation(); commitText(); }
                }} />
              <svg ref={surface} className={`sketch-surface${finger ? " finger" : ""}${tool === "lasso" ? " lasso" : ""}${overSel || moving.current ? " grab" : ""}`}
                viewBox={`0 0 ${SKETCH_WIDTH} ${height}`}
                style={{ height: height * scale }} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onPointerLeave={hideHover}>
                {paper && <g dangerouslySetInnerHTML={{ __html: paperMarkup(paper, SKETCH_WIDTH, height, "kp-sheet-paper") }} />}
                <g dangerouslySetInnerHTML={{ __html: grainMarkup("kp-sheet-grain", SKETCH_WIDTH, height) + grainMarkup("kp-sheet-grain-soft", SKETCH_WIDTH, height, true) }} />
                {drawn}
                {box && (
                  <g ref={liftG}>
                    <rect className="sel-box" x={box.x - SEL_PAD} y={box.y - SEL_PAD} width={box.w + SEL_PAD * 2} height={box.h + SEL_PAD * 2} rx={10} />
                    {lifted}
                    {handleAt && <circle className="sel-handle" cx={handleAt[0]} cy={handleAt[1]} r={9 / scale} />}
                    {turnAt && box && <>
                      <line className="sel-turn-line" x1={turnAt[0]} y1={box.y + box.h + SEL_PAD} x2={turnAt[0]} y2={turnAt[1] - 9 / scale} />
                      <circle className="sel-handle turn" cx={turnAt[0]} cy={turnAt[1]} r={9 / scale} />
                    </>}
                  </g>
                )}
                {ruler && <RulerMark ruler={ruler} />}
                <polygon ref={loopEl} className="lasso-loop" points="" />
                <g ref={frozenG} />
                <circle ref={hoverEl} className="hover-ring" cx="0" cy="0" r="0" style={{ visibility: "hidden" }} />
                <path ref={livePath} d="" />
              </svg>
              {box && !dragging && (
                <div ref={selBar} className="sel-actions" style={{
                  left: Math.max(4, Math.min((box.x + box.w / 2) * scale - selBarW / 2, SKETCH_WIDTH * scale - selBarW - 4)),
                  top: Math.max(4, (box.y - SEL_PAD) * scale - 52),
                }}>
                  <span className="small" title="Drag to move; the corner handle resizes, the one below turns">{selected.length} selected</span>
                  {selected.some((k) => k.opacity == null) && PEN_COLORS.map((c) => (
                    <button key={c} type="button" className="tool" aria-label={`Make them ${COLOR_NAMES[c].toLowerCase()}`} title={COLOR_NAMES[c]} onClick={() => recolorSelected(c)}>
                      <span className={`ink-dot sm${c === INK ? " ink" : ""}`} style={c === INK ? undefined : { background: c }} />
                    </button>
                  ))}
                  {selected.some((k) => k.opacity == null) && pinned.map((c) => (
                    <button key={c} type="button" className="tool" aria-label={`Make them ${c}`} title="Pinned colour" onClick={() => recolorSelected(c)}>
                      <span className="ink-dot sm" style={{ background: c }} />
                    </button>
                  ))}
                  {selected.some((k) => k.opacity == null) && (
                    <span className="tool color-pick" title="Any colour">
                      <span className={`ink-dot sm${custom ? "" : " rainbow"}`} style={custom ? { background: custom } : undefined} />
                      <ColorInput label="Make them any colour" value={custom ?? "#7b4fd0"}
                        onPick={(v, done) => { if (!done) return; setCustom(v); recolorSelected(v); offerPin(v); }} />
                    </span>
                  )}
                  {!locked && selected.some((k) => !k.image && !k.text && k.opacity == null) && (
                    <button type="button" className="btn ghost sm sel-to-text" onClick={() => void selectionToText()} disabled={reading} title="Turn the handwriting into text (Claude, from this device)">
                      {reading ? "Reading…" : "To text"}
                    </button>
                  )}
                  <button type="button" className="tool" onClick={() => copySelected()} aria-label="Copy" title="Copy (⌘C)"><IconCopy /></button>
                  <button type="button" className="tool" onClick={duplicateSelected} aria-label="Duplicate" title="Duplicate (⌘D)"><IconDuplicate /></button>
                  <button type="button" className="tool danger" onClick={deleteSelected} aria-label="Delete the selected strokes" title="Delete (⌫)"><IconTrash /></button>
                </div>
              )}
            </div>
            {showStats && <p className="pen-stats small" aria-live="off">{statsText || "Draw to see the pen's readings."}</p>}
          </div>
            <div className="sketch-foot">
              <button type="button" className="btn ghost sm" onClick={() => setHeight((h) => h + GROW_BY)}>More room</button>
              {clipCount > 0 && <button type="button" className="btn ghost sm" onClick={paste} title="Paste what the lasso copied (⌘V)">Paste</button>}
              <div className="seg zoom-seg" role="group" aria-label="Zoom">
                <button type="button" onClick={() => zoomStep(-1)} disabled={zoom <= ZOOM_MIN} aria-label="Zoom out" title="Zoom out (⌘−)">−</button>
                <button type="button" onClick={() => zoomStep(0)} aria-label="Actual size" title="Back to 100% (⌘0); two fingers pinch">{Math.round(zoom * 100)}%</button>
                <button type="button" onClick={() => zoomStep(1)} disabled={zoom >= ZOOM_MAX} aria-label="Zoom in" title="Zoom in (⌘+)">+</button>
              </div>
              <div className="seg" role="group" aria-label="How steady the Pencil's line is" title="Steadier: smoother edges, a little further behind the pen">
                {(["less", "normal", "more"] as const).map((v) => (
                  <button key={v} type="button" aria-pressed={steady === v} onClick={() => { setSteady(v); localStorage.setItem(STEADY_KEY, v); }}>
                    {v === "less" ? "Steady: less" : v === "normal" ? "Normal" : "More"}
                  </button>
                ))}
              </div>
              <div className="seg" role="group" aria-label={`How much the Pencil's pressure changes the ${isPen(tool) ? tool : "pen"}'s width`}
                title={isPen(tool) ? `For the ${tool === "fountain" ? "fountain pen" : tool}. Off: an even line; strong: pressing harder draws much wider` : "Pick a pen to set its pressure"}>
                {PRESSURE_LEVELS.map((v) => (
                  <button key={v} type="button" aria-pressed={isPen(tool) && pressure === v} disabled={!isPen(tool)} onClick={() => setPressure(v)}>
                    {v === "off" ? "Pressure: off" : v === "normal" ? "Normal" : "Strong"}
                  </button>
                ))}
              </div>
              <button type="button" className="btn ghost sm" aria-pressed={showStats}
                onClick={() => setShowStats((v) => { localStorage.setItem(STATS_KEY, v ? "0" : "1"); setStatsText(""); return !v; })}>Pen readings</button>
              <span className="muted small">{tool === "text" ? "Tap the page to type; tap a text to change it." : tool === "lasso" ? "Draw a loop around strokes, then drag them. Tap outside to let go." : finger ? "Fingers draw. Tap the hand so only the Pencil does." : "The Pencil draws; fingers scroll."}</span>
            </div>
        </>
      )}
    </dialog>
  );
}

const PAPER_NAMES: Record<PaperKind | "plain", string> = { plain: "Plain", lined: "Lined", grid: "Grid", dots: "Dots", staff: "Music" };
const GAP_NAMES = ["Narrow", "Medium", "Wide"];
const gapIxOf = (p?: Paper) => (p ? Math.max(0, PAPER_GAPS[p.kind].indexOf(p.gap)) : 1);
/** "lined paper (medium)", for the default's toast */
const paperName = (p?: Paper) => (p ? `${PAPER_NAMES[p.kind].toLowerCase()} paper (${GAP_NAMES[gapIxOf(p)].toLowerCase()})` : "plain paper");

/** The paper button and its panel: the kind, the spacing, and making it the default for new sketches. */
function PaperPicker({ paper, onChange }: { paper?: Paper; onChange: (p?: Paper) => void }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState({ top: 0, left: 0 });
  const ref = useRef<HTMLDivElement>(null);
  const def = sketchPaperOf(useSettings());
  // fixed under the button, kept on the screen (the toolbar wraps on the iPhone)
  const toggle = (e: { currentTarget: HTMLElement }) => {
    const r = e.currentTarget.getBoundingClientRect(), w = Math.min(288, innerWidth - 16);
    setAt({ top: r.bottom + 8, left: Math.min(Math.max(8, r.right - w + 8), innerWidth - w - 8) });
    setOpen((o) => !o);
  };
  useEffect(() => {
    if (!open) return;
    const off = (e: Event) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); setOpen(false); } };
    document.addEventListener("pointerdown", off);
    document.addEventListener("keydown", esc, true);
    return () => { document.removeEventListener("pointerdown", off); document.removeEventListener("keydown", esc, true); };
  }, [open]);
  const gapIx = gapIxOf(paper);
  return (
    <div className="paper-pick" ref={ref}>
      <button type="button" className="tool" aria-expanded={open} aria-label="Paper" title="Paper" onClick={toggle}><IconPaper /></button>
      {open && (
        <div className="paper-panel" role="group" aria-label="Paper" style={at}>
          <div className="paper-kinds">
            {(["plain", ...PAPER_KINDS] as const).map((k) => (
              <button key={k} type="button" className="paper-kind" aria-pressed={(paper?.kind ?? "plain") === k}
                onClick={() => onChange(k === "plain" ? undefined : { kind: k, gap: PAPER_GAPS[k][gapIx] })}>
                <span className={`paper-swatch ${k}`} aria-hidden="true" />
                {PAPER_NAMES[k]}
              </button>
            ))}
          </div>
          <div className="seg" role="group" aria-label="Spacing">
            {GAP_NAMES.map((n, i) => (
              <button key={n} type="button" aria-pressed={!!paper && gapIx === i} disabled={!paper}
                onClick={() => paper && onChange({ kind: paper.kind, gap: PAPER_GAPS[paper.kind][i] })}>{n}</button>
            ))}
          </div>
          {samePaper(paper, def)
            ? <p className="muted small">New sketches start on this paper.</p>
            : <button type="button" className="btn ghost sm" onClick={() => setSketchPaper(paper, paperName(paper))}>Make this the default</button>}
        </div>
      )}
    </div>
  );
}

/** The ruler on the page: a translucent straightedge with a mark every 10 units, longer every 50, and its angle. */
function RulerMark({ ruler }: { ruler: Ruler }) {
  const ticks = useMemo(() => {
    const out: string[] = [];
    for (let u = -RULER_LEN / 2 + 10; u < RULER_LEN / 2; u += 10) {
      const l = Math.round(u) % 50 === 0 ? 16 : 8;
      out.push(`M${u},${-RULER_W / 2}v${l}M${u},${RULER_W / 2}v${-l}`);
    }
    return out.join("");
  }, []);
  const a = Math.round(((ruler.angle % 360) + 360) % 360);
  return (
    <g className="ruler" transform={`translate(${ruler.x} ${ruler.y}) rotate(${ruler.angle})`}>
      <rect className="ruler-body" x={-RULER_LEN / 2} y={-RULER_W / 2} width={RULER_LEN} height={RULER_W} rx={8} />
      <path className="ruler-ticks" d={ticks} />
      <text className="ruler-angle" x={0} y={7} textAnchor="middle">{a > 180 ? a - 360 : a}°</text>
    </g>
  );
}

/** The system's colour picker, laid over a swatch: `onPick(colour, false)` while choosing (the input event),
    `onPick(colour, true)` when it closes on a colour (the native change event; React's onChange is the input
    event, which would make one undo step per drag in the picker). */
function ColorInput({ label, value, disabled, onPick, onOpen }: { label: string; value: string; disabled?: boolean; onPick: (v: string, done: boolean) => void; onOpen?: () => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const pick = useRef(onPick);
  pick.current = onPick;
  useEffect(() => {
    const el = ref.current!;
    const ok = (v: string) => /^#[0-9a-f]{6}$/i.test(v);
    const input = () => { if (ok(el.value)) pick.current(el.value, false); };
    const change = () => { if (ok(el.value)) pick.current(el.value, true); };
    el.addEventListener("input", input);
    el.addEventListener("change", change);
    return () => { el.removeEventListener("input", input); el.removeEventListener("change", change); };
  }, []);
  return <input ref={ref} type="color" aria-label={label} disabled={disabled} defaultValue={value} onClick={onOpen} />;
}

/** A text box on the page (hidden while it's being edited). */
function TextItem({ s, hidden }: { s: Stroke; hidden?: boolean }) {
  const L = textLayout(s);
  if (!L || !s.text) return null;
  return (
    <text fill={s.fill === INK ? "currentColor" : s.fill} fontSize={s.text.size} fontFamily={TEXT_FONT}
      direction={s.text.rtl ? "rtl" : undefined} opacity={hidden ? 0 : undefined} className="sketch-text">
      {L.lines.map((l, i) => <tspan key={i} x={L.x} y={l.y}>{l.text}</tspan>)}
    </text>
  );
}

/** An image on the page (its box is its stroke's `d`). */
function ImageItem({ s }: { s: Stroke }) {
  const b = boundsOf([s]);
  if (!s.image || !b) return null;
  return <image href={s.image.href} x={b.x} y={b.y} width={b.w} height={b.h} preserveAspectRatio="none" />;
}
