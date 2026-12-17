/* The enricher's steps 1–1c (see run.ts), shared by the vault's GitHub Action (run.ts, on a checkout) and the app
   (src/jobs/enrich.ts, on the device's copy, fetching through the sync service; PLAN.md §43, milestone 177). Nothing
   here touches Node or the DOM: `ctx` reads pages, keeps files and says what's taken. */
import { isRsarchive } from "../shared/books.ts";
import { GENERIC_SUMMARY, importBook } from "./book.ts";
import { buildIndex, parseDoc, type Doc } from "../shared/index.ts";
import { basename, kindOf, guessType, HUB, safeName, setBody, setFrontmatter, splitFrontmatter, uniquePath } from "../shared/vault.ts";
import { fillRecipe } from "../shared/recipes.ts";
import { NO_RECIPE_DATA } from "../shared/recipe-page.ts";
import type { Imported } from "./recipe.ts";
import { shortDescription, type Page } from "./extract.ts";
import { pool } from "./net.ts";
import type { Fetcher } from "./rsarchive/net.ts";

export interface EnrichCtx {
  /** The vault's files (path → text), kept up to date by `save`, `rename` and `remove`. */
  files: Map<string, string>;
  save(path: string, text: string): Promise<void>;
  /** Move a file (its text is saved under the new name right after). */
  rename(from: string, to: string): Promise<void>;
  remove(path: string): Promise<void>;
  /** Whether a path is taken outside `files` (the checkout's other files). */
  exists(path: string): boolean;
  readPage(url: string): Promise<Page>;
  fetcher: Fetcher;
  log(m: string): void;
}

export interface EnrichCounts { enriched: number; recipes: number; books: number; failed: number; errors: string[]; tried: number }

export const MAX_PER_RUN = { links: 40, books: 3 };

export const indexOf = (files: Map<string, string>) =>
  buildIndex(new Map([...files].filter(([p]) => p.endsWith(".md")).map(([p, c]) => [p, parseDoc(p, c)] as [string, Doc])));

/** What's waiting: saved links and recipes to fill in, books to fetch. */
export function pendingWork(files: Map<string, string>) {
  const docs = [...indexOf(files).docs.values()];
  return {
    links: docs.filter((d) => d.kind === "resource" && d.fm.enrich === "pending"),
    recipes: docs.filter((d) => d.kind === "recipe" && d.fm.enrich === "pending"),
    books: docs.filter((d) => d.kind === "resource" && d.fm.book === "pending"),
  };
}

