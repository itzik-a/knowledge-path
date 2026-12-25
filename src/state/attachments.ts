/* Locked files in vault terms (shared/attachments.ts has the format; PLAN.md §25). A file put in a note is
   encrypted here at once with the vault's files key and kept encrypted in IndexedDB ("blobs"); it goes to the
   vault as it is (the contents API, its own commit) and is decrypted only to be shown, in memory. So this
   device never stores a readable copy, and forgetting the passphrase here locks them at once.

   The files key is made the first time a file is attached (after a sync, so a key another device made is
   used instead), wrapped with the passphrase in `.hub/attachments.json`. Changing the passphrase re-wraps it
   (`rewrapFilesKey`); the files themselves stay as they are. */
import { useEffect, useState } from "react";
import {
  appendAttachments, attachmentEmbed, attachmentEmbeds, fileKind, isAttachmentPath, KEYS_FILE, keyIdOf, keysFile, keysOf,
  newAttachmentPath, newFilesKey, openBytes, removeAttachmentEmbed, sealBytes, unwrapKey, type FileMeta, type KeyEntry,
} from "../../shared/attachments.ts";
import { decryptText, encryptText, isSealed, type Pass } from "../../shared/private.ts";
import { setBody, splitFrontmatter } from "../../shared/vault.ts";
import { registerAttach } from "../lib/attach";
import { insertInEditor } from "../lib/insert";
import { notesLocked } from "../lib/notelock";
import { getPassphrase } from "../lib/passphrase";
import { openSheet } from "../lib/sheets";
import { showToast } from "../lib/toast";
import { allBlobs, deleteBlob, getBlob, putBlob, type BlobRec } from "./db";
import { allRecords, readFile, removeFiles, writeFile } from "./store";
import { deleteVaultFile, fetchVaultFile, vaultConnected, onSynced, otherFiles, putVaultFile, syncNow } from "./sync";
import { HUB_FILE_LIMIT } from "./hubsync";

export { fileKind };
export type { FileMeta };

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

// ── the files key ─────────────────────────────────────────────

/** Keys files: the one the app writes, and any conflict copy of it (two devices that made a key at once). */
const keyFiles = () => allRecords().filter((r) => !r.deleted && r.path.startsWith(".hub/attachments") && r.path.endsWith(".json"));
function allKeys(): KeyEntry[] {
  const seen = new Map<string, KeyEntry>();
  for (const r of keyFiles()) for (const k of keysOf(r.content)) if (!seen.has(k.id)) seen.set(k.id, k);
  return [...seen.values()];
}

/** Keys opened this session, with the passphrase they were opened with. */
const opened = new Map<string, CryptoKey>();
let openedWith: Pass | null = null;

async function keyById(id: string, pass: Pass): Promise<CryptoKey | null> {
  if (openedWith !== pass) { opened.clear(); openedWith = pass; }
  const have = opened.get(id);
  if (have) return have;
  const entry = allKeys().find((k) => k.id === id);
  const key = entry ? await unwrapKey(entry, pass) : null;
  if (key) opened.set(id, key);
  return key;
}

/** The key new files are encrypted with: the vault's (made the first time, after a sync). */
async function currentKey(pass: Pass): Promise<{ id: string; key: CryptoKey }> {
  if (!allKeys().length && vaultConnected()) await syncNow().catch(() => {});
  const keys = allKeys();
  for (const k of keys) {
    const key = await keyById(k.id, pass);
    if (key) return { id: k.id, key };
  }
  if (keys.length) throw new Error("The passphrase on this device doesn't open the vault's files key. Type the current one in Vault & settings → Locked notes.");
  const { entry, key } = await newFilesKey(pass);
  writeFile(KEYS_FILE, keysFile([...keysOf(readFile(KEYS_FILE)), entry]));
  opened.set(entry.id, key);
  return { id: entry.id, key };
}

/** Whether this passphrase opens the vault's files key (true when there's none yet). */
export async function opensFilesKey(pass: Pass): Promise<boolean> {
  const keys = allKeys();
  if (!keys.length) return true;
  for (const k of keys) if (await unwrapKey(k, pass)) return true;
  return false;
}

/** The passphrase changed: the files key is wrapped with the new one (the files stay as they are). Keys the old
    one doesn't open are kept as they were; conflict copies are folded into the one file. */
export async function rewrapFilesKey(oldPass: Pass, newPass: Pass) {
  const files = keyFiles();
  if (!files.length) return;
  const out: KeyEntry[] = [];
  for (const k of allKeys()) {
    const raw = await decryptText(k.key, oldPass);
    out.push(raw == null ? k : { id: k.id, key: await encryptText(raw, newPass) });
  }
  writeFile(KEYS_FILE, keysFile(out));
  const copies = files.map((r) => r.path).filter((p) => p !== KEYS_FILE);
  if (copies.length) removeFiles(copies);
  forgetAttachments();
}

