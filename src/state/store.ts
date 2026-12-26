/* The vault in memory: every file's text, its sync bookkeeping, and the index worked out from them.
   Every change made here goes through writeFile / removeFile / renameFile, which mark the file dirty
   for the next sync. Sync itself uses applyRemote() / settle(). */
import { useSyncExternalStore } from "react";
import { buildIndex, keepLinks, parseDoc, type Doc, type Index } from "../../shared/index.ts";
import { SEED } from "../../shared/seed.ts";
import { isPrivate, isPrivateFile, isSealed, isSealedFile } from "../../shared/private.ts";
import { notesLocked } from "../lib/notelock";
import { basename, touchUpdated, whole, withUpdated } from "../../shared/vault.ts";
import { stampOf } from "../../shared/habits.ts";
import { loadAll, reopen, saveFiles, type FileRec } from "./db";

export type { FileRec };

let files = new Map<string, FileRec>();
let ready = false;
let version = 0;
const docCache = new Map<string, { content: string; mtime: number; doc: Doc }>();

/** `failed`: the files kept on this device couldn't be read (App says so instead of showing a vault without them). */
export interface Snapshot { version: number; ready: boolean; index: Index; failed?: string }
let snap: Snapshot = { version: 0, ready: false, index: buildIndex(new Map()) };

const listeners = new Set<() => void>();
const localListeners = new Set<() => void>();

function rebuild() {
  clearTimeout(lazyTimer);
  const docs = new Map<string, Doc>();
  for (const r of files.values()) {
    if (r.deleted || !r.path.endsWith(".md")) continue;
    const c = docCache.get(r.path);
    if (c && c.content === r.content && c.mtime === r.mtime) { docs.set(r.path, c.doc); continue; }
    const doc = parseDoc(r.path, r.content, r.mtime);
    docCache.set(r.path, { content: r.content, mtime: r.mtime, doc });
    docs.set(r.path, doc);
  }
  for (const p of docCache.keys()) if (!docs.has(p)) docCache.delete(p);
  snap = { version: ++version, ready, index: buildIndex(docs) };
  listeners.forEach((l) => l());
}

// ── persistence (batched) ─────────────────────────────────────
const toPut = new Set<string>();
const toDel = new Set<string>();
let flushTimer = 0;
/** Typing is saved in batches; every other change right away (so leaving the app at once loses nothing). */
function persist(paths: string[], batched = false) {
  for (const p of paths) { if (files.has(p)) { toPut.add(p); toDel.delete(p); } else { toDel.add(p); toPut.delete(p); } }
  clearTimeout(flushTimer);
  if (batched) flushTimer = setTimeout(flush, 300) as unknown as number;
  else void flush();
}
export function flush(): Promise<void> {
  clearTimeout(flushTimer);
  if (!forDisk) return save();
  // one at a time: encrypting takes a moment, and an older text must not be written after a newer one
  tail = tail.then(save);
  return tail;
}
let tail: Promise<void> = Promise.resolve();
/** With the PIN lock on (PLAN.md §58): locked notes as they may be kept on the disk, encrypted. */
let forDisk: ((recs: FileRec[]) => Promise<FileRec[]>) | null = null;
export async function sealOnDisk(f: typeof forDisk): Promise<void> {
  await flush();
  forDisk = f;
}
/** Write these again as they are. */
export async function saveAgain(paths: string[]): Promise<void> { persist(paths); await flush(); }
/** Nothing is left to be saved on this device. */
export const allSaved = () => !toPut.size && !toDel.size;

