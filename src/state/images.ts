/* Images in notes (PLAN.md §44; shared/images.ts has the format, src/lib/imageprep.ts the preparing). An image is
   prepared here, kept in IndexedDB ("blobs") and embedded at once; it goes to the vault in the background (on the
   sync service a big file, sealed and chunked into R2), like a PDF. Another device downloads it the first time it
   shows it and keeps it. A locked note gets locked files instead (src/state/attachments.ts), so nothing of it is
   ever plain: the ones already in a note become locked files when it's locked (`lockImages`), and pictures again when
   it's unlocked (`unlockImages`). */
import { useEffect, useState } from "react";
import {
  appendImages, baseName, changeImage, extOf, imageEmbed, imageEmbeds, imagePathOf, isImageName, isImagePath, newImagePath, removeImage, swapImage, swapImages,
  type ImageOpts,
} from "../../shared/images.ts";
import { attachmentEmbeds, isAttachmentPath, swapAttachments } from "../../shared/attachments.ts";
import { isSealed } from "../../shared/private.ts";
import { setBody, splitFrontmatter } from "../../shared/vault.ts";
import { isEpubName } from "../../shared/epubs.ts";
import { linkNameOf } from "../../shared/mentions.ts";
import { registerImages } from "../lib/attach";
import { prepareImage, imageSize } from "../lib/imageprep";
import { insertInEditor, openEditors } from "../lib/insert";
import { showToast } from "../lib/toast";
import { attachFiles, attachmentUsed, lockedCopy, openAttachment, pickFiles, removeAttachments, uploadAttachments } from "./attachments";
import { EpubError, bookPageFor } from "./epubs";
import { allBlobs, deleteBlob, getBlob, getMeta, putBlob, setMeta, type BlobRec } from "./db";
import { hubFileSizes } from "./hubsync";
import { allRecords, getIndex, isLocked, readFile, unstamped, writeFile, writeFiles } from "./store";
import { deleteVaultFile, fetchVaultFile, onSynced, otherFiles, putVaultFile, vaultConnected } from "./sync";

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

/** Images kept on this device (read from IndexedDB at start, kept up to date here). */
const here = new Set<string>();

/** Every image path known: kept here, or in the vault. */
const knownPaths = () => [...new Set([...here, ...Object.keys(otherFiles()).filter(isImagePath)])];

/** The file an embed's target means, if there is one yet. */
export const imagePath = (target: string) => imagePathOf(target, knownPaths());

// ── sizes, so a picture takes its place before it loads ──────

const DIMS_KEY = "knowledgePath.imageDims";
const DIMS_MAX = 600;
let dims: Record<string, [number, number]> | null = null;
const readDims = () => {
  if (!dims) { try { dims = JSON.parse(localStorage.getItem(DIMS_KEY) || "{}"); } catch { dims = {}; } }
  return dims!;
};
/** A picture's width and height in pixels, when this device has seen it. */
export const imageDims = (path: string): [number, number] | undefined => readDims()[path];
function rememberDims(path: string, w: number, h: number) {
  const d = readDims();
  if (d[path]?.[0] === w && d[path]?.[1] === h) return;
  delete d[path];
  d[path] = [w, h];
  const keys = Object.keys(d);
  for (const k of keys.slice(0, Math.max(0, keys.length - DIMS_MAX))) delete d[k];
  try { localStorage.setItem(DIMS_KEY, JSON.stringify(d)); } catch { /* full: sizes are only a nicety */ }
}

// ── showing ───────────────────────────────────────────────────

export class ImageError extends Error {
  missing: boolean;
  constructor(msg: string, missing = false) { super(msg); this.missing = missing; }
}

const urls = new Map<string, Promise<string>>();

