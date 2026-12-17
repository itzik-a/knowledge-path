/* Preparing a picture before it's kept (PLAN.md §44, shared/images.ts has the choices): decoded with the photo's
   own orientation, shrunk to IMAGE_MAX on its long side, and encoded again as a JPEG, a PNG or (left as it is) a
   GIF. Drawing it again leaves the file's metadata behind, the GPS location included. HEIC (the iPhone's photos)
   is decoded by the browser where it can (Safari) and comes out as a JPEG. */
import { extOf, fitWithin, IMAGE_MAX, JPEG_QUALITY, outputType, PNG_KEEP, type ImageType } from "../../shared/images.ts";

export interface Prepared { blob: Blob; type: ImageType; ext: string; width: number; height: number }

interface Decoded { source: CanvasImageSource; width: number; height: number; close: () => void }

/** A picture's pixels: an ImageBitmap where the browser makes one, else an <img> (HEIC in Safari, older WebKit). */
async function decode(file: Blob): Promise<Decoded> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
  } catch {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    try {
      await img.decode();
    } catch {
      URL.revokeObjectURL(url);
      throw new Error("This picture couldn't be read here.");
    }
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  }
}

/** A picture's size in pixels. */
export async function imageSize(file: Blob): Promise<{ width: number; height: number }> {
  const d = await decode(file);
  d.close();
  return { width: d.width, height: d.height };
}

const canvasOf = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};

const toBlob = (c: HTMLCanvasElement, type: string, q?: number) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("The picture couldn't be saved."))), type, q));

/** Drawn at the size wanted, halving first while it's more than twice as big (one big step looks rough). */
function drawShrunk(src: Decoded, width: number, height: number): HTMLCanvasElement {
  let source: CanvasImageSource = src.source, w = src.width, h = src.height;
  const temps: HTMLCanvasElement[] = [];
  while (w / 2 >= width * 1.0001 && h / 2 >= height * 1.0001) {
    w = Math.round(w / 2); h = Math.round(h / 2);
    const t = canvasOf(w, h);
    const tc = t.getContext("2d")!;
    tc.imageSmoothingQuality = "high";
    tc.drawImage(source, 0, 0, w, h);
    temps.push(t);
    source = t;
  }
  const out = canvasOf(width, height);
  const ctx = out.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, width, height);
  for (const t of temps) { t.width = 0; t.height = 0; }
  return out;
}

/** Whether any pixel is see-through (looked for in a copy at most 512 px wide). */
function hasAlpha(c: HTMLCanvasElement): boolean {
  const k = Math.min(1, 512 / Math.max(c.width, c.height));
  const w = Math.max(1, Math.round(c.width * k)), h = Math.max(1, Math.round(c.height * k));
  const s = canvasOf(w, h);
  const ctx = s.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(c, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  s.width = 0; s.height = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
  return false;
}

const MAY_BE_CLEAR = /^image\/(png|webp|gif|avif)$/i;

/** A picture made ready to keep: shrunk, in its format, without its metadata. */
export async function prepareImage(file: Blob, max = IMAGE_MAX): Promise<Prepared> {
  const d = await decode(file);
  try {
    // a GIF stays as it is (it may move; it carries no location)
    if (file.type.toLowerCase() === "image/gif") return { blob: file, type: "image/gif", ext: "gif", width: d.width, height: d.height };
    const { width, height } = fitWithin(d.width, d.height, max);
    const c = drawShrunk(d, width, height);
    try {
      const clear = MAY_BE_CLEAR.test(file.type) && hasAlpha(c);
      let type = outputType(file.type, clear);
      let blob: Blob;
      if (type === "image/jpeg") {
        blob = await toBlob(flatten(c), type, JPEG_QUALITY);
      } else {
        blob = await toBlob(c, type);
        // a big screenshot with nothing see-through is much smaller as a JPEG
        if (!clear && blob.size > PNG_KEEP) { type = "image/jpeg"; blob = await toBlob(flatten(c), type, 0.9); }
      }
      return { blob, type, ext: extOf(type), width, height };
    } finally {
      c.width = 0; c.height = 0;
    }
  } finally {
    d.close();
  }
}

/** On white, for a JPEG (a see-through pixel would turn black). */
function flatten(c: HTMLCanvasElement): HTMLCanvasElement {
  const ctx = c.getContext("2d")!;
  ctx.globalCompositeOperation = "destination-over";
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.globalCompositeOperation = "source-over";
  return c;
}
