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
import { GENERIC_SUMMARY, importBook } from "./book.ts";
import { BRANCH_PREFIX, MAX_AGE_DAYS, branchFor, buildEpub, deleteBranches, epubBranches, pushToBranch, type EpubRequest } from "./epubs.ts";
import { httpFetcher } from "./rsarchive/net.ts";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { buildIndex, parseDoc, type Doc } from "../shared/index.ts";
import {
  basename, kindOf, guessType, HUB, isSynced, safeName, setBody, setFrontmatter, splitFrontmatter, uniquePath,
} from "../shared/vault.ts";
import { fillRecipe } from "../shared/recipes.ts";
import { NO_RECIPE_DATA } from "../shared/recipe-page.ts";
import type { Imported } from "./recipe.ts";
import { readPage, shortDescription } from "./extract.ts";
import { pool } from "./net.ts";
import { isFeedRequestPath } from "../shared/feed.ts";

const args = process.argv.slice(2);
const VAULT = args.includes("--vault") ? args[args.indexOf("--vault") + 1] : ".";
const DRY = args.includes("--dry");
const MAX_PER_RUN = 40;
const MAX_BOOKS_PER_RUN = 3;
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
  const ix = () => buildIndex(new Map([...files].filter(([p]) => p.endsWith(".md")).map(([p, c]) => [p, parseDoc(p, c)] as [string, Doc])));
  const index = ix();
  console.log(`Vault: ${files.size} files.`);

  // ── 1. saved links ──────────────────────────────────────────
  // only the page's own details; Claude summaries are asked for from a device (PLAN.md §21)
  const pending = [...index.docs.values()].filter((d) => d.kind === "resource" && d.fm.enrich === "pending").slice(0, MAX_PER_RUN);
  let enriched = 0, failed = 0;
  const errors: string[] = [];
  await pool(pending, 4, async (d) => {
    const url = d.resource?.url;
    let text = files.get(d.path)!;
    if (!url) { await save(d.path, setFrontmatter(text, { enrich: undefined })); return; }
    try {
      const page = await readPage(url);
      const fm = d.fm;
      const title = (page.title || "").trim();
      let articlePath: string | undefined;
      // the new name (captured links), then the article file named after it
      let path = d.path;
      if (fm.provisional === true && title) {
        const taken = (p: string) => p !== d.path && (files.has(p) || existsSync(join(VAULT, p)));
        path = uniquePath("Resources", title, taken);
      }
      if (page.markdown && page.markdown.length > 400) {
        articlePath = `${HUB}/articles/${basename(path)}.md`;
        await save(articlePath, `# ${title || basename(path)}\n\nSource: <${page.url}>\n\n${page.markdown}\n`);
      }
      text = setFrontmatter(text, {
        title: path !== d.path && safeName(title) !== title ? title : fm.title,
        type: fm.provisional === true ? guessType(url) ?? fm.type : fm.type,
        author: fm.author ?? page.author,
        site: fm.site ?? page.site,
        year: fm.year ?? page.year,
        image: fm.image ?? page.image,
        summary: fm.summary ?? (isRsarchive(url) && GENERIC_SUMMARY.test(page.description ?? "") ? undefined : shortDescription(page.description)),
        article: articlePath ?? fm.article,
        recipe: page.recipe ? true : fm.recipe,
        enrich: "done",
        enrichError: undefined,
        provisional: undefined,
        summarize: undefined, // an old Summarise request: asked from a device now
      });
      if (path !== d.path) {
        console.log(`  rename ${d.path} → ${path}`);
        files.delete(d.path);
        if (!DRY) await rename(join(VAULT, d.path), join(VAULT, path));
      }
      await save(path, text);
      enriched++;
      console.log(`  ✓ ${basename(path)}`);
    } catch (e) {
      failed++;
      const msg = (e as Error).message.slice(0, 120);
      errors.push(`${d.name}: ${msg}`);
      console.warn(`  ✗ ${d.name}: ${msg}`);
      await save(d.path, setFrontmatter(text, { enrich: "failed", enrichError: msg, provisional: undefined }));
    }
  });

  // ── 1b. recipes ─────────────────────────────────────────────
  const recipes = [...index.docs.values()].filter((d) => d.kind === "recipe" && d.fm.enrich === "pending").slice(0, MAX_PER_RUN);
  let recipesDone = 0;
  await pool(recipes, 4, async (d) => {
    const url = d.recipe?.source;
    let text = files.get(d.path)!;
    if (!url) { await save(d.path, setFrontmatter(text, { enrich: undefined })); return; }
    try {
      const page = await readPage(url);
      const found: Imported | undefined = page.recipe;
      const fm = d.fm;
      const title = (found?.title || page.title || "").trim();
      let path = d.path;
      if (fm.provisional === true && title) {
        const taken = (p: string) => p !== d.path && (files.has(p) || existsSync(join(VAULT, p)));
        path = uniquePath("Recipes", title, taken);
      }
      // no recipe data: the page's text is kept for the recipe, so the app can have Claude copy it out from a device
      const pageText = page.markdown && page.markdown.length > 400 ? page.markdown : page.text;
      let articlePath: string | undefined;
      if (!found && pageText && pageText.length > 100) {
        articlePath = `${HUB}/articles/${basename(path)}.md`;
        await save(articlePath, `# ${title || basename(path)}\n\nSource: <${page.url}>\n\n${pageText}\n`);
      }
      const why = found ? undefined : articlePath ? NO_RECIPE_DATA : "nothing readable on the page";
      text = setFrontmatter(text, {
        title: path !== d.path && safeName(title) !== title ? title : fm.title,
        servings: fm.servings ?? found?.servings,
        prep: fm.prep ?? found?.prep,
        cook: fm.cook ?? found?.cook,
        total: fm.total ?? found?.total,
        image: fm.image ?? found?.image ?? page.image,
        site: fm.site ?? page.site,
        author: fm.author ?? found?.author,
        tags: fm.tags ?? (found?.tags.length ? found.tags : undefined),
        article: articlePath ?? fm.article,
        enrich: found ? "done" : "failed",
        enrichError: why,
        provisional: undefined,
      });
      if (found) text = setBody(text, fillRecipe(splitFrontmatter(text).body, found));
      if (path !== d.path) {
        console.log(`  rename ${d.path} → ${path}`);
        files.delete(d.path);
        if (!DRY) await rename(join(VAULT, d.path), join(VAULT, path));
      }
      await save(path, text);
      if (found) { recipesDone++; console.log(`  ✓ recipe ${basename(path)}: ${found.ingredients.length} ingredients, ${found.steps.length} steps`); }
      else { failed++; errors.push(`${d.name}: ${why}`); console.warn(`  ✗ recipe ${d.name}: ${why}`); }
    } catch (e) {
      failed++;
      const msg = (e as Error).message.slice(0, 120);
      errors.push(`${d.name}: ${msg}`);
      console.warn(`  ✗ recipe ${d.name}: ${msg}`);
      await save(d.path, setFrontmatter(text, { enrich: "failed", enrichError: msg, provisional: undefined }));
    }
  });

  // ── 1c. books from rsarchive.org ────────────────────────────
  const bookIx = ix(); // after step 1, which may have renamed a captured link
  const books = [...bookIx.docs.values()].filter((d) => d.kind === "resource" && d.fm.book === "pending").slice(0, MAX_BOOKS_PER_RUN);
  let booksDone = 0;
  for (const d of books) {
    let text = files.get(d.path)!;
    const url = d.resource?.url;
    if (!isRsarchive(url)) {
      failed++;
      errors.push(`${d.name}: not an rsarchive.org link`);
      await save(d.path, setFrontmatter(text, { book: "failed", bookError: "Only links to rsarchive.org can be made into a book." }));
      continue;
    }
    try {
      console.log(`  book ${d.name}: ${url}`);
      const r = await importBook(url!, d.name, { fetcher: httpFetcher({ cacheDir: process.env.RSARCHIVE_CACHE ?? null, log: console.log }), log: console.log });
      // chapters from an earlier import of this book that the new one doesn't have
      for (const p of [...files.keys()]) {
        if (p.startsWith(r.folder + "/") && kindOf(p) === "chapter" && !r.notes.has(p)) {
          files.delete(p);
          if (!DRY) await rm(join(VAULT, p), { force: true });
        }
      }
      for (const [p, note] of r.notes) await save(p, note);
      const fm = d.fm;
      const missing = Object.fromEntries(Object.entries(r.home.missing).filter(([k]) => fm[k] == null || fm[k] === "" || (k === "summary" && GENERIC_SUMMARY.test(String(fm[k]))) || (k === "type" && fm.type !== "book")));
      const n = r.notes.size;
      text = setFrontmatter(text, {
        ...missing,
        ...r.home.always,
        bookError: r.failed.length ? `${r.failed.length} of ${n + r.failed.length} pages couldn't be read` : undefined,
      });
      await save(d.path, text);
      booksDone++;
      console.log(`  ✓ book ${d.name}: ${n} chapters, ${r.book.images.size} images${r.failed.length ? `, ${r.failed.length} pages failed` : ""}`);
    } catch (e) {
      failed++;
      const msg = (e as Error).message.split("\n")[0].slice(0, 160);
      errors.push(`${d.name}: ${msg}`);
      console.warn(`  ✗ book ${d.name}: ${msg}`);
      await save(d.path, setFrontmatter(text, { book: "failed", bookError: msg }));
    }
  }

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
  if (!pending.length && !recipes.length && !books.length && !requests.length) { console.log("Nothing to do."); return; }
  const status = {
    at: new Date().toISOString(), enriched, recipes: recipesDone, books: booksDone, epubs, failed,
    error: errors.length ? errors.slice(0, 3).join(" · ") : undefined,
  };
  await save(`${HUB}/status.json`, JSON.stringify(status, null, 2) + "\n");
  console.log(`Done: ${enriched} filled in, ${recipesDone} recipes, ${booksDone} books, ${epubs} EPUBs, ${failed} failed.`);
}

await main();
