/* The enricher's steps run by the app
   (src/jobs/enrich.ts, on the device's copy, fetching through the sync service; PLAN.md §43, milestone 177). Nothing
   here touches Node or the DOM: `ctx` reads pages, keeps files and says what's taken. */
import { isRsarchive } from "../shared/books.ts";
import { buildIndex, parseDoc, type Doc } from "../shared/index.ts";
import { basename, guessType, safeName, setBody, setFrontmatter, splitFrontmatter, uniquePath } from "../shared/vault.ts";
import { fillRecipe } from "../shared/recipes.ts";
import { articlePathFor } from "../shared/linkread.ts";
import { NO_RECIPE_DATA } from "../shared/recipe-page.ts";
import type { Imported } from "./recipe.ts";
import { shortDescription, type Page } from "./extract.ts";
import { pool } from "./net.ts";

export interface EnrichCtx {
  /** The vault's files (path → text), kept up to date by `save`, `rename` and `remove`. */
  files: Map<string, string>;
  save(path: string, text: string): Promise<void>;
  /** A file's text as it is now (`files` is from the start of the run); undefined once it's gone. */
  read(path: string): string | undefined;
  /** Its page is being typed in: a new name now would take it away. It waits for a later run. */
  inUse?(path: string): boolean;
  /** Move a file, with the links that open it (its text is saved under the new name right after). */
  rename(from: string, to: string): Promise<void>;
  remove(path: string): Promise<void>;
  /** Whether a path is taken outside `files` (the checkout's other files). */
  exists(path: string): boolean;
  readPage(url: string): Promise<Page>;
  log(m: string): void;
}

export interface EnrichCounts { enriched: number; recipes: number; failed: number; errors: string[]; tried: number }

export const MAX_PER_RUN = { links: 40 };

/** The site's own description of itself, which an rsarchive.org page gives as its summary. */
const GENERIC_SUMMARY = /^Rudolf Steiner Archive: An electronic Library/i;

export const indexOf = (files: Map<string, string>) =>
  buildIndex(new Map([...files].filter(([p]) => p.endsWith(".md")).map(([p, c]) => [p, parseDoc(p, c)] as [string, Doc])));

export async function enrich(ctx: EnrichCtx, max = MAX_PER_RUN): Promise<EnrichCounts> {
  const { files, log } = ctx;
  let enriched = 0, failed = 0, recipesDone = 0;
  const errors: string[] = [];
  const waits = (d: Doc) => d.fm.enrich === "pending" && !(d.fm.provisional === true && ctx.inUse?.(d.path));
  /** The link or recipe as it is once its page has been read: meanwhile it may have been edited, here or on another
      device, renamed, deleted or filled in (null: nothing to do, or the next run does it). */
  const asNow = (d: Doc, url: string) => {
    const text = ctx.read(d.path);
    const now = text == null ? null : parseDoc(d.path, text);
    return now?.fm.enrich === "pending" && (now.resource?.url ?? now.recipe?.source) === url ? { text: text!, fm: now.fm } : null;
  };
  const pending = [...indexOf(files).docs.values()].filter((d) => d.kind === "resource" && waits(d)).slice(0, max.links);
  // ── 1. saved links ──────────────────────────────────────────
  // only the page's own details; Claude summaries are asked for from a device (PLAN.md §21)
  await pool(pending, 4, async (d) => {
    const url = d.resource?.url;
    if (!url) { await ctx.save(d.path, setFrontmatter(files.get(d.path)!, { enrich: undefined })); return; }
    try {
      const page = await ctx.readPage(url);
      const now = asNow(d, url);
      if (!now) return;
      const fm = now.fm;
      const title = (page.title || "").trim();
      let articlePath: string | undefined;
      // the new name (captured links), then the article file named after it
      let path = d.path;
      if (fm.provisional === true && title) {
        const taken = (p: string) => p !== d.path && (files.has(p) || ctx.exists(p));
        path = uniquePath("Resources", title, taken);
      }
      if (path !== d.path && ctx.inUse?.(d.path)) return;
      if (page.markdown && page.markdown.length > 400) {
        articlePath = articlePathFor(path, now.fm.article, (p) => files.has(p) || ctx.exists(p));
        await ctx.save(articlePath, `# ${title || basename(path)}\n\nSource: <${page.url}>\n\n${page.markdown}\n`);
      }
      if (path !== d.path) {
        log(`  rename ${d.path} → ${path}`);
        await ctx.rename(d.path, path);
      }
      await ctx.save(path, setFrontmatter(ctx.read(path) ?? now.text, {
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
      }));
      enriched++;
      log(`  ✓ ${basename(path)}`);
    } catch (e) {
      const now = asNow(d, url);
      if (!now) return;
      failed++;
      const msg = (e as Error).message.slice(0, 120);
      errors.push(`${d.name}: ${msg}`);
      log(`  ✗ ${d.name}: ${msg}`);
      await ctx.save(d.path, setFrontmatter(now.text, { enrich: "failed", enrichError: msg, provisional: undefined }));
    }
  });

  // ── 1b. recipes ─────────────────────────────────────────────
  const recipes = [...indexOf(files).docs.values()].filter((d) => d.kind === "recipe" && waits(d)).slice(0, max.links);
  await pool(recipes, 4, async (d) => {
    const url = d.recipe?.source;
    if (!url) { await ctx.save(d.path, setFrontmatter(files.get(d.path)!, { enrich: undefined })); return; }
    try {
      const page = await ctx.readPage(url);
      const now = asNow(d, url);
      if (!now) return;
      const found: Imported | undefined = page.recipe;
      const fm = now.fm;
      const title = (found?.title || page.title || "").trim();
      let path = d.path;
      if (fm.provisional === true && title) {
        const taken = (p: string) => p !== d.path && (files.has(p) || ctx.exists(p));
        path = uniquePath("Recipes", title, taken);
      }
      if (path !== d.path && ctx.inUse?.(d.path)) return;
      // no recipe data: the page's text is kept for the recipe, so the app can have Claude copy it out from a device
      const pageText = page.markdown && page.markdown.length > 400 ? page.markdown : page.text;
      let articlePath: string | undefined;
      if (!found && pageText && pageText.length > 100) {
        articlePath = articlePathFor(path, now.fm.article, (p) => files.has(p) || ctx.exists(p));
        await ctx.save(articlePath, `# ${title || basename(path)}\n\nSource: <${page.url}>\n\n${pageText}\n`);
      }
      const why = found ? undefined : articlePath ? NO_RECIPE_DATA : "nothing readable on the page";
      if (path !== d.path) {
        log(`  rename ${d.path} → ${path}`);
        await ctx.rename(d.path, path);
      }
      let text = setFrontmatter(ctx.read(path) ?? now.text, {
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
      await ctx.save(path, text);
      if (found) { recipesDone++; log(`  ✓ recipe ${basename(path)}: ${found.ingredients.length} ingredients, ${found.steps.length} steps`); }
      else { failed++; errors.push(`${d.name}: ${why}`); log(`  ✗ recipe ${d.name}: ${why}`); }
    } catch (e) {
      const now = asNow(d, url);
      if (!now) return;
      failed++;
      const msg = (e as Error).message.slice(0, 120);
      errors.push(`${d.name}: ${msg}`);
      log(`  ✗ recipe ${d.name}: ${msg}`);
      await ctx.save(d.path, setFrontmatter(now.text, { enrich: "failed", enrichError: msg, provisional: undefined }));
    }
  });

  return { enriched, recipes: recipesDone, failed, errors, tried: pending.length + recipes.length };
}