// ── what this device has opened ───────────────────────────────

export interface Opened { meta: FileMeta; blob: Blob; url: string }
export type Reason = "nopass" | "wrong" | "nokey" | "missing" | "damaged" | "offline";
export class FileError extends Error {
  reason: Reason;
  constructor(reason: Reason, msg: string) { super(msg); this.reason = reason; }
}

const cache = new Map<string, Promise<Opened>>();

/** Forget every file opened here and the keys (the passphrase was forgotten or changed). */
export function forgetAttachments() {
  for (const p of cache.values()) p.then((o) => URL.revokeObjectURL(o.url), () => {});
  cache.clear();
  opened.clear();
  openedWith = "";
  notify();
}

/** The encrypted bytes: kept here, else downloaded from the vault (and kept). `fresh`: download again. */
async function sealedBytes(path: string, fresh = false): Promise<{ bytes: Uint8Array; rec: BlobRec }> {
  const rec = await getBlob(path);
  const vaultSha = otherFiles()[path];
  const stale = rec && rec.uploaded && rec.sha && vaultSha && rec.sha !== vaultSha;
  if (rec && !fresh && !stale) return { bytes: new Uint8Array(await rec.blob.arrayBuffer()), rec };
  if (!vaultSha && !rec?.uploaded) {
    if (rec) return { bytes: new Uint8Array(await rec.blob.arrayBuffer()), rec };
    throw new FileError("missing", "This file isn't on this device or in the vault.");
  }
  let blob: Blob;
  try {
    blob = await fetchVaultFile(path);
  } catch (e) {
    if (rec) return { bytes: new Uint8Array(await rec.blob.arrayBuffer()), rec };
    throw new FileError("offline", `Couldn't download it: ${(e as Error).message}`);
  }
  const next: BlobRec = { path, blob, size: blob.size, uploaded: true, added: rec?.added ?? Date.now(), sha: vaultSha };
  await putBlob(next);
  return { bytes: new Uint8Array(await blob.arrayBuffer()), rec: next };
}

async function decrypt(path: string): Promise<Opened> {
  const pass = getPassphrase();
  if (!pass) throw new FileError("nopass", notesLocked() ? "Your locked notes are locked: open them to see it." : "Type your passphrase on this device to open it.");
  let { bytes, rec } = await sealedBytes(path);
  for (let attempt = 0; ; attempt++) {
    const id = keyIdOf(bytes);
    if (!id) throw new FileError("damaged", "This file is damaged.");
    if (!allKeys().some((k) => k.id === id)) {
      if (attempt === 0 && vaultConnected()) { await syncNow().catch(() => {}); continue; }
      throw new FileError("nokey", "The key for this file hasn't reached this device yet. Sync and try again.");
    }
    const key = await keyById(id, pass);
    if (!key) throw new FileError("wrong", "The passphrase on this device doesn't open it. Type the current one in Vault & settings → Locked notes.");
    const out = await openBytes(bytes, key);
    if (out) {
      const blob = new Blob([out.bytes as BlobPart], { type: out.meta.type || "application/octet-stream" });
      return { meta: out.meta, blob, url: URL.createObjectURL(blob) };
    }
    // a copy kept here from before it changed elsewhere: try the vault's once
    if (attempt === 0 && rec.uploaded && path in otherFiles()) { ({ bytes, rec } = await sealedBytes(path, true)); continue; }
    throw new FileError("damaged", "This file couldn't be decrypted: it may be damaged.");
  }
}

/** The file decrypted (in memory, for this session). */
export function openAttachment(path: string): Promise<Opened> {
  let p = cache.get(path);
  if (!p) {
    p = decrypt(path);
    cache.set(path, p);
    p.catch(() => { if (cache.get(path) === p) cache.delete(path); });
  }
  return p;
}

export type FileState = { kind: "loading" } | { kind: "ready"; file: Opened } | { kind: "error"; reason: Reason; message: string };

/** A file's state for showing it; tries again when the passphrase changes or a sync brings something in. */
export function useAttachment(path: string): FileState {
  const [s, setS] = useState<FileState>({ kind: "loading" });
  useEffect(() => {
    let alive = true;
    const look = () => {
      openAttachment(path).then(
        (file) => { if (alive) setS({ kind: "ready", file }); },
        (e: unknown) => { if (alive) setS(e instanceof FileError ? { kind: "error", reason: e.reason, message: e.message } : { kind: "error", reason: "damaged", message: (e as Error).message }); },
      );
    };
    look();
    const again = () => { setS((cur) => { if (cur.kind !== "ready") look(); return cur; }); };
    const reset = () => { if (alive) { setS({ kind: "loading" }); look(); } };
    listeners.add(reset);
    const off = onSynced(again);
    return () => { alive = false; listeners.delete(reset); off(); };
  }, [path]);
  return s;
}

