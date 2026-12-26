/* PDFs (shared/pdfs.ts) and EPUBs (shared/epubs.ts, src/state/epubs.ts): the files themselves live outside the
   text sync, and this file keeps both kinds. PDFs: Added here, a PDF is kept in
   IndexedDB ("blobs") and, when it's at most HUB_FILE_LIMIT, put in the vault (the sync service's file storage);
   a bigger one stays on this device (`pdfLocal: true`). Opened on another device, it's downloaded from the vault
   once and kept. Uploads that couldn't go (offline, not signed in yet) go on the next try: at start, after each
   sync, and when the browser is back online. */
import { useEffect, useState } from "react";
import type { Status } from "../../shared/vault.ts";
import { isPdfPath, pdfOf, pdfLink, pdfPathFor } from "../../shared/pdfs.ts";
import { epubOf, isEpubPath } from "../../shared/epubs.ts";
import { ACTION_MS, showToast } from "../lib/toast";
import { mb } from "../lib/format";
import { createResource, patchResource } from "./actions";
import { allBlobs, deleteBlob, getBlob, putBlob, type BlobRec } from "./db";
import { getIndex } from "./store";
import { HUB_FILE_LIMIT } from "./hubsync";
import { deleteVaultFile, fetchVaultFile, vaultConnected, onSynced, otherFiles, putVaultFile } from "./sync";

/** The biggest PDF the vault takes (the sync service's file storage). */
export const pdfLimit = () => HUB_FILE_LIMIT;


/** Add a PDF: keep it here, make its page (a saved link in Resources/), and send it to the vault if it fits. */
export async function addPdf(file: File, o: { topics?: string[]; status?: Status } = {}): Promise<string> {
  const title = file.name.replace(/\.pdf$/i, "").replace(/[_]+/g, " ").trim() || "Document";
  const kept = new Set((await allBlobs()).map((b) => b.path.toLowerCase()));
  const other = otherFiles();
  const path = pdfPathFor(title, (p) => kept.has(p.toLowerCase()) || p in other);
  const local = file.size > pdfLimit();
  await putBlob({ path, blob: file, size: file.size, uploaded: false, local, added: Date.now() });
  const res = createResource({ title, type: "paper", topics: o.topics ?? [], status: o.status });
  patchResource(res, { pdf: pdfLink(path), pdfSize: file.size, pdfLocal: local || undefined });
  if (local) showToast(`${mb(file.size)} is more than the vault takes (${mb(pdfLimit())}): it's only on this device`);
  else void uploadPending();
  return res;
}

let uploading: Promise<void> | null = null;

/** Send every PDF added here that isn't in the vault yet. */
export function uploadPending(): Promise<void> {
  if (uploading) return uploading;
  uploading = (async () => {
    try {
      if (!vaultConnected()) return;
      for (const b of await allBlobs()) {
        if (b.uploaded || !isBookFile(b.path)) continue;
        if (b.local && b.size > pdfLimit()) continue; // too big for the vault: stays here
        if (!referenced(b.path)) continue; // its page was deleted before it went
        try {
          if (!(await getBlob(b.path))) continue; // taken away meanwhile
          await putVaultFile(b.path, b.blob);
          if (!(await getBlob(b.path))) { await deleteVaultFile(b.path).catch(() => {}); continue; } // while it was being sent
          await putBlob({ ...b, uploaded: true, local: false });
          if (b.local) for (const d of getIndex().docs.values()) {
            if (pdfOf(d.fm) === b.path && d.fm.pdfLocal) patchResource(d.path, { pdfLocal: undefined });
            if (epubOf(d.fm) === b.path && d.fm.epubLocal) patchResource(d.path, { epubLocal: undefined });
          }
          notify();
        } catch (e) {
          showToast(`Couldn't send ${b.path.split("/").pop()} to the vault: ${(e as Error).message}. It's kept here and tried again later.`);
          break;
        }
      }
    } finally {
      uploading = null;
    }
  })();
  return uploading;
}

