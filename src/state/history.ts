/* History on the sync service (PLAN.md §43, milestone 176): a file's earlier versions (kept 90 days, one per 10
   minutes of editing) and files deleted in that time. Everything is sealed on the service: a version is fetched and
   opened here with the vault key (a locked note's text then with the passphrase). Restoring writes it as a new
   change, with Undo; the version it replaces is kept like any other. */
import { fileIdOf, openFileBody } from "../../shared/sealed.ts";
import { makeCodec } from "../../shared/private.ts";
import { isSynced } from "../../shared/vault.ts";
import { getPassphrase } from "../lib/passphrase";
import { showToast } from "../lib/toast";
import { HubError, hubApi, vaultKeys } from "./hubsync";
import { readFile, removeFiles, writeFile } from "./store";
import { lockedSketches } from "./sketches";
import { syncNow } from "./sync";

export interface VersionInfo { ver: number; at: number; size: number; current: boolean }
export interface DeletedInfo { id: string; at: number; last: number; path: string }

const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const keysHere = () => { const k = vaultKeys(); if (!k) throw new HubError("This device hasn't opened the vault on the sync service", 0); return k; };
const codec = () => makeCodec(getPassphrase, (p) => lockedSketches().has(p));

/** A file's versions, newest first (the current one first, unless it's deleted). */
export async function versionsOf(path: string): Promise<VersionInfo[]> {
  const id = await fileIdOf(keysHere(), path);
  const r = await hubApi()<{ current: { ver: number; at: number; size: number } | null; versions: { ver: number; at: number; size: number }[] }>("GET", `/v/versions?id=${id}`);
  const out: VersionInfo[] = [];
  if (r.current && r.current.size > 0) out.push({ ...r.current, current: true });
  for (const v of r.versions) if (v.size > 0 && v.ver !== r.current?.ver) out.push({ ...v, current: false });
  return out;
}

async function openVersion(id: string, ver: number): Promise<{ path: string; text: string }> {
  const r = await hubApi()<{ body: string | null }>("GET", `/v/version?id=${id}&ver=${ver}`);
  if (!r.body) throw new HubError("That version is gone from the sync service", 404);
  const o = await openFileBody(keysHere(), id, unb64u(r.body));
  return { path: o.path, text: await codec().open(o.path, o.text) };
}

/** One version's text (a locked note's opened with the passphrase when it's here). */
export async function versionText(path: string, ver: number): Promise<string> {
  return (await openVersion(await fileIdOf(keysHere(), path), ver)).text;
}

/** Put an earlier version back (as a new change), with Undo. */
export function restoreVersion(path: string, text: string, at: number) {
  const before = readFile(path);
  writeFile(path, text);
  void syncNow();
  showToast(`Put back the version from ${new Date(at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}`, {
    label: "Undo",
    run: () => { if (before == null) removeFiles([path]); else writeFile(path, before); },
  });
}

/** Files deleted in the last 90 days, newest first, with their names (each opened here: `max` of them). */
export async function deletedFiles(max = 60): Promise<DeletedInfo[]> {
  const r = await hubApi()<{ deleted: { id: string; at: number; last: number }[] }>("GET", "/v/deleted");
  const out: DeletedInfo[] = [];
  for (const d of r.deleted.slice(0, max)) {
    try {
      const r2 = await hubApi()<{ body: string | null }>("GET", `/v/version?id=${d.id}&ver=${d.last}`);
      if (!r2.body) continue;
      const o = await openFileBody(keysHere(), d.id, unb64u(r2.body));
      if (readFile(o.path) != null || !isSynced(o.path)) continue; // made again since; a big file's chunks go with it
      out.push({ ...d, path: o.path });
    } catch { /* not this vault's key, or gone */ }
  }
  return out;
}

/** Bring a deleted file back (its last kept version), with Undo. */
export async function restoreDeleted(d: DeletedInfo) {
  const { text } = await openVersion(d.id, d.last);
  writeFile(d.path, text);
  void syncNow();
  showToast(`${d.path.split("/").pop()!.replace(/\.md$/, "")} is back`, { label: "Undo", run: () => removeFiles([d.path]) });
}
