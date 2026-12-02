/* Sketches: drawings made with the Apple Pencil (or a finger or mouse), kept in the vault as plain SVG
   files under Sketches/ and embedded in a note with ![[Sketch 2026-11-23 14.05.12.svg]], which Obsidian
   shows as an image too. Free of DOM and Node APIs, like vault.ts.

   The file is written one stroke per line, so a sync can merge strokes added on two devices:
     <svg xmlns="http://www.w3.org/2000/svg" data-sketch="knowledge-path" viewBox="0 0 1000 640" width="1000" height="640">
     <path fill="#FFD60A" fill-opacity="0.35" d="M…Z"/>     highlighter strokes first, so they sit under the ink
     <path fill="#1C1C1E" d="M…Z"/>                          each stroke is a filled outline (its width follows the pressure)
     </svg>
   Coordinates are in a 1000-unit-wide space whatever the screen; the height grows with the drawing.

   Paper (optional): `data-paper="lined|grid|dots"` and `data-gap="34"` on the <svg>, and one line after it with a
   <pattern> (only <line> / <circle>, never <path>, which would read as a stroke) filling a <rect>, so Obsidian shows
   the paper too. No attribute: plain paper, as every sketch before paper was.

   The points (PLAN.md §18, milestone 80): a stroke drawn since keeps what it was drawn from, so it can be cut by
   the partial eraser and drawn again: `data-pts` (each point's x and y in tenths of a unit and its pressure in
   %, as integers, the first absolute and the rest the change from the one before), `data-brush`, `data-size`,
   `data-sl` (perfect-freehand's streamline), `data-th` (its thinning: how much pressure narrowed the line; none
   = the brush's usual) and `data-sim="1"` (pressure made up: a finger or the mouse).
   Obsidian ignores data- attributes; a stroke without them is drawn as stored and erased whole.

   Text boxes (milestone 86) are strokes too: `d` is the box (`boxPath`), so selecting, moving, resizing, recolouring,
   erasing and merging need nothing new. In the file:
     <text fill="#1C1C1E" data-d="M…Z" font-size="26" font-family="…"><tspan x="…" y="…">a line</tspan>…</text>
   (right-to-left text: `direction="rtl"`, x at the box's right edge: in an RTL text, the anchor's "start" is its
   right side; "end" would put the text's left side there).

   Images (milestone 88) the same way: `<image data-d="M…Z" x y width height preserveAspectRatio="none"
   href="data:image/jpeg;base64,…"/>`, made small on the device, so they sync as text and Obsidian shows them.
   Drawn first, under everything.

   What the handwriting says (milestone 89), when Claude has read it: `<desc data-reading="<ink key>">the text</desc>`
   (newlines as &#10;), right after the <svg>. The key is `inkKey` of the strokes it was read from, so a changed
   sketch is read again. Search finds a note by its sketches' readings. */

export const SKETCH_FOLDER = "Sketches";
export const SKETCH_WIDTH = 1000;
export const SKETCH_MARK = "knowledge-path";

/** The ink colours (stored as written). INK is shown in the theme's text colour, so it reads in dark mode. */
export const INK = "#1C1C1E";
export const PEN_COLORS = [INK, "#2A78D6", "#E34948", "#1BAF7A"] as const;
export const HIGHLIGHT = "#FFD60A";
export const HIGHLIGHT_OPACITY = 0.35;

export interface Stroke {
  d: string;
  fill: string;
  /** below 1: a highlighter stroke */
  opacity?: number;
  /** what it was drawn from (strokes drawn before milestone 80 have none) */
  ink?: StrokeInk;
  /** a text box (its box is `d`) */
  text?: StrokeText;
  /** an image (its box is `d`): a data URL */
  image?: { href: string };
}
const SAFE_IMG = /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;
/** An image as SVG. */
function imageMarkup(s: Stroke, withData: boolean): string {
  const b = boundsOf([s]);
  if (!s.image || !b || !SAFE_IMG.test(s.image.href)) return "";
  const r = (n: number) => Math.round(n * 10) / 10;
  return `<image${withData ? ` data-d="${s.d}"` : ""} x="${r(b.x)}" y="${r(b.y)}" width="${r(b.w)}" height="${r(b.h)}" preserveAspectRatio="none" href="${s.image.href}"/>`;
}