/** A file this keeps: a PDF or an EPUB. */
const isBookFile = (p: string) => isPdfPath(p) || isEpubPath(p);

/** Does any page in the vault point at this PDF or EPUB? */
const referenced = (path: string) => [...getIndex().docs.values()].some((d) => pdfOf(d.fm) === path || epubOf(d.fm) === path);

/** The PDF's (or EPUB's) bytes: kept here, or downloaded from the vault (and kept). */
export async function loadPdf(path: string): Promise<Blob> {
  const have = await getBlob(path);
  if (have) return have.blob;
  const blob = await fetchVaultFile(path);
  await putBlob({ path, blob, size: blob.size, uploaded: true, added: Date.now() });
  notify();
  return blob;
}

/** Files only in the vault, on their way out once Undo has gone. */
const leaving = new Map<string, ReturnType<typeof setTimeout>>();

/** Take a PDF away, here and in the vault. Returns how to put it back (from memory, while the app is open). One this
    device never downloaded is the vault's only copy as far as it knows: that one goes when Undo no longer shows. (If the
    app closes first it stays in the vault, and Library offers it as a file without a page.) */
export async function removePdf(path: string): Promise<() => void> {
  const rec = await getBlob(path);
  if (!rec) {
    if (!(path in otherFiles())) return () => {};
    clearTimeout(leaving.get(path));
    leaving.set(path, setTimeout(() => {
      leaving.delete(path);
      if (!referenced(path)) void deleteVaultFile(path).catch(() => {});
    }, ACTION_MS + 4000));
    return () => { clearTimeout(leaving.get(path)); leaving.delete(path); notify(); };
  }
  await deleteBlob(path);
  notify();
  if (rec.uploaded || path in otherFiles()) void deleteVaultFile(path).catch(() => {});
  return () => { void putBlob({ ...rec, uploaded: false }).then(() => { notify(); void uploadPending(); }); };
}

/** Deleted a moment ago, still in the vault until Undo has gone. */
export const isLeaving = (path: string) => leaving.has(path);

/** PDFs in the vault without a page here (added in Obsidian, say): give each a saved link. */
export function unlinkedPdfs(): string[] {
  const used = new Set([...getIndex().docs.values()].map((d) => pdfOf(d.fm)).filter(Boolean));
  return Object.keys(otherFiles()).filter((p) => isPdfPath(p) && !used.has(p) && !isLeaving(p)).sort();
}

export function linkPdf(path: string): string {
  const title = path.split("/").pop()!.replace(/\.pdf$/i, "");
  const res = createResource({ title, type: "paper", topics: [] });
  patchResource(res, { pdf: pdfLink(path) });
  return res;
}

// ── what this device has, for the page's status line ──────────
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

export type PdfState = { kind: "loading" } | { kind: "here"; rec: BlobRec } | { kind: "vault" } | { kind: "missing" };

/** Whether this PDF is on this device, in the vault, or neither (too big, added on another device). */
export function usePdfState(path: string | undefined): PdfState {
  const [s, setS] = useState<PdfState>({ kind: "loading" });
  useEffect(() => {
    if (!path) return;
    let alive = true;
    const look = () => void getBlob(path).then((rec) => {
      if (!alive) return;
      setS(rec ? { kind: "here", rec } : path in otherFiles() ? { kind: "vault" } : { kind: "missing" });
    });
    look();
    listeners.add(look);
    const off = onSynced(look);
    return () => { alive = false; listeners.delete(look); off(); };
  }, [path]);
  return s;
}

/** Tell pages showing whether a file is here that it changed (an EPUB added by src/state/epubs.ts). */
export const filesChanged = () => notify();

export function startPdfs() {
  void uploadPending();
  onSynced(() => void uploadPending());
  window.addEventListener("online", () => void uploadPending());
}