async function save() {
  if (!persistOn) { toPut.clear(); toDel.clear(); return; }
  const put = [...toPut].map((p) => files.get(p)).filter((r): r is FileRec => !!r);
  const del = [...toDel];
  toPut.clear(); toDel.clear();
  try {
    await saveFiles(forDisk && put.length ? await forDisk(put) : put, del);
    if (failures && (put.length || del.length)) { failures = 0; saveListeners.forEach((l) => l(null)); }
  } catch (e) {
    console.error("Saving to IndexedDB failed", e);
    // still to save, as they are by then (a file may have changed or gone meanwhile): tried again soon, less often
    // while it keeps failing, and with the next change or on leaving the app
    for (const p of [...put.map((r) => r.path), ...del]) { if (files.has(p)) toPut.add(p); else toDel.add(p); }
    reopen();
    failures++;
    clearTimeout(flushTimer);
    flushTimer = setTimeout(flush, Math.min(60_000, 2000 * 2 ** (failures - 1))) as unknown as number;
    saveListeners.forEach((l) => l(e instanceof Error ? e : new Error(String(e))));
  }
}
let failures = 0;
const saveListeners = new Set<(e: Error | null) => void>();
/** When saving on this device fails (each time), and null once it works again. */
export function onSaveTrouble(l: (e: Error | null) => void) { saveListeners.add(l); return () => { saveListeners.delete(l); }; }
if (typeof window !== "undefined") {
  window.addEventListener("pagehide", () => { void flush(); });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") void flush(); });
}

let persistOn = true;
/** Tests: keep everything in memory. */
export function memoryOnly() { persistOn = false; }

/** Load the vault from this device; on the very first run, start from the starter vault. False when what's kept here
    can't be read: that's not a first run, so nothing is started or written (the starter files would go over my
    notes, edits not sent yet included) and the app offers to try again. `waits`: the pauses between tries. */
export async function init(waits = [200, 800, 2000]): Promise<boolean> {
  let recs: FileRec[] = [];
  for (let i = 0; persistOn; i++) {
    try { recs = await loadAll(); break; } catch (e) {
      console.error("Reading IndexedDB failed", e);
      reopen();
      if (i >= waits.length) {
        snap = { ...snap, version: ++version, failed: e instanceof Error ? e.message : String(e) };
        listeners.forEach((l) => l());
        return false;
      }
      await new Promise((r) => setTimeout(r, waits[i]));
    }
  }
  if (recs.length) {
    files = new Map(recs.map((r) => [r.path, r]));
  } else {
    // Seeded files are clean, with the seed as their base: if the vault has the same file, the first sync
    // matches it; if I edited one before connecting, the edit merges onto the vault's copy.
    files = new Map(Object.entries(SEED).map(([path, content]) => [path, { path, content, base: content, dirty: false, mtime: 0, rev: 0 }]));
    persist([...files.keys()]);
  }
  ready = true;
  rebuild();
  return true;
}

// ── reading ───────────────────────────────────────────────────
/** Called after every change to the vault (local or synced). */
export const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const getSnapshot = () => snap;
export const getIndex = () => snap.index;
export function useVault() { return useSyncExternalStore(subscribe, getSnapshot); }
export function useIndex() { return useVault().index; }
export const readFile = (path: string) => { const r = files.get(path); return r && !r.deleted ? r.content : undefined; };
/** A locked page, readable here or not: its text never goes to Claude or Google. */
export const isLocked = (path: string) => { const c = readFile(path); return c != null && (isSealed(c) || isPrivate(c)); };
export const exists = (path: string) => { const r = files.get(path); return !!r && !r.deleted; };
/** True for paths in use or held by an unsynced removal (so a new file doesn't take a name mid-sync). */
export const taken = (path: string) => files.has(path) || [...files.keys()].some((p) => p.toLowerCase() === path.toLowerCase());
export const allRecords = () => [...files.values()];
export const getRecord = (path: string) => files.get(path);

// ── local changes ─────────────────────────────────────────────
export function onLocalChange(l: () => void) { localListeners.add(l); return () => { localListeners.delete(l); }; }
const local = () => localListeners.forEach((l) => l());

/** Synced, or pushed with no reply yet (it may be in the vault): removing it must reach the vault. */
const inVault = (r: FileRec) => !!r.baseSha || r.sent != null;