// ── adding, sending, removing ─────────────────────────────────

export const mb = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`);

/** Ask for files with the system's picker (call it from a tap). */
export function pickFiles(accept?: string): Promise<File[]> {
  return new Promise((res) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    if (accept) input.accept = accept;
    input.style.display = "none";
    input.addEventListener("change", () => { res([...(input.files ?? [])]); input.remove(); });
    input.addEventListener("cancel", () => { res([]); input.remove(); });
    document.body.appendChild(input);
    input.click();
  });
}

/** Attach files to a note from a tap: asks for the passphrase first if this device has none. */
export async function attachFromPicker(note: string) {
  if (!getPassphrase()) {
    showToast(notesLocked() ? "Files are encrypted like your locked notes: open those first" : "Files are encrypted with your passphrase: choose one first");
    openSheet({ kind: "private" });
    return;
  }
  const files = await pickFiles();
  if (files.length) await attachFiles(note, files);
}

/** One file encrypted and kept here, for `uploadAttachments` to send. Its path. */
async function keepLocked(bytes: Uint8Array, meta: FileMeta, k: { id: string; key: CryptoKey }): Promise<string> {
  const sealed = await sealBytes(bytes, meta, k.key, k.id);
  let path = newAttachmentPath();
  while (path in otherFiles() || (await getBlob(path))) path = newAttachmentPath();
  await putBlob({ path, blob: new Blob([sealed as BlobPart]), size: sealed.length, uploaded: false, added: Date.now() });
  const blob = new Blob([bytes as BlobPart], { type: meta.type || "application/octet-stream" });
  cache.set(path, Promise.resolve({ meta, blob, url: URL.createObjectURL(blob) }));
  return path;
}

/** A picture kept as a locked file (its note was locked: src/state/images.ts). Throws without a passphrase. */
export async function lockedCopy(blob: Blob, meta: Omit<FileMeta, "size">): Promise<string> {
  const pass = getPassphrase();
  if (!pass) throw new FileError("nopass", "Type your passphrase on this device first.");
  const path = await keepLocked(new Uint8Array(await blob.arrayBuffer()), { ...meta, size: blob.size }, await currentKey(pass));
  notify();
  return path;
}

/** Encrypt files, keep them here, put their embeds in the note (at the cursor while editing, else at the end)
    and send them to the vault. Returns the new paths. */
export async function attachFiles(note: string, files: File[]): Promise<string[]> {
  const pass = getPassphrase();
  if (!pass) { openSheet({ kind: "private" }); return []; }
  const limit = HUB_FILE_LIMIT;
  const big = files.filter((f) => f.size > limit);
  if (big.length) showToast(`${big.map((f) => f.name).join(", ")}: more than the vault takes (${mb(limit)}), not added`);
  const ok = files.filter((f) => f.size <= limit);
  if (!ok.length) return [];
  let k: { id: string; key: CryptoKey };
  try {
    k = await currentKey(pass);
  } catch (e) {
    showToast((e as Error).message);
    return [];
  }
  const paths: string[] = [];
  for (const f of ok) {
    paths.push(await keepLocked(new Uint8Array(await f.arrayBuffer()), { name: f.name || "File", type: f.type, size: f.size }, k));
  }
  const text = paths.map(attachmentEmbed).join("\n");
  if (!insertInEditor(note, text)) {
    const c = readFile(note);
    writeFile(note, c == null ? appendAttachments("", paths) : setBody(c, appendAttachments(splitFrontmatter(c).body, paths)));
  }
  showToast(paths.length === 1 ? "Attached, encrypted" : `Attached ${paths.length} files, encrypted`);
  void uploadAttachments();
  return paths;
}

let uploading: Promise<void> | null = null;

/** Send every locked file kept here that isn't in the vault yet (already encrypted). */
export function uploadAttachments(): Promise<void> {
  if (uploading) return uploading;
  uploading = (async () => {
    try {
      if (!vaultConnected()) return;
      for (const b of await allBlobs()) {
        if (b.uploaded || !isAttachmentPath(b.path)) continue;
        try {
          const sha = await putVaultFile(b.path, b.blob);
          await putBlob({ ...b, uploaded: true, sha });
        } catch (e) {
          showToast(`Couldn't send a locked file to the vault: ${(e as Error).message}. It's kept here and tried again later.`);
          break;
        }
      }
    } finally {
      uploading = null;
    }
  })();
  return uploading;
}

/** Take files away, here and in the vault. Returns how to put them back (while the app is open). */
async function dropFiles(paths: string[]): Promise<() => void> {
  const recs: BlobRec[] = [];
  for (const path of paths) {
    const rec = await getBlob(path);
    const cached = cache.get(path);
    cache.delete(path);
    cached?.then((o) => URL.revokeObjectURL(o.url), () => {});
    await deleteBlob(path);
    if (rec) recs.push(rec);
    if (rec?.uploaded || path in otherFiles()) void deleteVaultFile(path).catch(() => {});
  }
  notify();
  return () => {
    void Promise.all(recs.map((r) => putBlob({ ...r, uploaded: false, sha: undefined }))).then(() => { notify(); void uploadAttachments(); });
  };
}

/** Remove a file and its embed from the note, with one Undo for both. A file kept only in the vault (never
    downloaded here) can't come back with Undo, so it's downloaded first. */
export async function removeAttachment(path: string, note?: string) {
  if (!(await getBlob(path)) && path in otherFiles()) await sealedBytes(path).catch(() => {});
  const before = note ? readFile(note) : undefined;
  if (note && before != null) {
    const { body } = splitFrontmatter(before);
    const next = removeAttachmentEmbed(body, path);
    if (next !== body) writeFile(note, setBody(before, next));
  }
  const undo = await dropFiles([path]);
  showToast("Removed the file", { label: "Undo", run: () => { undo(); if (note && before != null) writeFile(note, before); } });
}

/** Whether any page still embeds this file. */
export const attachmentUsed = (path: string) => allRecords().some((r) => !r.deleted && r.path.endsWith(".md") && r.content.includes(path));

/** Files embedded in these notes and in no other note: they go when the notes are deleted. */
export function attachmentsOnlyIn(paths: string[]): string[] {
  const gone = new Set(paths);
  const mine = new Set<string>();
  const elsewhere = new Set<string>();
  for (const r of allRecords()) {
    if (r.deleted || !r.path.endsWith(".md")) continue;
    for (const p of attachmentEmbeds(r.content)) (gone.has(r.path) ? mine : elsewhere).add(p);
  }
  return [...mine].filter((p) => !elsewhere.has(p));
}

/** Remove the files that go with deleted notes; how to bring them back. */
export async function removeAttachments(paths: string[]): Promise<() => void> {
  for (const p of paths) if (!(await getBlob(p)) && p in otherFiles()) await sealedBytes(p).catch(() => {});
  return paths.length ? dropFiles(paths) : () => {};
}

// ── for settings ──────────────────────────────────────────────

export interface FilesReport { count: number; bytes: number; here: number; waiting: number; unused: string[]; canTellUnused: boolean }

/** How many locked files there are, how big, how many wait to go, and which no note embeds. */
export async function filesReport(): Promise<FilesReport> {
  const blobs = (await allBlobs()).filter((b) => isAttachmentPath(b.path));
  const other = Object.keys(otherFiles()).filter(isAttachmentPath);
  const all = new Set([...blobs.map((b) => b.path), ...other]);
  const used = new Set<string>();
  let sealedHere = false;
  for (const r of allRecords()) {
    if (r.deleted || !r.path.endsWith(".md")) continue;
    if (isSealed(r.content)) sealedHere = true;
    for (const p of attachmentEmbeds(r.content)) used.add(p);
  }
  return {
    count: all.size,
    bytes: blobs.reduce((n, b) => n + b.size, 0),
    here: blobs.length,
    waiting: blobs.filter((b) => !b.uploaded).length,
    unused: sealedHere ? [] : [...all].filter((p) => !used.has(p)).sort(),
    canTellUnused: !sealedHere,
  };
}

/** Remove files no note embeds (after a confirm in the UI). */
export async function removeUnused(paths: string[]): Promise<() => void> {
  return removeAttachments(paths);
}

export function useFilesVersion(): number {
  const [v, setV] = useState(0);
  useEffect(() => {
    const l = () => setV((x) => x + 1);
    listeners.add(l);
    const off = onSynced(l);
    return () => { listeners.delete(l); off(); };
  }, []);
  return v;
}

/** Hand a decrypted copy over (the share sheet on a touch screen, a download on the Mac). Call from a tap. */
export function saveCopy(f: Opened) {
  const file = new File([f.blob], f.meta.name, { type: f.blob.type });
  const touch = matchMedia("(pointer: coarse)").matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    navigator.share({ files: [file] }).catch(() => {});
    return;
  }
  const a = document.createElement("a");
  a.href = f.url;
  a.download = f.meta.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function startAttachments() {
  registerAttach((note) => void attachFromPicker(note));
  void uploadAttachments();
  onSynced(() => void uploadAttachments());
  window.addEventListener("online", () => void uploadAttachments());
}