/** The bytes: kept here (unless the vault has a newer one), else downloaded and kept. */
async function bytesOf(path: string): Promise<Blob> {
  const rec = await getBlob(path);
  const vaultSha = otherFiles()[path];
  const stale = rec && rec.uploaded && rec.sha && vaultSha && rec.sha !== vaultSha;
  if (rec && !stale) return rec.blob;
  if (!vaultSha) {
    if (rec) return rec.blob;
    throw new ImageError("This picture isn't on this device or in the vault.", true);
  }
  try {
    const blob = await fetchVaultFile(path);
    await putBlob({ path, blob, size: blob.size, uploaded: true, added: rec?.added ?? Date.now(), sha: vaultSha });
    here.add(path);
    return blob;
  } catch (e) {
    if (rec) return rec.blob;
    throw new ImageError(`Couldn't download it: ${(e as Error).message}`);
  }
}

/** An address the page can show the picture from (for this session). */
export function imageUrl(path: string): Promise<string> {
  let p = urls.get(path);
  if (!p) {
    p = bytesOf(path).then((blob) => {
      if (!imageDims(path)) void imageSize(blob).then((s) => rememberDims(path, s.width, s.height), () => {});
      return URL.createObjectURL(blob);
    });
    urls.set(path, p);
    p.catch(() => { if (urls.get(path) === p) urls.delete(path); });
  }
  return p;
}

export type ImageState =
  | { kind: "loading"; path?: string }
  | { kind: "ready"; path: string; url: string }
  | { kind: "missing" }
  | { kind: "error"; path: string; message: string };

/** An embed's picture; looks again after a sync (another device's image arriving) or a change here. */
export function useImage(target: string): ImageState {
  const [s, setS] = useState<ImageState>(() => ({ kind: "loading", path: imagePath(target) }));
  useEffect(() => {
    let alive = true;
    let shown: string | null = null;
    const look = () => {
      const path = imagePath(target);
      if (!path) { if (alive) setS(vaultConnected() ? { kind: "missing" } : { kind: "loading" }); return; }
      if (shown === path) return;
      imageUrl(path).then(
        (url) => { if (alive) { shown = path; setS({ kind: "ready", path, url }); } },
        (e: unknown) => { if (alive) setS(e instanceof ImageError && e.missing ? { kind: "missing" } : { kind: "error", path, message: (e as Error).message }); },
      );
    };
    look();
    const again = () => { shown = null; look(); };
    listeners.add(again);
    const off = onSynced(() => { if (!shown) look(); });
    return () => { alive = false; listeners.delete(again); off(); };
  }, [target]);
  return s;
}

/** A picture's address only when this device keeps it (lists never download one); null otherwise. */
export function useLocalImage(target: string): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const look = () => {
      const path = imagePath(target);
      if (!path || !here.has(path)) return;
      imageUrl(path).then((u) => { if (alive) setUrl(u); }, () => {});
    };
    look();
    listeners.add(look);
    return () => { alive = false; listeners.delete(look); };
  }, [target]);
  return url;
}

// ── adding ────────────────────────────────────────────────────