let lazyTimer = 0;
/** The local time as an `updated:` stamp. */
const nowStamp = () => stampOf(new Date());
let stamping = true;
/** Tests: write files exactly as given, without `updated:` stamps. */
export function noStamps() { stamping = false; }
/** Writes inside `f` aren't stamped `updated:` (the enricher's, like the sync's). */
export function unstamped<T>(f: () => T): T { const was = stamping; stamping = false; try { return f(); } finally { stamping = was; } }
const stamped = (path: string, before: string | undefined, after: string, now: string) => (stamping ? withUpdated(path, before, after, now) : after);

/** A page's text put over a locked note this device holds only encrypted. It would lose the note: from an editor that was
    open when the notes locked (what it had is saved already) or an Undo while the PIN lock is on, and, on a device without
    the passphrase, something added to a body it can't read (the text is still marked as locked). */
const overLocked = (r: FileRec | undefined, content: string) =>
  !!r && !r.deleted && isSealedFile(r.path, r.content) && !isSealedFile(r.path, content) && (notesLocked() || isPrivateFile(r.path, content));

/** Create or change a file. `lazy` (typing in the editor): the index catches up a moment later. */
export function writeFile(path: string, content: string, opts: { lazy?: boolean } = {}) {
  const r = files.get(path);
  if ((r && !r.deleted && r.content === content) || overLocked(r, content)) return;
  content = stamped(path, r && !r.deleted ? r.content : undefined, content, nowStamp());
  const now = Date.now();
  files.set(path, r
    ? { ...r, content, deleted: undefined, dirty: true, mtime: now, rev: r.rev + 1 }
    : { path, content, dirty: true, mtime: now, rev: 1 });
  persist([path], !!opts.lazy);
  clearTimeout(lazyTimer);
  if (opts.lazy && r && !r.deleted) lazyTimer = setTimeout(rebuild, 400) as unknown as number;
  else rebuild();
  local();
}

/** Change several files at once (one rebuild). `whole`: they're whole files (a backup's), so one held only encrypted is replaced too. */
export function writeFiles(changes: { path: string; content: string }[], whole = false) {
  const now = Date.now();
  const touched: string[] = [];
  const stamp = nowStamp();
  for (const change of changes) {
    const { path } = change;
    const r = files.get(path);
    if ((r && !r.deleted && r.content === change.content) || (!whole && overLocked(r, change.content))) continue;
    const content = stamped(path, r && !r.deleted ? r.content : undefined, change.content, stamp);
    files.set(path, r ? { ...r, content, deleted: undefined, dirty: true, mtime: now, rev: r.rev + 1 } : { path, content, dirty: true, mtime: now, rev: 1 });
    touched.push(path);
  }
  if (!touched.length) return;
  persist(touched);
  rebuild();
  local();
}

/** Remove a file. Returns an undo. */
export function removeFile(path: string): () => void {
  return removeFiles([path]);
}

/** Remove several files at once (one index rebuild); the returned function puts them all back. */
export function removeFiles(paths: string[]): () => void {
  const before: FileRec[] = [];
  for (const path of new Set(paths)) {
    const r = files.get(path);
    if (!r || r.deleted) continue;
    before.push({ ...r });
    if (inVault(r)) files.set(path, { ...r, deleted: true, dirty: true, rev: r.rev + 1 });
    else files.delete(path); // never synced: nothing to remove from the vault
  }
  if (!before.length) return () => {};
  const touched = before.map((r) => r.path);
  persist(touched);
  rebuild();
  local();
  return () => {
    for (const r of before) {
      const now = files.get(r.path);
      if (now && !now.deleted) continue; // back already: an edit elsewhere beat the removal, or it was made again
      const rev = (now?.rev ?? r.rev) + 1;
      // the removal reached the vault meanwhile (a sync runs before the toast goes): to the vault this is a new file.
      // With its old base it looked synced and gone there, so the next sync took it away again
      if (!now && inVault(r)) files.set(r.path, { ...r, base: undefined, baseSha: undefined, sent: undefined, dirty: true, rev });
      else files.set(r.path, { ...r, ...(now ? { base: now.base, baseSha: now.baseSha, sent: now.sent } : {}), rev, dirty: r.dirty || !!now });
    }
    persist(touched);
    rebuild();
    local();
  };
}

