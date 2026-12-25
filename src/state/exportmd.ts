/* The vault as plain files. Export as Markdown (Vault & sync → Export): all of it in a .zip, the way it was in the
   GitHub vault, so it opens in Obsidian or any editor (a top folder "Knowledge Hub"; `.hub/` is the app's data, hidden
   in Obsidian). Export backup (Backup and more): the same files as one .json, which Import backup puts back. Locked
   notes and their sketches go in locked, as GitHub kept them (Meld Encrypt's format: Obsidian with that plugin opens
   them with the passphrase); a locked note this device can't seal (no passphrase here, and it isn't sealed already) is
   left out and counted. The food log goes in locked too, also when it isn't locked here (PLAN.md §58). Everything else is plain text: the file is as private as where it's kept. PDFs and other files
   only in the .zip, when asked; attached files (Attachments/*.enc) are encrypted already. */
import { isPrivate, isSealed, makeCodec } from "../../shared/private.ts";
import { isSynced, kindOf, setFrontmatter } from "../../shared/vault.ts";
import { makeZip, type ZipEntry } from "../../shared/zip.ts";
import { notesLocked } from "../lib/notelock";
import { getPassphrase } from "../lib/passphrase";
import { getBlob } from "./db";
import { foodOpen } from "./foodlog";
import { lockedSketches } from "./sketches";
import { allRecords, readFile, writeFiles } from "./store";
import { fetchVaultFile, otherFiles } from "./sync";

export const EXPORT_TOP = "Knowledge Hub";

/** The food log leaves the vault's encryption here, so it goes out locked like a note. */
const toLock = (path: string, text: string) => (kindOf(path) === "food" && !isPrivate(text) ? setFrontmatter(text, { private: true }) : text);
/** Such a day coming back: as the food log is kept here. */
const asKept = (path: string, text: string) => (kindOf(path) === "food" && foodOpen() && isPrivate(text) && !isSealed(text) ? setFrontmatter(text, { private: undefined }) : text);

export interface Exported { file: File; files: number; locked: number; left: string[] }

/** Every file as it may leave this device: the locked ones sealed, and without those that can't be. */
async function outgoing(): Promise<{ texts: { path: string; text: string }[]; locked: number; left: string[] }> {
  if (notesLocked()) throw new Error("Open your locked notes first: they go in encrypted, and so does the food log.");
  const sketches = lockedSketches();
  const codec = makeCodec(getPassphrase, (p) => sketches.has(p));
  const texts: { path: string; text: string }[] = [];
  const left: string[] = [];
  let locked = 0;
  const records = allRecords().filter((r) => !r.deleted && isSynced(r.path)).sort((a, b) => a.path.localeCompare(b.path));
  for (const r of records) {
    const text = await codec.seal(r.path, toLock(r.path, r.content));
    if (text == null) { left.push(r.path); continue; }
    if (text !== r.content || isSealed(text)) locked++;
    texts.push({ path: r.path, text });
  }
  return { texts, locked, left };
}
const today = () => new Date().toISOString().slice(0, 10);

/** One .json with every note, to put back with `openJson`. */
export async function exportJson(): Promise<Exported> {
  const { texts, locked, left } = await outgoing();
  const json = JSON.stringify({ app: "knowledge-path", exportedAt: new Date().toISOString(), files: Object.fromEntries(texts.map((x) => [x.path, x.text])) }, null, 1);
  return { file: new File([json], `knowledge-path-${today()}.json`, { type: "application/json" }), files: texts.length, locked, left };
}

/** Such a file: what isn't here (`add` puts it back), and how many are here with another text. Its locked notes are
    opened when this device has their passphrase, else they stay locked until it's typed in. */
export async function openJson(text: string): Promise<{ missing: number; differ: number; add: () => void }> {
  const j = JSON.parse(text) as { files?: Record<string, unknown> } | null;
  if (!j?.files || typeof j.files !== "object") throw new Error("That isn't a Knowledge Hub backup.");
  if (notesLocked()) throw new Error("Open your locked notes first: the backup has them too.");
  const codec = makeCodec(getPassphrase);
  const add: { path: string; content: string }[] = [];
  let differ = 0;
  for (const [path, c] of Object.entries(j.files)) {
    if (typeof c !== "string") continue;
    const here = readFile(path), content = asKept(path, await codec.open(path, c));
    if (here == null) add.push({ path, content }); else if (here !== content) differ++;
  }
  return { missing: add.length, differ, add: () => writeFiles(add) };
}

export async function exportMarkdown(withFiles: boolean, progress: (s: string) => void = () => {}): Promise<Exported> {
  const enc = new TextEncoder();
  progress("Gathering");
  const { texts, locked, left } = await outgoing();
  const entries: ZipEntry[] = texts.map((x) => ({ name: `${EXPORT_TOP}/${x.path}`, data: enc.encode(x.text) }));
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
  return { file: new File([zip], `${EXPORT_TOP} ${today()}.zip`, { type: "application/zip" }), files, locked, left };
}