const isPicture = (f: File) => (f.type ? /^image\//i.test(f.type) && !/svg/i.test(f.type) : isImageName(f.name));

/** Put files in a note: pictures as images (locked files in a locked note), anything else as a locked file. At the
    editor's cursor when it's open (a drop has put it where the files landed), else at the end. */
export async function addImages(note: string, files: File[], o: { end?: boolean } = {}): Promise<string[]> {
  const locked = isLocked(note);
  // an EPUB goes on the shelf (the + sheet's way: a book page, or the book already there) and the note links to it,
  // so it opens in the EPUB reader; in a locked note it stays a locked file like the rest
  const books = locked ? [] : files.filter((f) => isEpubName(f.name, f.type));
  if (books.length) {
    await addBooks(note, books, o);
    files = files.filter((f) => !books.includes(f));
  }
  const pics = files.filter(isPicture);
  const others = files.filter((f) => !isPicture(f));
  if (!pics.length && !others.length) return [];
  const ready: { file: File; path?: string; w: number; h: number }[] = [];
  const failed: string[] = [];
  const toast = pics.length > 2 ? setTimeout(() => showToast(`Adding ${pics.length} pictures…`), 400) : null;
  for (const f of pics) {
    try {
      const p = await prepareImage(f);
      ready.push({ file: new File([p.blob], f.name.replace(/\.[^.]+$/, "") + "." + p.ext, { type: p.type }), w: p.width, h: p.height });
    } catch {
      failed.push(f.name || "A picture");
    }
  }
  if (toast) clearTimeout(toast);
  if (failed.length) showToast(`${failed.join(", ")}: couldn't be read as ${failed.length === 1 ? "a picture" : "pictures"}`);
  // a locked note: everything as locked files (encrypted with the files key), pictures already without metadata
  if (locked || others.length) {
    const sealed = locked ? [...ready.map((r) => r.file), ...others] : others;
    if (sealed.length) await attachFiles(note, sealed);
    if (locked) return [];
  }
  if (!ready.length) return [];
  const taken = new Set(knownPaths().map((p) => p.toLowerCase()));
  const at = new Date();
  for (const r of ready) {
    const path = newImagePath(at, r.file.name.split(".").pop()!, (p) => taken.has(p.toLowerCase()));
    taken.add(path.toLowerCase());
    r.path = path;
    here.add(path); // taken at once, so a second drop meanwhile picks another name
    await putBlob({ path, blob: r.file, size: r.file.size, uploaded: false, added: Date.now() });
    rememberDims(path, r.w, r.h);
    urls.set(path, Promise.resolve(URL.createObjectURL(r.file)));
  }
  const embeds = ready.map((r) => imageEmbed(baseName(r.path!)));
  // at the end the cursor goes to a new line under them: on their own line it would show their Markdown, not them
  if (!insertInEditor(note, embeds.join("\n") + (o.end ? "\n¦" : ""), o.end ? { end: true } : undefined)) {
    const c = readFile(note);
    const body = c == null ? "" : splitFrontmatter(c).body;
    writeFile(note, c == null ? appendImages("", embeds) : setBody(c, appendImages(body, embeds)));
  }
  notify();
  void uploadImages();
  return ready.map((r) => r.path!);
}

/** EPUBs dropped in a note: each on the shelf, and a [[link]] to its book page in the note. */
async function addBooks(note: string, files: File[], o: { end?: boolean }) {
  const links: string[] = [];
  let added = 0;
  for (const f of files) {
    try {
      const r = await bookPageFor(f);
      links.push(`[[${linkNameOf(getIndex(), r.page)}]]`);
      if (r.added) added++;
    } catch (e) {
      showToast(e instanceof EpubError ? `${f.name}: ${e.message}` : `${f.name}: couldn't be added (${(e as Error).message})`);
    }
  }
  if (!links.length) return;
  const text = links.join("\n");
  if (!insertInEditor(note, text + (o.end ? "\n¦" : ""), o.end ? { end: true } : undefined)) {
    const c = readFile(note);
    const body = c == null ? "" : splitFrontmatter(c).body;
    const next = (body.replace(/\s+$/, "") ? body.replace(/\s+$/, "") + "\n\n" : "") + text + "\n";
    writeFile(note, c == null ? next : setBody(c, next));
  }
  showToast(!added ? "Already in the Library: linked here" : links.length === 1 ? "Added to the Library and linked here" : `${links.length} books in the Library, linked here`);
}

/** A picture kept as an image file without putting it in a note (a book's cover, PLAN.md §45): prepared, kept here,
    uploaded. Returns its vault path; the caller writes `![[<path>]]` somewhere (a page's `image:`), which is what
    keeps it counted as used. */
export async function storeImage(file: File): Promise<string> {
  const p = await prepareImage(file);
  const taken = new Set(knownPaths().map((x) => x.toLowerCase()));
  const path = newImagePath(new Date(), p.ext, (x) => taken.has(x.toLowerCase()));
  here.add(path);
  const f = new File([p.blob], baseName(path), { type: p.type });
  await putBlob({ path, blob: f, size: f.size, uploaded: false, added: Date.now() });
  rememberDims(path, p.width, p.height);
  urls.set(path, Promise.resolve(URL.createObjectURL(f)));
  notify();
  void uploadImages();
  return path;
}

/** The picker (call from a tap): Photos, the camera or Files on a phone; Finder on the Mac. */
export async function pickImages(note: string, any = false) {
  const files = await pickFiles(any ? undefined : "image/*");
  if (files.length) await addImages(note, files);
}

let uploading: Promise<void> | null = null;

/** Send every image kept here that isn't in the vault yet. */
export function uploadImages(): Promise<void> {
  if (uploading) return uploading;
  uploading = (async () => {
    try {
      if (!vaultConnected()) return;
      for (const b of await allBlobs()) {
        if (b.uploaded || !isImagePath(b.path)) continue;
        if (!(await getBlob(b.path))) continue; // taken away meanwhile (removed, or locked with its note)
        try {
          const sha = await putVaultFile(b.path, b.blob);
          if (await getBlob(b.path)) await putBlob({ ...b, uploaded: true, sha });
        } catch (e) {
          showToast(`Couldn't send a picture to the vault: ${(e as Error).message}. It's kept here and tried again later.`);
          break;
        }
      }
    } finally {
      uploading = null;
      notify();
    }
  })();
  return uploading;
}

// ── changing and removing ─────────────────────────────────────

function editBody(note: string, f: (body: string) => string): string | null {
  const c = readFile(note);
  if (c == null) return null;
  const { body } = splitFrontmatter(c);
  const next = f(body);
  if (next !== body) writeFile(note, setBody(c, next));
  return c;
}

/** Change an embed's alt text or width (the `nth` embed of this image in the note). */
export function setImageOpts(note: string, target: string, o: ImageOpts, nth = 0) {
  editBody(note, (b) => changeImage(b, target, o, nth));
}

/** Notes embedding this image file, other than `except`. */
function usedElsewhere(path: string, except: Set<string>): boolean {
  const paths = knownPaths();
  for (const r of allRecords()) {
    if (r.deleted || except.has(r.path) || !r.path.endsWith(".md") || !r.content.includes("![[")) continue;
    for (const e of imageEmbeds(r.content)) if (imagePathOf(e.target, paths) === path) return true;
  }
  return false;
}

/** Take image files away, here and in the vault. Returns how to put them back (while the app is open): a file
    only in the vault is downloaded first, so it can. */
export async function removeImageFiles(paths: string[]): Promise<() => void> {
  const recs: BlobRec[] = [];
  for (const path of paths) {
    if (!(await getBlob(path)) && path in otherFiles()) await bytesOf(path).catch(() => {});
    const rec = await getBlob(path);
    const u = urls.get(path);
    urls.delete(path);
    u?.then((x) => URL.revokeObjectURL(x), () => {});
    await deleteBlob(path);
    here.delete(path);
    if (rec) recs.push(rec);
    if (rec?.uploaded || path in otherFiles()) void deleteVaultFile(path).catch(() => {});
  }
  notify();
  return () => {
    void Promise.all(recs.map((r) => putBlob({ ...r, uploaded: false, sha: undefined }).then(() => here.add(r.path)))).then(() => { notify(); void uploadImages(); });
  };
}

/** Take an image out of a note; its file goes too when no other note shows it. One Undo for both. */
export async function removeImageFromNote(note: string, target: string, nth = 0) {
  const path = imagePath(target);
  const before = editBody(note, (b) => removeImage(b, target, nth));
  const stillHere = before != null && imageEmbeds(splitFrontmatter(readFile(note) ?? "").body).some((e) => imagePath(e.target) === path);
  const undoFile = path && !stillHere && !usedElsewhere(path, new Set([note])) ? await removeImageFiles([path]) : () => {};
  showToast("Removed the picture", { label: "Undo", run: () => { undoFile(); if (before != null) writeFile(note, before); } });
}

/** Put another picture in an embed's place (its alt text and width kept); the old file goes when nothing else
    shows it. */
export async function replaceImage(note: string, target: string, file: File, nth = 0) {
  const old = imagePath(target);
  const before = readFile(note);
  const p = await prepareImage(file).catch(() => null);
  if (!p) { showToast("That couldn't be read as a picture"); return; }
  const at = new Date();
  const taken = new Set(knownPaths().map((x) => x.toLowerCase()));
  const path = newImagePath(at, p.ext, (x) => taken.has(x.toLowerCase()));
  here.add(path);
  await putBlob({ path, blob: p.blob, size: p.blob.size, uploaded: false, added: Date.now() });
  rememberDims(path, p.width, p.height);
  urls.set(path, Promise.resolve(URL.createObjectURL(p.blob)));
  editBody(note, (b) => swapImage(b, target, baseName(path), nth));
  const undoOld = old && !usedElsewhere(old, new Set()) ? await removeImageFiles([old]) : () => {};
  notify();
  void uploadImages();
  showToast("Replaced the picture", {
    label: "Undo",
    run: () => { undoOld(); if (before != null) writeFile(note, before); void removeImageFiles([path]); },
  });
}

/** Image files embedded in these notes and in no other note: they go when the notes are deleted. */
export function imagesOnlyIn(notes: string[]): string[] {
  const gone = new Set(notes);
  const paths = knownPaths();
  const mine = new Set<string>();
  for (const r of allRecords()) {
    if (r.deleted || !gone.has(r.path)) continue;
    for (const e of imageEmbeds(r.content)) { const p = imagePathOf(e.target, paths); if (p) mine.add(p); }
  }
  return [...mine].filter((p) => !usedElsewhere(p, gone));
}

// ── with a locked note ────────────────────────────────────────

/** The text of a page (not its properties, where a picture is a cover) or of one of an essay's snapshots, changed. */
function withText(path: string, f: (text: string) => string): string | undefined {
  const c = readFile(path);
  if (c == null) return undefined;
  return path.startsWith(".hub/") ? f(c) : setBody(c, f(splitFrontmatter(c).body));
}
const textOf = (path: string) => { let t = ""; withText(path, (x) => (t = x)); return t; };
const rewrite = (files: string[], f: (text: string) => string) =>
  unstamped(() => writeFiles(files.flatMap((path) => { const content = withText(path, f); return content == null ? [] : [{ path, content }]; })));

/** The pictures these pages show in their text. */
export function picturesIn(files: string[]): string[] {
  const all = knownPaths();
  return [...new Set(files.flatMap((f) => imageEmbeds(textOf(f)).flatMap((e) => imagePathOf(e.target, all) ?? [])))];
}

/** A note was locked: its pictures become locked files where they are (`files`: the note first, then an essay's
    snapshots, which show the same ones). The alt text and width stay after the bar, and the locked file remembers which
    picture it was. One no other page shows goes: from this device now, from the vault once its locked copy is there.
    Returns how many are still pictures: they aren't on this device, and couldn't be downloaded (`hereOnly`: only the
    ones kept here, none is downloaded). */
export async function lockImages(files: string[], hereOnly = false): Promise<number> {
  const made = new Map<string, string>();
  const pics = picturesIn(files).filter((p) => !hereOnly || here.has(p));
  for (const path of pics) {
    const alt = files.flatMap((f) => imageEmbeds(textOf(f))).find((e) => e.alt && imagePath(e.target) === path)?.alt;
    const name = baseName(path);
    try {
      const blob = await bytesOf(path);
      made.set(path, await lockedCopy(blob, { name: alt ? `${alt}${name.slice(name.lastIndexOf("."))}` : name, type: blob.type, was: path }));
    } catch { /* counted below */ }
  }
  if (!made.size) return pics.length;
  if (!isLocked(files[0])) { await removeAttachments([...made.values()]); return 0; } // unlocked again, or deleted, meanwhile
  const all = knownPaths();
  rewrite(files, (t) => swapImages(t, (target) => made.get(imagePathOf(target, all) ?? "")));
  const gone = [...made.keys()].filter((p) => !usedElsewhere(p, new Set()));
  await setMeta(DROP, [...new Set([...(await getMeta<string[]>(DROP)) ?? [], ...gone])]);
  for (const path of gone) {
    urls.get(path)?.then((x) => URL.revokeObjectURL(x), () => {});
    urls.delete(path);
    await deleteBlob(path);
    here.delete(path);
  }
  notify();
  void uploadAttachments().then(dropFromVault);
  return pics.length - made.size;
}

/** The note was unlocked: its locked files that were pictures are pictures again, named as they were. */
export async function unlockImages(files: string[]): Promise<void> {
  const back = new Map<string, string>(), put: string[] = [];
  for (const file of new Set(files.flatMap((f) => attachmentEmbeds(textOf(f))))) {
    const f = await openAttachment(file).catch(() => null);
    const was = f?.meta.was;
    if (!f || !was || !isImagePath(was)) continue;
    // another page kept it, so it's there still; another picture has its name: a new one
    const there = knownPaths().includes(was) ? await bytesOf(was).then((b) => b.size, () => -1) : null;
    if (there === f.blob.size) { back.set(file, was); continue; }
    const path = there == null ? was : newImagePath(new Date(), extOf(f.meta.type), (p) => knownPaths().includes(p));
    here.add(path);
    await putBlob({ path, blob: f.blob, size: f.blob.size, uploaded: false, added: Date.now() });
    urls.delete(path);
    back.set(file, path);
    put.push(path);
  }
  if (!back.size) return;
  if (isLocked(files[0]) || readFile(files[0]) == null) { await removeImageFiles(put); return; } // locked again meanwhile
  rewrite(files, (t) => swapAttachments(t, (p) => { const to = back.get(p); return to && baseName(to); }));
  await removeAttachments([...back.keys()].filter((p) => !attachmentUsed(p)));
  notify();
  void uploadImages();
}

/** Pictures to take out of the vault once their locked copies are in it: kept until it's done, over a restart too. */
const DROP = "dropImages";
let dropping: Promise<void> | null = null;
export function dropFromVault(): Promise<void> {
  return (dropping ??= (async () => {
    const list = (await getMeta<string[]>(DROP)) ?? [];
    if (!list.length || !vaultConnected()) return;
    await uploading; // it may be sending one of them just now
    if ((await allBlobs()).some((b) => !b.uploaded && isAttachmentPath(b.path))) return;
    for (const path of list) {
      if (path in otherFiles() && !here.has(path) && !usedElsewhere(path, new Set())) {
        try { await deleteVaultFile(path); } catch { return; } // offline: at the next sync
      }
      await setMeta(DROP, ((await getMeta<string[]>(DROP)) ?? []).filter((p) => p !== path));
    }
    notify();
  })().finally(() => { dropping = null; }));
}

// ── for settings ──────────────────────────────────────────────

export interface ImagesReport {
  count: number;
  /** kept on this device, and their size */
  here: number;
  hereBytes: number;
  waiting: number;
  /** no note shows them (unknown while a locked note is still sealed here: it might) */
  unused: { path: string; size?: number }[];
  canTellUnused: boolean;
}

export async function imagesReport(): Promise<ImagesReport> {
  const blobs = (await allBlobs()).filter((b) => isImagePath(b.path));
  const all = knownPaths();
  const used = new Set<string>();
  let sealedHere = false;
  for (const r of allRecords()) {
    if (r.deleted || !r.path.endsWith(".md")) continue;
    if (isSealed(r.content)) sealedHere = true;
    for (const e of imageEmbeds(r.content)) { const p = imagePathOf(e.target, all); if (p) used.add(p); }
  }
  const sizes = await hubFileSizes();
  const local = new Map(blobs.map((b) => [b.path, b.size]));
  return {
    count: all.length,
    here: blobs.length,
    hereBytes: blobs.reduce((n, b) => n + b.size, 0),
    waiting: blobs.filter((b) => !b.uploaded).length,
    unused: sealedHere ? [] : all.filter((p) => !used.has(p)).sort().map((path) => ({ path, size: local.get(path) ?? sizes[path] })),
    canTellUnused: !sealedHere,
  };
}

export function useImagesVersion(): number {
  const [v, setV] = useState(0);
  useEffect(() => {
    const l = () => setV((x) => x + 1);
    listeners.add(l);
    const off = onSynced(l);
    return () => { listeners.delete(l); off(); };
  }, []);
  return v;
}

// ── the viewer's buttons ──────────────────────────────────────

/** Hand a copy over (the share sheet on a touch screen, a download on the Mac). Call from a tap. */
export async function saveImageCopy(path: string) {
  const blob = await bytesOf(path);
  const file = new File([blob], baseName(path), { type: blob.type });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    navigator.share({ files: [file] }).catch(() => {});
    return;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/** Put the picture on the clipboard (as a PNG, the type every browser takes). Call from a tap. */
export async function copyImage(path: string): Promise<boolean> {
  try {
    const png = (async () => {
      const blob = await bytesOf(path);
      if (blob.type === "image/png") return blob;
      const bmp = await createImageBitmap(blob);
      const c = document.createElement("canvas");
      c.width = bmp.width; c.height = bmp.height;
      c.getContext("2d")!.drawImage(bmp, 0, 0);
      bmp.close();
      return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("no PNG"))), "image/png"));
    })();
    // Safari wants the ClipboardItem made inside the tap, with a promise for the data
    await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
    return true;
  } catch {
    return false;
  }
}

