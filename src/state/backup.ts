/* Back up now (PLAN.md §43, milestone 176): one file of the whole vault, kept outside Cloudflare (the share sheet
   on a touch screen: Files, iCloud Drive; a download on the Mac, which Time Machine keeps). It's sealed with the vault
   key, and carries that key wrapped with the passphrase as the service keeps it, so it opens with the passphrase
   alone, without the service. PDFs and other files go in too when asked (`withFiles`). Restore adds what's missing
   here and puts back what differs, after saying how many, with Undo. */
import { keysFrom, openFileBody, sealFileBody, unwrapMaster, type VaultKeys } from "../../shared/sealed.ts";
import { stampOf } from "../../shared/habits.ts";
import { isSynced } from "../../shared/vault.ts";
import { makeCodec, type Pass } from "../../shared/private.ts";
import { notesLocked } from "../lib/notelock";
import { getPassphrase } from "../lib/passphrase";
import { HubError, hubApi, vaultKeys } from "./hubsync";
import { getBlob } from "./db";
import { readSettings, writeSetting } from "./settings";
import { allRecords, readFile, removeFiles, writeFiles } from "./store";
import { fetchVaultFile, otherFiles, putVaultFile, syncNow } from "./sync";

export const BACKUP_APP = "knowledge-hub-backup";
const ID = "6b6862616b75702d76310000000000ff"; // the sealed body's id (its AAD): "khbakup-v1"
const LAST = "knowledgePath.lastBackup";

interface Head { app: typeof BACKUP_APP; v: 1; at: string; wrapped: string; files: number; big: number; body: string }
interface Inside { files: Record<string, string>; big: Record<string, string> }

const b64 = (b: Uint8Array) => { let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

const lastHere = () => Number(localStorage.getItem(LAST)) || 0;

/** When a backup was last made: on this device, or on any other (`lastBackup` in the synced settings, PLAN.md §49). */
export const lastBackup = (s = readSettings()) => Math.max(lastHere(), Number(s.lastBackup) || 0);

/** Home asks for a backup when the last one is over 30 days old, or there's none; Later holds it back for a week. */
export const LATER_MS = 7 * 86_400_000;
export const backupLate = (last: number, laterUntil: number, now = Date.now()) => now - last > 30 * 86_400_000 && now >= laterUntil;

/** The backup file (and how big the files in it were). */
export async function makeBackup(withFiles: boolean, progress: (s: string) => void = () => {}): Promise<File> {
  const keys = vaultKeys();
  if (!keys) throw new HubError("This device hasn't opened the vault on the sync service", 0);
  const { wrapped } = await hubApi()<{ wrapped: string | null }>("GET", "/v/keys");
  if (!wrapped) throw new HubError("The sync service has no vault key", 404);
  const inside: Inside = { files: {}, big: {} };
  for (const r of allRecords()) if (!r.deleted && isSynced(r.path)) inside.files[r.path] = r.content;
  if (withFiles) {
    const paths = Object.keys(otherFiles());
    let n = 0;
    for (const p of paths) {
      progress(`Files: ${++n} of ${paths.length}`);
      const blob = (await getBlob(p))?.blob ?? (await fetchVaultFile(p));
      inside.big[p] = b64(new Uint8Array(await blob.arrayBuffer()));
    }
  }
  progress("Sealing");
  const body = await sealFileBody(keys, ID, "backup.json", JSON.stringify(inside));
  const at = new Date();
  const head: Head = { app: BACKUP_APP, v: 1, at: at.toISOString(), wrapped, files: Object.keys(inside.files).length, big: Object.keys(inside.big).length, body: b64(body) };
  const stamp = stampOf(at).replace("T", " ").replace(":", ".");
  return new File([JSON.stringify(head)], `Knowledge Hub backup ${stamp}.khbackup`, { type: "application/octet-stream" });
}

export function backupMade(now = Date.now()) {
  localStorage.setItem(LAST, String(now));
  writeSetting("lastBackup", now);
}

/** A backup made here that the other devices don't know of yet (from before 2026-12-23): tell them. */
export function shareLastBackup() {
  const here = lastHere();
  if (here > (Number(readSettings().lastBackup) || 0)) writeSetting("lastBackup", here);
}

export interface Opened { at: string; inside: Inside; add: string[]; change: string[]; bigAdd: string[] }

/** Open a backup with the passphrase (this device's, or one typed). Null: the passphrase doesn't open it. */
export async function openBackup(file: Blob, pass: Pass | null = getPassphrase()): Promise<Opened | null> {
  let head: Head;
  try { head = JSON.parse(await file.text()) as Head; } catch { throw new Error("That isn't a Knowledge Hub backup."); }
  if (head?.app !== BACKUP_APP || !head.wrapped || !head.body) throw new Error("That isn't a Knowledge Hub backup.");
  if (notesLocked()) throw new Error("Open your locked notes first: the backup has them too.");
  if (!pass) return null;
  const master = await unwrapMaster(head.wrapped, pass);
  if (!master) return null;
  let keys: VaultKeys;
  try { keys = await keysFrom(master); } finally { master.fill(0); }
  const { text } = await openFileBody(keys, ID, unb64(head.body));
  const inside = JSON.parse(text) as Inside;
  // one made while the PIN lock was locked has the locked notes encrypted in it
  const codec = makeCodec(() => pass);
  for (const [p, c] of Object.entries(inside.files)) inside.files[p] = await codec.open(p, c);
  const add: string[] = [], change: string[] = [];
  for (const [p, c] of Object.entries(inside.files)) {
    const here = readFile(p);
    if (here == null) add.push(p); else if (here !== c) change.push(p);
  }
  const have = otherFiles();
  return { at: head.at, inside, add, change, bigAdd: Object.keys(inside.big ?? {}).filter((p) => !(p in have)) };
}

/** Put a backup back: missing files added, differing ones as in the backup, missing big files sent. Returns Undo. */
export async function restoreBackup(o: Opened, progress: (s: string) => void = () => {}): Promise<() => void> {
  const before = new Map(o.change.map((p) => [p, readFile(p)!]));
  writeFiles([...o.add, ...o.change].map((p) => ({ path: p, content: o.inside.files[p] })), true);
  let n = 0;
  for (const p of o.bigAdd) {
    progress(`Files: ${++n} of ${o.bigAdd.length}`);
    await putVaultFile(p, new Blob([unb64(o.inside.big[p]) as BlobPart]));
  }
  void syncNow();
  return () => {
    removeFiles(o.add);
    writeFiles([...before].map(([path, content]) => ({ path, content })));
  };
}


