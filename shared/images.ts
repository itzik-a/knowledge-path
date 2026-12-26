/* Images in notes (PLAN.md §44), with no DOM or Node APIs: where they live, the embed and its parts, and the
   choices made when an image is prepared on the device (src/lib/imageprep.ts does the drawing).

   An image is its own file in `Images/`, embedded the Obsidian way: `![[Image 2026-12-17 21.04.33.jpg]]`, with an
   optional alt text and width after bars, `![[name.jpg|A sunset|480]]` (`|480` alone is only a width). The target
   is the file's name, which Obsidian finds anywhere in the vault; a path (`Images/x.jpg`) works too. */
import { withoutCode, WIKILINK_RE } from "./vault.ts";

export const IMAGE_DIR = "Images";
/** The longest side of a prepared image, in pixels. */
export const IMAGE_MAX = 2400;
/** A PNG bigger than this without transparency is saved as a JPEG instead. */
export const PNG_KEEP = 1_500_000;
export const JPEG_QUALITY = 0.85;
/** The widths of Small and Medium (Full is no width). */
export const IMAGE_SIZES = { small: 240, medium: 480 } as const;

const EXT = /\.(jpe?g|png|gif|webp|avif|heic|heif|bmp|tiff?)$/i;

/** A file name or link target that is a picture (not an SVG: those are sketches or drawn as they are). */
export const isImageName = (t: string) => EXT.test(t.trim());
/** A vault path holding a picture, outside the app's data. */
export const isImagePath = (p: string) => isImageName(p) && !p.startsWith(".hub/") && !p.startsWith(".");

const pad = (n: number) => String(n).padStart(2, "0");