const hasFiles = (dt: DataTransfer | null) => !!dt && [...dt.types].includes("Files");

/** Files dragged over the window: dropped on a note page outside its text they go at the note's end (the editor
    takes a drop on its text itself); dropped anywhere else they're refused, so the window never opens one in the
    app's place. While they're over a note page, `html.files-over` outlines the note. */
function catchDrops() {
  let off: ReturnType<typeof setTimeout> | undefined;
  const target = () => (document.querySelector("dialog[open]") ? undefined : openEditors().pop());
  window.addEventListener("dragover", (e) => {
    if (!hasFiles(e.dataTransfer)) return;
    e.preventDefault();
    const note = target();
    e.dataTransfer!.dropEffect = note ? "copy" : "none";
    document.documentElement.classList.toggle("files-over", !!note);
    clearTimeout(off);
    off = setTimeout(() => document.documentElement.classList.remove("files-over"), 200);
  });
  window.addEventListener("drop", (e) => {
    document.documentElement.classList.remove("files-over");
    if (!hasFiles(e.dataTransfer)) return;
    if (e.defaultPrevented) return; // the editor or the drawing sheet took it
    e.preventDefault();
    const note = target();
    const files = [...(e.dataTransfer?.files ?? [])];
    if (note && files.length) void addImages(note, files, { end: true });
    else if (files.length && !document.querySelector("dialog[open]")) showToast("Open a note to add pictures or files to it");
  });
}

export function startImages() {
  registerImages((note, files, o) => void (files ? addImages(note, files, o) : pickImages(note, o?.any)));
  catchDrops();
  void allBlobs().then((bs) => {
    for (const b of bs) if (isImagePath(b.path)) here.add(b.path);
    notify();
    void uploadImages();
  });
  onSynced(() => { void uploadImages(); void dropFromVault(); });
  window.addEventListener("online", () => void uploadImages());
}
