/* The enricher on the device (PLAN.md §43, milestone 177): once the vault is on the sync service, GitHub's Action no
   longer sees it, so the app fills in saved links and recipes and fetches rsarchive.org books itself, with the same
   steps (enricher/steps.ts), reading pages through the sync service (src/jobs/proxy.ts). Loaded only when something
   waits (src/jobs/start.ts). Its writes aren't stamped `updated:`, and a file edited here while its page was being
   read is merged with what the enricher wrote (left for the next run when they clash). */
import { enrich, type EnrichCounts } from "../../enricher/steps.ts";
import { readPage } from "../../enricher/extract.ts";
import { setPageFetch } from "../../enricher/net.ts";
import { HUB, isSynced } from "../../shared/vault.ts";
import { merge3 } from "../lib/vaultsync";
import { allRecords, readFile, removeFiles, unstamped, writeFile } from "../state/store";
import { otherFiles } from "../state/sync";
import { fetcherViaService, pageViaService } from "./proxy";

setPageFetch(pageViaService);

export async function runEnricher(log: (m: string) => void = () => {}): Promise<EnrichCounts> {
  const start = new Map(allRecords().filter((r) => !r.deleted && isSynced(r.path)).map((r) => [r.path, r.content] as [string, string]));
  const files = new Map(start);
  const r = await enrich({
    files,
    readPage,
    fetcher: fetcherViaService({ log }),
    log,
    exists: (p) => readFile(p) != null || p in otherFiles(),
    async save(path, text) {
      files.set(path, text);
      const was = start.get(path);
      const now = readFile(path);
      if (was != null && now == null) return; // deleted here meanwhile
      let out: string | null = text;
      if (was != null && now != null && now !== was) out = merge3(was, now, text);
      if (out == null) { log(`${path} changed here while it was read: next time`); return; }
      unstamped(() => writeFile(path, out));
    },
    async rename(from) {
      files.delete(from);
      if (readFile(from) != null) removeFiles([from]);
      start.delete(from); // its text goes under the new name next, as written

    },
    async remove(p) { files.delete(p); if (readFile(p) != null) removeFiles([p]); },
  });
  if (r.tried) {
    const status = { at: new Date().toISOString(), enriched: r.enriched, recipes: r.recipes, books: r.books, failed: r.failed, error: r.errors.length ? r.errors.slice(0, 3).join(" · ") : undefined, where: "device" };
    unstamped(() => writeFile(`${HUB}/status.json`, JSON.stringify(status, null, 2) + "\n"));
  }
  return r;
}