/** A new image's path: `Images/Image 2026-12-17 21.04.33.jpg`, then " 2", " 3"… while `taken` says it's used. */
export function newImagePath(at: Date, ext: string, taken: (path: string) => boolean): string {
  const stamp = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())} ${pad(at.getHours())}.${pad(at.getMinutes())}.${pad(at.getSeconds())}`;
  const base = `${IMAGE_DIR}/Image ${stamp}`;
  let path = `${base}.${ext}`;
  for (let n = 2; taken(path); n++) path = `${base} ${n}.${ext}`;
  return path;
}

export const baseName = (p: string) => p.slice(p.lastIndexOf("/") + 1);

export interface ImageOpts { alt?: string; width?: number }
export interface ImageEmbed extends ImageOpts {
  /** the link's target as written (a name, or a path) */
  target: string;
  /** where the embed starts in the body, and the embed as written */
  index: number;
  raw: string;
  /** alone on its line (drawn as a block in the editor) */
  block: boolean;
}

/** The parts after the target's first bar: `480`, `480x320`, `A sunset`, `A sunset|480`. */
export function imageOpts(alias: string | undefined): ImageOpts {
  if (!alias) return {};
  const parts = alias.split("|").map((s) => s.trim());
  const m = /^(\d{1,5})(?:x\d{1,5})?$/.exec(parts[parts.length - 1]);
  const width = m ? Number(m[1]) : undefined;
  const alt = (m ? parts.slice(0, -1) : parts).join(" ").trim();
  return { ...(alt ? { alt } : {}), ...(width ? { width } : {}) };
}

/** Alt text that can sit inside an embed: no bars, brackets or new lines. */
const cleanAlt = (s: string) => s.replace(/[|\]\[\n\r]+/g, " ").replace(/\s+/g, " ").trim();

/** The embed for an image: its target, then the alt text and the width when there are any. */
export function imageEmbed(target: string, o: ImageOpts = {}): string {
  const alt = o.alt ? cleanAlt(o.alt) : "";
  // an alt text of only digits would read back as a width: keep it from looking like one
  const safeAlt = /^\d+(x\d+)?$/.test(alt) ? `${alt}.` : alt;
  return `![[${target}${safeAlt ? `|${safeAlt}` : ""}${o.width ? `|${Math.round(o.width)}` : ""}]]`;
}

/** Every image embed in a body, in order (not in code). */
export function imageEmbeds(body: string): ImageEmbed[] {
  const masked = withoutCode(body);
  const out: ImageEmbed[] = [];
  for (const m of masked.matchAll(new RegExp(WIKILINK_RE.source, "g"))) {
    if (m[1] !== "!") continue;
    const raw = body.slice(m.index!, m.index! + m[0].length);
    const inner = raw.slice(3, -2);
    const bar = inner.indexOf("|");
    const target = (bar < 0 ? inner : inner.slice(0, bar)).trim();
    if (!isImageName(target)) continue;
    const start = body.lastIndexOf("\n", m.index! - 1) + 1;
    const nl = body.indexOf("\n", m.index!);
    const line = body.slice(start, nl < 0 ? body.length : nl);
    out.push({ target, index: m.index!, raw, block: line.trim() === raw, ...imageOpts(bar < 0 ? undefined : inner.slice(bar + 1)) });
  }
  return out;
}

/** The same image, written as a target: its name, or its path ("x.jpg" and "Images/x.jpg" are one image). */
export const sameImage = (a: string, b: string) => a === b || baseName(a).toLowerCase() === baseName(b).toLowerCase();

/** The body with the `nth` embed of this image changed (its alt text, its width; `undefined` removes one). */
export function changeImage(body: string, target: string, o: ImageOpts, nth = 0): string {
  const e = imageEmbeds(body).filter((x) => sameImage(x.target, target))[nth];
  if (!e) return body;
  const next = imageEmbed(e.target, { alt: "alt" in o ? o.alt : e.alt, width: "width" in o ? o.width : e.width });
  return body.slice(0, e.index) + next + body.slice(e.index + e.raw.length);
}

/** The body with the `nth` embed of an image pointing at another one (its alt text and width kept). */
export function swapImage(body: string, target: string, to: string, nth = 0): string {
  const e = imageEmbeds(body).filter((x) => sameImage(x.target, target))[nth];
  if (!e) return body;
  return body.slice(0, e.index) + imageEmbed(to, { alt: e.alt, width: e.width }) + body.slice(e.index + e.raw.length);
}

/** The body with each embed of a picture `to` knows pointing at something else, what's after its bar (the alt text and
    the width) as it was written. */
export function swapImages(body: string, to: (target: string) => string | undefined): string {
  let out = body;
  for (const e of imageEmbeds(body).reverse()) {
    const next = to(e.target), bar = e.raw.indexOf("|");
    if (next) out = `${out.slice(0, e.index)}![[${next}${bar < 0 ? "" : e.raw.slice(bar, -2)}]]${out.slice(e.index + e.raw.length)}`;
  }
  return out;
}

/** The body without the `nth` embed of an image (its line too when it was alone on it). */
export function removeImage(body: string, target: string, nth = 0): string {
  const e = imageEmbeds(body).filter((x) => sameImage(x.target, target))[nth];
  if (!e) return body;
  if (e.block) {
    const start = body.lastIndexOf("\n", e.index - 1) + 1;
    const nl = body.indexOf("\n", e.index);
    return body.slice(0, start) + (nl < 0 ? "" : body.slice(nl + 1));
  }
  return body.slice(0, e.index) + body.slice(e.index + e.raw.length);
}

/** Embeds for these images at the end of a body, each on its own line. */
export function appendImages(body: string, embeds: string[]): string {
  const add = embeds.join("\n");
  if (!body.trim()) return add + "\n";
  return body.replace(/\s*$/, "") + "\n\n" + add + "\n";
}

/** Which file an embed means: the path itself, else `Images/<name>`, else a file of that name anywhere (case
    aside). */
export function imagePathOf(target: string, paths: Iterable<string>): string | undefined {
  const all = [...paths];
  const t = target.trim().replace(/^\/+/, "");
  if (all.includes(t)) return t;
  const inDir = `${IMAGE_DIR}/${baseName(t)}`;
  if (all.includes(inDir)) return inDir;
  const name = baseName(t).toLowerCase();
  return all.filter((p) => baseName(p).toLowerCase() === name).sort((a, b) => a.length - b.length)[0];
}

/** Fit inside a square of `max` (never larger than it was). */
export function fitWithin(width: number, height: number, max = IMAGE_MAX): { width: number; height: number } {
  const k = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

export type ImageType = "image/jpeg" | "image/png" | "image/gif";

/** The narrowest a picture can be dragged to. */
export const IMAGE_MIN = 80;
/** The width a drag of the corner handle asks for: never under IMAGE_MIN, and no width at all (full) once it's as wide
    as there's room for, so it stays full on a wider screen. */
export function draggedWidth(from: number, dx: number, room: number): number | undefined {
  const w = Math.round(Math.max(IMAGE_MIN, from + dx));
  return w >= room - 6 ? undefined : w;
}

/** What a picture is saved as: a GIF stays one (it may move), a picture with transparency or a PNG is a PNG (see
    PNG_KEEP), everything else (photos, HEIC, WebP without transparency) a JPEG. */
export function outputType(inputType: string, hasAlpha: boolean): ImageType {
  const t = inputType.toLowerCase();
  if (t === "image/gif") return "image/gif";
  if (hasAlpha || t === "image/png") return "image/png";
  return "image/jpeg";
}

export const extOf = (type: string) => (type === "image/png" ? "png" : type === "image/gif" ? "gif" : "jpg");