/** Re-point the [[links]] that open something else since `before`, in every file: each opens what it opened then, where
    that is now (`moved`: old path → new). `names`: what changed its name or place; only links with one of these names are
    looked at. Returns the files changed; the index isn't made again here. */
function repoint(before: Index, moved: Map<string, string>, names: Iterable<string>): string[] {
  const want = new Set([...names].map((n) => n.toLowerCase()));
  const back = new Map([...moved].map(([a, b]) => [b, a]));
  const touched: string[] = [];
  for (const f of files.values()) {
    if (f.deleted || !f.path.endsWith(".md") || !f.content.includes("[[")) continue;
    const next = keepLinks(f.content, { ix: before, path: back.get(f.path) ?? f.path }, { ix: snap.index, path: f.path }, moved, want);
    if (next !== f.content) { files.set(f.path, { ...f, content: next, dirty: true, rev: f.rev + 1 }); touched.push(f.path); }
  }
  return touched;
}

/** Make a file whose name other files may have (a topic: src/state/actions.ts), with every link still opening what it did. */
export function writeNamed(path: string, content: string) {
  const before = snap.index;
  writeFile(path, content);
  const touched = repoint(before, new Map(), [basename(path)]);
  if (!touched.length) return;
  persist(touched);
  rebuild();
  local();
}

/** Rename (or move) a file, a topic with its subtopics, and re-point the [[links]] that open them, in every file. A link to
    another file with the same name (a note and a topic both called Cooking) is left alone. */
export function renameFile(from: string, to: string): boolean {
  const r = files.get(from);
  if (!r || r.deleted || from === to || (exists(to) && from.toLowerCase() !== to.toLowerCase())) return false;
  const content = !stamping || from.startsWith("Topics/") ? r.content : touchUpdated(to, r.content, nowStamp());
  const before = snap.index; // as it was: what each link opened
  const moved = new Map([[from, to]]);
  // remove the old path (kept as a removal if it was synced)
  if (inVault(r)) files.set(from, { ...r, deleted: true, dirty: true, rev: r.rev + 1 });
  else files.delete(from);
  const prev = files.get(to);
  files.set(to, prev ? { ...prev, content, deleted: undefined, dirty: true, mtime: Date.now(), rev: prev.rev + 1 } : { path: to, content, dirty: true, mtime: Date.now(), rev: 1 });
  const touched = [from, to];
  // a topic's subtopic folder moves with it
  if (from.startsWith("Topics/")) {
    const oldDir = from.replace(/\.md$/, "") + "/", newDir = to.replace(/\.md$/, "") + "/";
    for (const f of [...files.values()]) {
      if (f.deleted || !f.path.startsWith(oldDir)) continue;
      const np = newDir + f.path.slice(oldDir.length);
      if (inVault(f)) files.set(f.path, { ...f, deleted: true, dirty: true, rev: f.rev + 1 }); else files.delete(f.path);
      files.set(np, { path: np, content: f.content, dirty: true, mtime: f.mtime, rev: 1 });
      touched.push(f.path, np);
      moved.set(f.path, np);
    }
  }
  rebuild();
  const linked = repoint(before, moved, [...moved].flat().map(basename));
  persist([...touched, ...linked]);
  if (linked.length) rebuild();
  local();
  return true;
}

/** Files whose name has half an emoji in it (names were cut there until 2026-12-25) get the name without it: no address
    can hold such a name, so the page couldn't be opened, and a list with it took the app down on every device. At the
    start and after a sync that brought something (src/boot.tsx). */
