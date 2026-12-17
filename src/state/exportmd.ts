/* Export as Markdown (Vault & sync → Export): the whole vault as plain files in a .zip, the way it was in the GitHub
   vault, so it opens in Obsidian or any editor (a top folder "Knowledge Hub"; `.hub/` is the app's data, hidden in
   Obsidian). Locked notes and their sketches go in locked, as GitHub kept them (Meld Encrypt's format: Obsidian with
   that plugin opens them with the passphrase); a locked note this device can't seal (no passphrase here, and it
   isn't sealed already) is left out and counted. Everything else is plain text: the file is as private as where
   it's kept. PDFs and other files only when asked; attached files (Attachments/*.enc) are encrypted already. */
import { isSealed, makeCodec } from "../../shared/private.ts";
import { isSynced } from "../../shared/vault.ts";
import { makeZip, type ZipEntry } from "../../shared/zip.ts";
import { getPassphrase } from "../lib/passphrase";
import { getBlob } from "./db";
import { lockedSketches } from "./sketches";
import { allRecords } from "./store";
import { fetchVaultFile, otherFiles } from "./sync";

export const EXPORT_TOP = "Knowledge Hub";

export interface Exported { file: File; files: number; locked: number; left: string[] }

export async function exportMarkdown(withFiles: boolean, progress: (s: string) => void = () => {}): Promise<Exported> {
  const enc = new TextEncoder();
  const codec = makeCodec(getPassphrase, (p) => lockedSketches().has(p));
  const entries: ZipEntry[] = [];
  const left: string[] = [];
  let locked = 0;
  const records = allRecords().filter((r) => !r.deleted && isSynced(r.path)).sort((a, b) => a.path.localeCompare(b.path));
  progress("Gathering");
  for (const r of records) {
    const out = await codec.seal(r.path, r.content);
    if (out == null) { left.push(r.path); continue; }
    if (out !== r.content || isSealed(out)) locked++;
    entries.push({ name: `${EXPORT_TOP}/${r.path}`, data: enc.encode(out) });
  }
  const files = entries.length;
  if (withFiles) {
    const paths = Object.keys(otherFiles()).sort();
    let n = 0;
    for (const p of paths) {
      progress(`PDFs and files: ${++n} of ${paths.length}`);
      const blob = (await getBlob(p))?.blob ?? (await fetchVaultFile(p));
      entries.push({ name: `${EXPORT_TOP}/${p}`, data: new Uint8Array(await blob.arrayBuffer()) });
    }
  }
  const zip = await makeZip(entries, (d, of) => { if (d % 50 === 0 || d === of) progress(`Packing: ${d} of ${of}`); });
  const day = new Date().toISOString().slice(0, 10);
  return { file: new File([zip], `${EXPORT_TOP} ${day}.zip`, { type: "application/zip" }), files, locked, left };
}