export interface StrokeText { body: string; size: number; rtl?: boolean }
/** the font, line height and first baseline (from the box's top, in font sizes) text boxes are set in */
export const TEXT_FONT = "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', sans-serif";
export const TEXT_LH = 1.25;
const TEXT_BASE = 0.975;

/** A box as path data: the outline every tool already understands. */
export const boxPath = (x0: number, y0: number, x1: number, y1: number) => `M${r1(x0)},${r1(y0)} L${r1(x1)},${r1(y0)} L${r1(x1)},${r1(y1)} L${r1(x0)},${r1(y1)} Z`;

const escXml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const unescXml = (s: string) => s.replace(/&#10;/g, "\n").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");

/** Where a text box's lines go: the anchor x (left, or right for RTL) and each line's baseline. */
export function textLayout(s: Stroke): { x: number; lines: { y: number; text: string }[] } | null {
  const t = s.text, b = boundsOf([s]);
  if (!t || !b) return null;
  return {
    x: t.rtl ? b.x + b.w : b.x,
    lines: t.body.split("\n").map((text, i) => ({ y: b.y + t.size * (TEXT_BASE + TEXT_LH * i), text })),
  };
}
/** A text box as SVG (`fill` already chosen: a colour, or currentColor inline). */
function textMarkup(s: Stroke, fill: string, withData: boolean): string {
  const L = textLayout(s);
  if (!L || !s.text) return "";
  const rtl = s.text.rtl ? ` direction="rtl"` : "";
  const r = (n: number) => Math.round(n * 10) / 10;
  const spans = L.lines.map((l) => `<tspan x="${r(L.x)}" y="${r(l.y)}">${escXml(l.text)}</tspan>`).join("");
  return `<text fill="${fill}"${withData ? ` data-d="${s.d}"` : ""} font-size="${r(s.text.size)}" font-family="${escXml(TEXT_FONT)}"${rtl}>${spans}</text>`;
}

export const BRUSH_NAMES = ["ballpoint", "fountain", "pencil", "highlighter"] as const;

/** A pencil stroke's graphite grain: a mask of two fine speckled patterns (6 and 7 units, so the repeat is 42)
    over the page. Written into a file that has pencil strokes, so Obsidian shows the grain too. */
export function grainMarkup(id: string, width: number, height: number, soft = false): string {
  const specks = (n: number, seed: number) => {
    let x = seed, out = "";
    const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 7; i++) out += `<rect x="${(rnd() * n).toFixed(1)}" y="${(rnd() * n).toFixed(1)}" width="1.1" height="1.1" fill="${i % 4 ? "#fff" : "#000"}"/>`;
    return out;
  };
  return `<defs><pattern id="${id}-a" patternUnits="userSpaceOnUse" width="6" height="6"><rect width="6" height="6" fill="#fff" fill-opacity="${soft ? ".34" : ".72"}"/>${specks(6, 11)}</pattern>`
    + `<pattern id="${id}-b" patternUnits="userSpaceOnUse" width="7" height="7">${specks(7, 29)}</pattern>`
    + `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${Math.round(width)}" height="${Math.round(height)}">`
    + `<rect width="${Math.round(width)}" height="${Math.round(height)}" fill="url(#${id}-a)"/><rect width="${Math.round(width)}" height="${Math.round(height)}" fill="url(#${id}-b)" opacity=".5"/></mask></defs>`;
}
export const isPencil = (k: { ink?: { brush: string } }) => k.ink?.brush === "pencil";
/** the grain a pencil stroke uses: the soft one for shading */
const grainOf = (k: Stroke, base: string) => (k.ink?.soft ? `${base}-soft` : base);
export interface StrokeInk {
  brush: (typeof BRUSH_NAMES)[number];
  size: number;
  /** perfect-freehand's streamline */
  sl: number;
  /** perfect-freehand's thinning, when it isn't the brush's usual (the pressure setting) */
  th?: number;
  /** pressure made up from the speed (a finger or the mouse) */
  sim?: boolean;
  /** a pencil laid on its side: a wide, soft shading stroke (a lighter grain) */
  soft?: boolean;
  /** [x, y, pressure] */
  pts: number[][];
}

