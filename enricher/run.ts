/* The enricher, run by the vault repo's workflow (vault-template/.github/workflows/enrich.yml) after a push:
     node enricher/run.ts --vault <vault dir> [--dry]
   It never asks Claude (PLAN.md §21: summaries, recipes from pages without recipe data, Explore, /ask and profiles
   are asked from a device with its own key); it does what a browser can't: read other sites.
   1. Resources with `enrich: pending` and a url: read the page (title, author, site, image, year, the page's own
      description as the summary, article text → .hub/articles/<name>.md). Captured links (`provisional: true`) are
      renamed to their title. Failures get `enrich: failed`. A saved link whose page has a recipe gets `recipe: true`
      (the app offers to make it a recipe).
   1b. Recipes with `enrich: pending` and a `source`: the page's schema.org Recipe data fills in an empty recipe, its
      servings, times, photo and tags; a recipe saved from a link alone (`provisional: true`) is renamed to the dish's
      name. A page without recipe data keeps its text for the recipe (`article:`, "no recipe data on the page"), so the
      app can have Claude copy it out.
   1c. Resources with `book: pending` (rsarchive.org links, "Make it a book" in the app): the book or lecture
      cycle is fetched (enricher/book.ts) into chapter notes in Books/<Title (GA n)>/, and the resource gets
      book and chapters (and type, author, translator, ga, image, summary if missing).
   2. .hub/requests/*.json: EPUBs of rsarchive.org books (enricher/epubs.ts: built and pushed to a branch epub/<id>,
      never to main; the request says where; branches and requests nobody came for go after a week). The feed's Run
      now requests are the Feed workflow's; any other request is removed.
   3. .hub/status.json: when it ran and what it did.
   It only writes files; the workflow commits them. */
import { existsSync } from "node:fs";
import { isRsarchive } from "../shared/books.ts";
import { BRANCH_PREFIX, MAX_AGE_DAYS, branchFor, buildEpub, deleteBranches, epubBranches, pushToBranch, type EpubRequest } from "./epubs.ts";
import { httpFetcher } from "./rsarchive/net.ts";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { HUB, isSynced } from "../shared/vault.ts";
import { readPage } from "./extract.ts";
import { enrich } from "./steps.ts";
import { isFeedRequestPath } from "../shared/feed.ts";

const args = process.argv.slice(2);
const VAULT = args.includes("--vault") ? args[args.indexOf("--vault") + 1] : ".";
const DRY = args.includes("--dry");
const MAX_EPUBS_PER_RUN = 3;

async function walk(dir: string, base = ""): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(join(dir, base), { withFileTypes: true })) {
    const p = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) { if (!/^(\.git|\.app|node_modules|\.obsidian|\.trash)$/.test(e.name)) out.push(...(await walk(dir, p))); }
    else if (isSynced(p)) out.push(p);
  }
  return out;
}

const files = new Map<string, string>();
async function save(path: string, content: string) {
  files.set(path, content);
  if (DRY) { console.log(`  (dry) would write ${path}`); return; }
  await mkdir(join(VAULT, path, ".."), { recursive: true });
  await writeFile(join(VAULT, path), content);
}