export function mendNames(): number {
  let n = 0;
  // a topic before the pages in its folder, which move with it
  const odd = [...files.keys()].filter((p) => whole(p) !== p).sort((a, b) => a.length - b.length);
  for (const from of odd) {
    if (!exists(from)) continue;
    const dot = from.lastIndexOf(".");
    const ext = whole(from.slice(dot)), base = whole(from.slice(0, dot)).trimEnd();
    const name = base.endsWith("/") ? `${base}Untitled` : base;
    let to = name + ext;
    for (let i = 2; taken(to); i++) to = `${name} ${i}${ext}`;
    if (unstamped(() => renameFile(from, to))) n++;
  }
  return n;
}

// ── sync side ─────────────────────────────────────────────────

/** Files from the vault: set text and bookkeeping without marking them dirty. `content: null` removes. */
export function applyRemote(changes: { path: string; content: string | null; sha?: string; dirty?: boolean; base?: string }[]) {
  if (!changes.length) return;
  const now = Date.now();
  for (const c of changes) {
    if (c.content == null) { files.delete(c.path); continue; }
    const r = files.get(c.path);
    files.set(c.path, {
      path: c.path, content: c.content,
      base: c.base ?? c.content, baseSha: c.sha,
      dirty: c.dirty ?? false, mtime: r && r.content === c.content && !r.deleted ? r.mtime : now, rev: (r?.rev ?? 0) + 1,
    });
  }
  persist(changes.map((c) => c.path));
  rebuild();
}

/** Before a push: remember what goes out, in case the reply never comes (the app closed or the connection
    dropped after the vault took it). Saved at once, so it outlasts the app being closed. */
export function markSent(out: { path: string; content: string }[]) {
  const touched: string[] = [];
  for (const o of out) {
    const r = files.get(o.path);
    if (!r || r.deleted) continue;
    files.set(o.path, { ...r, sent: o.content });
    touched.push(o.path);
  }
  if (touched.length) persist(touched);
}

/** After a push: these files now match the vault at `sha`, unless they changed again while it ran.
    Without a `sha` (the new tree couldn't be read back) the next sync finds it; `sent` stays until then. */
export function settle(done: { path: string; rev: number; content: string | null; sha?: string }[]) {
  const touched: string[] = [];
  for (const d of done) {
    const r = files.get(d.path);
    if (!r) continue;
    const sent = d.content != null && !d.sha ? d.content : undefined;
    if (d.content == null) {
      // a removal reached the vault
      if (r.deleted && r.rev === d.rev) files.delete(d.path);
      else files.set(d.path, { ...r, base: undefined, baseSha: undefined, sent: undefined });
    } else if (r.rev === d.rev) {
      files.set(d.path, { ...r, base: d.content, baseSha: d.sha, dirty: false, sent });
    } else {
      files.set(d.path, { ...r, base: d.content, baseSha: d.sha, sent }); // edited meanwhile: stays dirty, merges from here
    }
    touched.push(d.path);
  }
  persist(touched);
  rebuild();
}

/** The same files with other text and nothing to sync: private notes decrypted or locked on this device. `kept`: what's
    on the disk stays (their encrypted text, while the PIN lock has them open). */
export function replaceTexts(changes: { path: string; content: string; base?: string; sent?: string }[], kept = false) {
  const touched: string[] = [];
  for (const c of changes) {
    const r = files.get(c.path);
    if (!r) continue;
    files.set(c.path, { ...r, content: c.content, base: c.base ?? r.base, sent: c.sent ?? r.sent, rev: r.rev + 1 });
    touched.push(c.path);
  }
  if (!touched.length) return;
  if (!kept) persist(touched);
  rebuild();
}

/** Mark files dirty without changing them (a backup import, or a fresh empty vault to fill). */
export function markDirty(paths: string[]) {
  if (!paths.length) return;
  for (const p of paths) { const r = files.get(p); if (r) files.set(p, { ...r, dirty: true, rev: r.rev + 1 }); }
  persist(paths);
  local();
}