/** Points as `data-pts`: tenths and %, integers, the first absolute and the rest as changes. */
export function encodePts(pts: number[][]): string {
  let px = 0, py = 0, pp = 0;
  return pts.map(([x, y, p = 0.5], i) => {
    const X = Math.round(x * 10), Y = Math.round(y * 10), P = Math.round(p * 100);
    const out = i ? `${X - px},${Y - py},${P - pp}` : `${X},${Y},${P}`;
    px = X; py = Y; pp = P;
    return out;
  }).join(" ");
}
const SAFE_PTS = /^-?\d+,-?\d+,-?\d+(?: -?\d+,-?\d+,-?\d+)*$/;
export function decodePts(text: string): number[][] | null {
  if (!SAFE_PTS.test(text)) return null;
  let X = 0, Y = 0, P = 0;
  return text.split(" ").map((t) => {
    const [a, b, c] = t.split(",").map(Number);
    X += a; Y += b; P += c;
    return [X / 10, Y / 10, P / 100];
  });
}

/** A stroke's ink from untrusted attributes, or undefined if anything is off. */
function inkFrom(tag: string): StrokeInk | undefined {
  const brush = attr(tag, "data-brush"), size = Number(attr(tag, "data-size")), sl = Number(attr(tag, "data-sl") ?? "0.3");
  const pts = decodePts(attr(tag, "data-pts") ?? "");
  if (!pts || !pts.length || !(BRUSH_NAMES as readonly string[]).includes(brush ?? "")) return undefined;
  if (!(size > 0 && size <= 200) || !(sl >= 0 && sl < 1)) return undefined;
  const thText = attr(tag, "data-th"), th = Number(thText);
  const thOk = thText != null && thText !== "" && th >= 0 && th < 1;
  return { brush: brush as StrokeInk["brush"], size, sl, ...(thOk ? { th } : {}), ...(attr(tag, "data-sim") === "1" ? { sim: true } : {}), ...(attr(tag, "data-soft") === "1" ? { soft: true } : {}), pts };
}
const inkAttrs = (k?: StrokeInk) =>
  k && (BRUSH_NAMES as readonly string[]).includes(k.brush) && k.size > 0 && k.pts.length
    ? ` data-brush="${k.brush}" data-size="${Math.round(k.size * 100) / 100}" data-sl="${Math.round(k.sl * 100) / 100}"${k.th != null && k.th >= 0 && k.th < 1 ? ` data-th="${Math.round(k.th * 100) / 100}"` : ""}${k.sim ? ` data-sim="1"` : ""}${k.soft ? ` data-soft="1"` : ""} data-pts="${encodePts(k.pts)}"`
    : "";

export type PaperKind = "lined" | "grid" | "dots" | "staff";
export interface Paper { kind: PaperKind; gap: number }
export const PAPER_KINDS: PaperKind[] = ["lined", "grid", "dots", "staff"];
/** narrow / medium / wide, in page units (1000 across) */
export const PAPER_GAPS: Record<PaperKind, readonly [number, number, number]> = { lined: [28, 34, 42], grid: [20, 25, 32], dots: [20, 25, 32], staff: [8, 10, 13] };
/** music staff: five lines `gap` apart, a staff every STAFF_ROWS gaps (two gaps of room above and below) */
export const STAFF_ROWS = 7;
/** one repeat of the paper: a row, a square, or a whole staff */
export const paperRow = (p?: Paper) => (!p ? 0 : p.kind === "staff" ? p.gap * STAFF_ROWS : p.gap);
/** the paper's colour in the file (Obsidian, other viewers): grey that reads on light and dark; the app colours it from the theme */
export const PAPER_INK = "#8E8E93";

export interface Sketch { width: number; height: number; strokes: Stroke[]; paper?: Paper; reading?: Reading }
/** what Claude read in the sketch, and the `inkKey` of the strokes it read */
export interface Reading { text: string; of: string }