async function main() {
  for (const p of await walk(VAULT)) files.set(p, await readFile(join(VAULT, p), "utf8"));
  console.log(`Vault: ${files.size} files.`);

  // ── 1–1c. saved links, recipes, books (enricher/steps.ts, shared with the app) ──
  const fetcher = httpFetcher({ cacheDir: process.env.RSARCHIVE_CACHE ?? null, log: console.log });
  const r = await enrich({
    files, save, readPage, fetcher, log: console.log,
    exists: (p) => existsSync(join(VAULT, p)),
    async rename(from, to) { files.delete(from); if (!DRY) await rename(join(VAULT, from), join(VAULT, to)); },
    async remove(p) { files.delete(p); if (!DRY) await rm(join(VAULT, p), { force: true }); },
  });
  let failed = r.failed;
  const errors = r.errors;

  // ── 2. requests: explore, EPUBs ─────────────────────────────
  let epubs = 0;
  const requests = [...files.keys()].filter((p) => p.startsWith(`${HUB}/requests/`) && p.endsWith(".json"));
  const liveBranches = new Set<string>();
  for (const r of requests) {
    let req: { kind?: string; topic?: string; ask?: string; at?: string; waiting?: string; error?: string };
    try { req = JSON.parse(files.get(r)!); } catch { req = {}; }
    const done = async () => { files.delete(r); if (!DRY) await rm(join(VAULT, r), { force: true }); };
    // the feed's Run now: answered by the Feed workflow (feed/run.ts) on the feed branch; the app removes it once it
    // sees the answer, and one left behind (the app closed) goes after a week
    if (req.kind === "feed" || isFeedRequestPath(r)) {
      const at = Number((req as { at?: unknown }).at);
      if (!(at > 0) || Date.now() - at > MAX_AGE_DAYS * 86_400_000) await done();
      continue;
    }
    if (req.kind === "epub") {
      const e = req as unknown as EpubRequest;
      const old = e.at && Date.now() - Date.parse(e.at) > MAX_AGE_DAYS * 86_400_000;
      if (old || !e.url) { await done(); continue; } // its branch goes in the clean-up below
      if (e.ready) { liveBranches.add(e.ready.branch); continue; }
      if (e.error || epubs >= MAX_EPUBS_PER_RUN) continue;
      if (!isRsarchive(e.url)) { await save(r, JSON.stringify({ ...e, error: "Only links to rsarchive.org can be made into an EPUB." }, null, 2) + "\n"); continue; }
      try {
        console.log(`  epub ${e.url}`);
        const b = await buildEpub(e.url, { fetcher: httpFetcher({ cacheDir: process.env.RSARCHIVE_CACHE ?? null, log: console.log }), log: console.log });
        const branch = branchFor(r);
        if (!DRY) pushToBranch(VAULT, branch, b.file, b.data, `EPUB: ${b.title}`);
        liveBranches.add(branch);
        const ready = { branch, file: b.file, size: b.data.length, title: b.title, chapters: b.chapters, at: new Date().toISOString() };
        await save(r, JSON.stringify({ ...e, ready, ...(b.failed.length ? { note: `${b.failed.length} pages couldn't be read` } : {}) }, null, 2) + "\n");
        epubs++;
        console.log(`  ✓ epub ${b.file} on ${branch}: ${b.chapters} chapters, ${Math.round(b.data.length / 1024)} KB`);
      } catch (err) {
        failed++;
        const msg = (err as Error).message.split("\n")[0].slice(0, 160);
        errors.push(`EPUB ${e.url}: ${msg}`);
        console.warn(`  ✗ epub ${e.url}: ${msg}`);
        await save(r, JSON.stringify({ ...e, error: msg }, null, 2) + "\n");
      }
      continue;
    }
    // anything else (Explore, /ask and profile requests from before they moved to the device, PLAN.md §21): removed
    await done();
  }

  // EPUB branches whose request is gone (downloaded, cancelled, or a week old)
  if (!DRY) {
    try {
      const stale = epubBranches(VAULT).filter((b) => b.startsWith(BRANCH_PREFIX) && !liveBranches.has(b));
      if (stale.length) { deleteBranches(VAULT, stale); console.log(`  removed ${stale.length} old EPUB branch${stale.length > 1 ? "es" : ""}`); }
    } catch (e) { console.warn(`  EPUB branches: ${(e as Error).message.split("\n")[0]}`); }
  }

  // ── 3. status ───────────────────────────────────────────────
  if (!r.tried && !requests.length) { console.log("Nothing to do."); return; }
  const status = {
    at: new Date().toISOString(), enriched: r.enriched, recipes: r.recipes, books: r.books, epubs, failed,
    error: errors.length ? errors.slice(0, 3).join(" · ") : undefined,
  };
  await save(`${HUB}/status.json`, JSON.stringify(status, null, 2) + "\n");
  console.log(`Done: ${r.enriched} filled in, ${r.recipes} recipes, ${r.books} books, ${epubs} EPUBs, ${failed} failed.`);
}

await main();