export async function enrich(ctx: EnrichCtx, max = MAX_PER_RUN, only?: { books?: boolean }): Promise<EnrichCounts> {
  const { files, log } = ctx;
  let enriched = 0, failed = 0, recipesDone = 0, booksDone = 0;
  const errors: string[] = [];
  const pending = only?.books ? [] : [...indexOf(files).docs.values()].filter((d) => d.kind === "resource" && d.fm.enrich === "pending").slice(0, max.links);
  // ── 1. saved links ──────────────────────────────────────────
  // only the page's own details; Claude summaries are asked for from a device (PLAN.md §21)
  await pool(pending, 4, async (d) => {
    const url = d.resource?.url;
    let text = files.get(d.path)!;
    if (!url) { await ctx.save(d.path, setFrontmatter(text, { enrich: undefined })); return; }
    try {
      const page = await ctx.readPage(url);
      const fm = d.fm;
      const title = (page.title || "").trim();
      let articlePath: string | undefined;
      // the new name (captured links), then the article file named after it
      let path = d.path;
      if (fm.provisional === true && title) {
        const taken = (p: string) => p !== d.path && (files.has(p) || ctx.exists(p));
        path = uniquePath("Resources", title, taken);
      }
      if (page.markdown && page.markdown.length > 400) {
        articlePath = `${HUB}/articles/${basename(path)}.md`;
        await ctx.save(articlePath, `# ${title || basename(path)}\n\nSource: <${page.url}>\n\n${page.markdown}\n`);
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
        log(`  rename ${d.path} → ${path}`);
        await ctx.rename(d.path, path);
      }
      await ctx.save(path, text);
      enriched++;
      log(`  ✓ ${basename(path)}`);
    } catch (e) {
      failed++;
      const msg = (e as Error).message.slice(0, 120);
      errors.push(`${d.name}: ${msg}`);
      log(`  ✗ ${d.name}: ${msg}`);
      await ctx.save(d.path, setFrontmatter(text, { enrich: "failed", enrichError: msg, provisional: undefined }));
    }
  });

  // ── 1b. recipes ─────────────────────────────────────────────
  const recipes = only?.books ? [] : [...indexOf(files).docs.values()].filter((d) => d.kind === "recipe" && d.fm.enrich === "pending").slice(0, max.links);
  await pool(recipes, 4, async (d) => {
    const url = d.recipe?.source;
    let text = files.get(d.path)!;
    if (!url) { await ctx.save(d.path, setFrontmatter(text, { enrich: undefined })); return; }
    try {
      const page = await ctx.readPage(url);
      const found: Imported | undefined = page.recipe;
      const fm = d.fm;
      const title = (found?.title || page.title || "").trim();
      let path = d.path;
      if (fm.provisional === true && title) {
        const taken = (p: string) => p !== d.path && (files.has(p) || ctx.exists(p));
        path = uniquePath("Recipes", title, taken);
      }
      // no recipe data: the page's text is kept for the recipe, so the app can have Claude copy it out from a device
      const pageText = page.markdown && page.markdown.length > 400 ? page.markdown : page.text;
      let articlePath: string | undefined;
      if (!found && pageText && pageText.length > 100) {
        articlePath = `${HUB}/articles/${basename(path)}.md`;
        await ctx.save(articlePath, `# ${title || basename(path)}\n\nSource: <${page.url}>\n\n${pageText}\n`);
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
        log(`  rename ${d.path} → ${path}`);
        await ctx.rename(d.path, path);
      }
      await ctx.save(path, text);
      if (found) { recipesDone++; log(`  ✓ recipe ${basename(path)}: ${found.ingredients.length} ingredients, ${found.steps.length} steps`); }
      else { failed++; errors.push(`${d.name}: ${why}`); log(`  ✗ recipe ${d.name}: ${why}`); }
    } catch (e) {
      failed++;
      const msg = (e as Error).message.slice(0, 120);
      errors.push(`${d.name}: ${msg}`);
      log(`  ✗ recipe ${d.name}: ${msg}`);
      await ctx.save(d.path, setFrontmatter(text, { enrich: "failed", enrichError: msg, provisional: undefined }));
    }
  });

  // ── 1c. books from rsarchive.org ────────────────────────────
  const bookIx = indexOf(files); // after step 1, which may have renamed a captured link
  const books = [...bookIx.docs.values()].filter((d) => d.kind === "resource" && d.fm.book === "pending").slice(0, max.books);
  for (const d of books) {
    let text = files.get(d.path)!;
    const url = d.resource?.url;
    if (!isRsarchive(url)) {
      failed++;
      errors.push(`${d.name}: not an rsarchive.org link`);
      await ctx.save(d.path, setFrontmatter(text, { book: "failed", bookError: "Only links to rsarchive.org can be made into a book." }));
      continue;
    }
    try {
      log(`  book ${d.name}: ${url}`);
      const r = await importBook(url!, d.name, { fetcher: ctx.fetcher, log });
      // chapters from an earlier import of this book that the new one doesn't have
      for (const p of [...files.keys()]) {
        if (p.startsWith(r.folder + "/") && kindOf(p) === "chapter" && !r.notes.has(p)) {
          await ctx.remove(p);
        }
      }
      for (const [p, note] of r.notes) await ctx.save(p, note);
      const fm = d.fm;
      const missing = Object.fromEntries(Object.entries(r.home.missing).filter(([k]) => fm[k] == null || fm[k] === "" || (k === "summary" && GENERIC_SUMMARY.test(String(fm[k]))) || (k === "type" && fm.type !== "book")));
      const n = r.notes.size;
      text = setFrontmatter(text, {
        ...missing,
        ...r.home.always,
        bookError: r.failed.length ? `${r.failed.length} of ${n + r.failed.length} pages couldn't be read` : undefined,
      });
      await ctx.save(d.path, text);
      booksDone++;
      log(`  ✓ book ${d.name}: ${n} chapters, ${r.book.images.size} images${r.failed.length ? `, ${r.failed.length} pages failed` : ""}`);
    } catch (e) {
      failed++;
      const msg = (e as Error).message.split("\n")[0].slice(0, 160);
      errors.push(`${d.name}: ${msg}`);
      log(`  ✗ book ${d.name}: ${msg}`);
      await ctx.save(d.path, setFrontmatter(text, { book: "failed", bookError: msg }));
    }
  }

  return { enriched, recipes: recipesDone, books: booksDone, failed, errors, tried: pending.length + recipes.length + books.length };
}