/** A short key for a sketch's ink and text (not images): changes when anything written changes. */
export function inkKey(strokes: Stroke[]): string {
  let h = 0x811c9dc5;
  for (const s of strokes) {
    if (s.image) continue;
    const k = `${s.fill}|${s.d}|${s.text?.body ?? ""};`;
    for (let i = 0; i < k.length; i++) { h ^= k.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  }
  return h.toString(16).padStart(8, "0");
}
/** The words in a sketch file for search: its reading and its text boxes, found without parsing the rest. */
export function sketchWordsOf(svg: string): string {
  const typed = [...svg.matchAll(/<tspan\b[^>]*>([\s\S]*?)<\/tspan>/g)].map((m) => unescXml(m[1].replace(/<[^>]*>/g, "")));
  return [sketchReadingOf(svg), ...typed].filter((t) => t.trim()).join("\n");
}
/** A sketch file's reading, found without parsing the rest (for search). */
export function sketchReadingOf(svg: string): string {
  const m = /<desc\b[^>]*data-reading="[0-9a-f]*"[^>]*>([\s\S]*?)<\/desc>/.exec(svg);
  return m ? unescXml(m[1].replace(/<[^>]*>/g, "")) : "";
}

/** A paper from untrusted values (a file, settings): a known kind and a sane gap, else undefined (plain). */
export function toPaper(kind: unknown, gap: unknown): Paper | undefined {
  if (typeof kind !== "string" || !(PAPER_KINDS as string[]).includes(kind)) return undefined;
  const k = kind as PaperKind;
  const g = Number(gap);
  return { kind: k, gap: Number.isFinite(g) && g >= 8 && g <= 120 ? Math.round(g * 10) / 10 : PAPER_GAPS[k][1] };
}

export const samePaper = (a?: Paper, b?: Paper) => (a?.kind ?? "") === (b?.kind ?? "") && (!a || a.gap === b?.gap);

/** The paper as SVG: a pattern (its id given, so several sketches can share a page) and a rect it fills.
    Lines sit on multiples of the gap (rows for lined paper, the grid's lines and the dots' centres); a music
    staff's five lines sit 2–6 gaps into each STAFF_ROWS-gap repeat. */
export function paperMarkup(p: Paper, width: number, height: number, id: string): string {
  const g = p.gap, a = `stroke="${PAPER_INK}" stroke-opacity="0.4" stroke-width="1"`;
  const staff = () => {
    const lines = [2, 3, 4, 5, 6].map((k) => `<line class="paper-ink" x1="0" y1="${k * g}" x2="${width}" y2="${k * g}" ${a}/>`).join("");
    return `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${width}" height="${g * STAFF_ROWS}">${lines}</pattern>`;
  };
  const tile = p.kind === "staff" ? staff() : p.kind === "lined"
    ? `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${width}" height="${g}"><line class="paper-ink" x1="0" y1="${g - 0.5}" x2="${width}" y2="${g - 0.5}" ${a}/></pattern>`
    : p.kind === "grid"
      ? `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${g}" height="${g}"><line class="paper-ink" x1="0" y1="${g - 0.5}" x2="${g}" y2="${g - 0.5}" ${a}/><line class="paper-ink" x1="${g - 0.5}" y1="0" x2="${g - 0.5}" y2="${g}" ${a}/></pattern>`
      : `<pattern id="${id}" patternUnits="userSpaceOnUse" x="${-g / 2}" y="${-g / 2}" width="${g}" height="${g}"><circle class="paper-dot" cx="${g / 2}" cy="${g / 2}" r="1.8" fill="${PAPER_INK}" fill-opacity="0.6"/></pattern>`;
  return `<defs>${tile}</defs><rect class="sketch-paper" x="0" y="0" width="${Math.round(width)}" height="${Math.round(height)}" fill="url(#${id})"/>`;
}

export const isSketchPath = (path: string) => /\.svg$/i.test(path);

/** "Sketch 2026-11-23 14.05.12.svg", the way Obsidian names drawings (no ":" in file names). */
export function sketchName(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `Sketch ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}.svg`;
}

const SAFE_D = /^[MLQTCZmlqtcz0-9.,\s-]+$/;
const SAFE_FILL = /^#[0-9a-f]{3,8}$/i;

const attr = (tag: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];

/** A sketch this app wrote, or null for any other SVG (shown as a plain image, never edited). */
export function parseSketch(svg: string): Sketch | null {
  const open = /<svg\b[^>]*>/.exec(svg)?.[0];
  if (!open || attr(open, "data-sketch") !== SKETCH_MARK) return null;
  const vb = (attr(open, "viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
  const width = vb.length === 4 && vb[2] > 0 ? vb[2] : SKETCH_WIDTH;
  const height = vb.length === 4 && vb[3] > 0 ? vb[3] : Math.round(width * 0.6);
  const paper = toPaper(attr(open, "data-paper"), attr(open, "data-gap"));
  const strokes: Stroke[] = [];
  for (const m of svg.matchAll(/<path\b[^>]*>|<text\b([^>]*)>([\s\S]*?)<\/text>|<image\b[^>]*>/g)) {
    if (m[0].startsWith("<image")) {
      const d = attr(m[0], "data-d"), href = attr(m[0], "href");
      if (d && SAFE_D.test(d) && href && SAFE_IMG.test(href)) strokes.push({ d, fill: INK, image: { href } });
      continue;
    }
    if (m[0].startsWith("<text")) {
      const open = `<text${m[1]}>`, d = attr(open, "data-d"), fill = attr(open, "fill") ?? INK, size = Number(attr(open, "font-size"));
      if (!d || !SAFE_D.test(d) || !SAFE_FILL.test(fill) || !(size >= 2 && size <= 400)) continue;
      const spans = [...m[2].matchAll(/<tspan\b[^>]*>([\s\S]*?)<\/tspan>/g)].map((x) => unescXml(x[1].replace(/<[^>]*>/g, "")));
      const body = spans.length ? spans.join("\n") : unescXml(m[2].replace(/<[^>]*>/g, ""));
      strokes.push({ d, fill, text: { body, size, ...(attr(open, "direction") === "rtl" ? { rtl: true } : {}) } });
      continue;
    }
    const d = attr(m[0], "d");
    const fill = attr(m[0], "fill") ?? INK;
    if (!d || !SAFE_D.test(d) || !SAFE_FILL.test(fill)) continue;
    const op = Number(attr(m[0], "fill-opacity"));
    const ink = inkFrom(m[0]);
    strokes.push({ d, fill, ...(op > 0 && op < 1 ? { opacity: op } : {}), ...(ink ? { ink } : {}) });
  }
  const rd = /<desc\b[^>]*data-reading="([0-9a-f]*)"[^>]*>([\s\S]*?)<\/desc>/.exec(svg);
  const reading = rd ? { text: unescXml(rd[2].replace(/<[^>]*>/g, "")), of: rd[1] } : undefined;
  return { width, height, strokes, ...(paper ? { paper } : {}), ...(reading ? { reading } : {}) };
}

/** Images first, then highlighter strokes (under the ink), then the rest, each group in the order drawn. */
export const layered = (strokes: Stroke[]) => [
  ...strokes.filter((s) => s.image),
  ...strokes.filter((s) => !s.image && s.opacity != null),
  ...strokes.filter((s) => !s.image && s.opacity == null),
];

export function serializeSketch(s: Sketch): string {
  const w = Math.round(s.width), h = Math.round(s.height);
  const lines = layered(s.strokes)
    .filter((k) => SAFE_D.test(k.d) && SAFE_FILL.test(k.fill))
    .map((k) => k.image ? imageMarkup(k, true) : k.text ? textMarkup(k, k.fill, true) : `<path fill="${k.fill}"${k.opacity != null ? ` fill-opacity="${k.opacity}"` : ""}${isPencil(k) ? ` mask="url(#${grainOf(k, "kp-grain")})"` : ""}${inkAttrs(k.ink)} d="${k.d}"/>`);
  const paper = s.paper ? ` data-paper="${s.paper.kind}" data-gap="${s.paper.gap}"` : "";
  const head = `<svg xmlns="http://www.w3.org/2000/svg" data-sketch="${SKETCH_MARK}"${paper} viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">`;
  const grain = [
    ...(s.strokes.some((k) => isPencil(k) && !k.ink?.soft) ? [grainMarkup("kp-grain", w, h)] : []),
    ...(s.strokes.some((k) => isPencil(k) && k.ink?.soft) ? [grainMarkup("kp-grain-soft", w, h, true)] : []),
  ];
  const reading = s.reading && /^[0-9a-f]+$/.test(s.reading.of) ? [`<desc data-reading="${s.reading.of}">${escXml(s.reading.text).replace(/\n/g, "&#10;")}</desc>`] : [];
  return [head, ...reading, ...(s.paper ? [paperMarkup(s.paper, w, h, "kp-paper")] : []), ...grain, ...lines, "</svg>", ""].join("\n");
}

const r1 = (n: number) => String(Math.round(n * 10) / 10);

/** An outline polygon (from perfect-freehand) as smooth SVG path data: a quadratic curve to each midpoint with
    the outline point as its control. Each curve names its control point: the shorter `T` (a reflected control,
    as in perfect-freehand's README) is only right when the points are evenly spaced, and scallops the edge when
    they aren't. */
export function outlineToPath(points: number[][]): string {
  const n = points.length;
  if (n < 2) return "";
  const mid = (a: number[], b: number[]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const pt = (p: number[]) => `${r1(p[0])},${r1(p[1])}`;
  if (n < 4) return `M${pt(points[0])} ${points.slice(1).map((p) => `L${pt(p)}`).join(" ")} Z`;
  const out = [`M${pt(points[0])}`];
  for (let i = 1; i < n - 1; i++) out.push(`Q${pt(points[i])} ${pt(mid(points[i], points[i + 1]))}`);
  return `${out.join(" ")} Z`;
}

/** The lowest point of a stroke (the largest y), to trim the empty space below a drawing. */
export function strokeBottom(d: string): number {
  const nums = d.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  let max = 0;
  for (let i = 1; i < nums.length; i += 2) if (nums[i] > max) max = nums[i];
  return max;
}

/** The height to save: just below the drawing, never less than a small strip; on paper, whole rows. */
export function trimmedHeight(strokes: Stroke[], min = 240, pad = 40, row = 0): number {
  const bottom = strokes.reduce((m, s) => Math.max(m, strokeBottom(s.d)), 0);
  const h = Math.max(min, Math.ceil(bottom + pad));
  return row > 0 ? Math.ceil(h / row - 1e-9) * row : h;
}

/** Embeds of sketches in a note body: the file names in ![[… .svg]]. */
export function sketchEmbeds(body: string): string[] {
  return [...body.matchAll(/!\[\[([^\]|#\n]+?\.svg)(?:[|#][^\]\n]*)?\]\]/gi)].map((m) => m[1].trim());
}

/** The body without the lines that embed this sketch (and the blank line left behind). */
export function removeEmbed(body: string, name: string): string {
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`!\\[\\[(?:[^\\]\\n]*/)?${esc}(?:[|#][^\\]\\n]*)?\\]\\]`, "gi");
  return body
    .split("\n")
    .map((l) => { const next = l.replace(re, ""); return next === l ? l : next.trimEnd(); })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
}

/** Add an embed at the end of a body, on its own paragraph. */
export function appendEmbed(body: string, name: string): string {
  const b = body.replace(/\s+$/, "");
  return `${b}${b ? "\n\n" : ""}![[${name}]]\n`;
}

/** A sketch as inline SVG markup for a reading view: the default ink in the text colour (currentColor), so
    it reads in dark mode; everything else as stored. Only checked path data and colours get through. */
export function sketchMarkup(s: Sketch, cls = "sketch-svg"): string {
  const n = ++paperIds;
  const paths = layered(s.strokes)
    .filter((k) => SAFE_D.test(k.d) && SAFE_FILL.test(k.fill))
    .map((k) => k.image ? imageMarkup(k, false) : k.text ? textMarkup(k, k.fill.toUpperCase() === INK ? "currentColor" : k.fill, false) : `<path fill="${k.fill.toUpperCase() === INK ? "currentColor" : k.fill}"${k.opacity != null ? ` fill-opacity="${k.opacity}"` : ""}${isPencil(k) ? ` mask="url(#${grainOf(k, `kp-grain-${n}`)})"` : ""} d="${k.d}"/>`)
    .join("");
  const paper = s.paper ? paperMarkup(s.paper, s.width, s.height, `kp-paper-${n}`) : "";
  const grain = (s.strokes.some((k) => isPencil(k) && !k.ink?.soft) ? grainMarkup(`kp-grain-${n}`, s.width, s.height) : "")
    + (s.strokes.some((k) => isPencil(k) && k.ink?.soft) ? grainMarkup(`kp-grain-${n}-soft`, s.width, s.height, true) : "");
  return `<svg class="${cls}" viewBox="0 0 ${Math.round(s.width)} ${Math.round(s.height)}" aria-hidden="true">${paper}${grain}${paths}</svg>`;
}
let paperIds = 0;

/** Two devices changed the same sketch: keep the strokes either one added, drop the ones either one
    erased. Null if any side isn't a sketch of ours (then it's merged as text). */
export function mergeSketch(base: string, mine: string, theirs: string): string | null {
  const b = parseSketch(base), m = parseSketch(mine), t = parseSketch(theirs);
  if (!m || !t) return null;
  const key = (s: Stroke) => `${s.fill}|${s.opacity ?? 1}|${s.d}|${s.text?.body ?? ""}|${s.image ? `${s.image.href.length}:${s.image.href.slice(-48)}` : ""}`;
  const inBase = new Set((b?.strokes ?? []).map(key));
  const inMine = new Set(m.strokes.map(key));
  const inTheirs = new Set(t.strokes.map(key));
  const keepTheirs = t.strokes.filter((s) => inMine.has(key(s)) || !inBase.has(key(s)));
  const addedByMe = m.strokes.filter((s) => !inBase.has(key(s)) && !inTheirs.has(key(s)));
  // the paper: mine if I changed it, else theirs
  const paper = samePaper(m.paper, b?.paper) ? t.paper : m.paper;
  const strokes = [...keepTheirs, ...addedByMe], written = inkKey(strokes);
  // a reading only if it was read from exactly these strokes
  const reading = [m.reading, t.reading].find((r) => r?.of === written);
  return serializeSketch({ width: t.width, height: Math.max(m.height, t.height), strokes, paper, reading });
}

// ── the lasso: select strokes inside a loop, move them ──

/** A stroke's outline points (every coordinate pair in its path data). */
export function strokePoints(d: string): [number, number][] {
  const nums = d.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < nums.length; i += 2) out.push([nums[i], nums[i + 1]]);
  return out;
}

/** Even-odd test: is the point inside the polygon (closed implicitly)? */
export function inPolygon(x: number, y: number, poly: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** A stroke is caught by the lasso when at least half of its outline is inside the loop. */
export function inLasso(d: string, loop: number[][]): boolean {
  if (loop.length < 3) return false;
  const pts = strokePoints(d);
  if (!pts.length) return false;
  return pts.filter(([x, y]) => inPolygon(x, y, loop)).length * 2 >= pts.length;
}

/** The same stroke moved by dx, dy. */
export function moveStroke(s: Stroke, dx: number, dy: number): Stroke {
  let i = 0;
  const d = s.d.replace(/-?\d+(?:\.\d+)?/g, (n) => r1(Number(n) + (i++ % 2 === 0 ? dx : dy)));
  return s.ink ? { ...s, d, ink: { ...s.ink, pts: s.ink.pts.map(([x, y, p]) => [x + dx, y + dy, p]) } } : { ...s, d };
}

/** The same stroke turned by `deg` degrees about (cx, cy): its outline and points. A text box (or image) keeps
    upright: only its centre goes round. */
export function rotateStroke(s: Stroke, cx: number, cy: number, deg: number): Stroke {
  const t = (deg * Math.PI) / 180, c = Math.cos(t), sn = Math.sin(t);
  const turn = (x: number, y: number) => [cx + (x - cx) * c - (y - cy) * sn, cy + (x - cx) * sn + (y - cy) * c];
  if (s.text || s.image) {
    const b = boundsOf([s]);
    if (!b) return s;
    const [nx, ny] = turn(b.x + b.w / 2, b.y + b.h / 2);
    return moveStroke(s, nx - (b.x + b.w / 2), ny - (b.y + b.h / 2));
  }
  const nums = s.d.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  let i = 0;
  const d = s.d.replace(/-?\d+(?:\.\d+)?/g, () => {
    const k = i++;
    const pair = turn(nums[k - (k % 2)], nums[k - (k % 2) + 1]);
    return r1(pair[k % 2]);
  });
  return s.ink ? { ...s, d, ink: { ...s.ink, pts: s.ink.pts.map(([x, y, p]) => [...turn(x, y), p]) } } : { ...s, d };
}

/** The same stroke scaled by k from (ox, oy): its outline, points and width (so no drawing again is needed). */
export function scaleStroke(s: Stroke, ox: number, oy: number, k: number): Stroke {
  let i = 0;
  const d = s.d.replace(/-?\d+(?:\.\d+)?/g, (n) => { const o = i++ % 2 === 0 ? ox : oy; return r1(o + (Number(n) - o) * k); });
  if (s.text) return { ...s, d, text: { ...s.text, size: s.text.size * k } };
  return s.ink
    ? { ...s, d, ink: { ...s.ink, size: s.ink.size * k, pts: s.ink.pts.map(([x, y, p]) => [ox + (x - ox) * k, oy + (y - oy) * k, p]) } }
    : { ...s, d };
}

export interface Box { x: number; y: number; w: number; h: number }

/** The box around some strokes. */
export function boundsOf(strokes: Stroke[]): Box | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of strokes) for (const [x, y] of strokePoints(s.d)) {
    if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y;
  }
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
