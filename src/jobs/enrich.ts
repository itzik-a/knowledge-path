/* The enricher on the device (PLAN.md §43, milestone 177): once the vault is on the sync service, GitHub's Action no
   longer sees it, so the app fills in saved links and recipes itself, with the same
   steps (enricher/steps.ts), reading pages through the sync service (src/jobs/proxy.ts). Loaded only when something
   waits (src/jobs/start.ts). Its writes aren't stamped `updated:`. A page takes a while to read, and until 2026-12-25 a
   new link's edits meanwhile were lost when it got its name: what's found is now filled into the file as it is then, a
   new name is a rename (the links to it follow, and the page if it's open), and a link whose page is being typed in
   waits for the next run. */
import { enrich, type EnrichCounts } from "../../enricher/steps.ts";
import { readPage } from "../../enricher/extract.ts";
import { setPageFetch } from "../../enricher/net.ts";
import { HUB, isSynced } from "../../shared/vault.ts";
import { follow, readHash } from "../lib/route";
import { currentSheet } from "../lib/sheets";
import { allRecords, readFile, removeFiles, renameFile, unstamped, writeFile } from "../state/store";
import { otherFiles } from "../state/sync";
import { pageViaService } from "./proxy";

setPageFetch(pageViaService);

/** The page is open with the cursor in a field or a sheet over it, or a sheet elsewhere is about it. */
function inUse(path: string): boolean {
  const s = currentSheet();
  if (s && "path" in s && s.path === path) return true;
  const r = readHash();
  if (r.view !== "doc" || r.sub !== path) return false;
  return !!document.querySelector("dialog[open]") || !!document.activeElement?.matches("input, textarea, select, [contenteditable=true]");
}

export async function runEnricher(log: (m: string) => void = () => {}): Promise<EnrichCounts> {
  const files = new Map(allRecords().filter((r) => !r.deleted && isSynced(r.path)).map((r) => [r.path, r.content] as [string, string]));
  const r = await enrich({
    files,
    readPage,
    log,
    exists: (p) => readFile(p) != null || p in otherFiles(),
    read: readFile,
    inUse,
    async save(path, text) { files.set(path, text); unstamped(() => writeFile(path, text)); },
    async rename(from, to) {
      files.delete(from);
      if (unstamped(() => renameFile(from, to))) follow(from, to);
    },
    async remove(p) { files.delete(p); if (readFile(p) != null) removeFiles([p]); },
  });
  if (r.tried) {
    const status = { at: new Date().toISOString(), enriched: r.enriched, recipes: r.recipes, failed: r.failed, error: r.errors.length ? r.errors.slice(0, 3).join(" · ") : undefined, where: "device" };
    unstamped(() => writeFile(`${HUB}/status.json`, JSON.stringify(status, null, 2) + "\n"));
  }
  return r;
}
