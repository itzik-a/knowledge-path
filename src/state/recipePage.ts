/* Read it with Claude (PLAN.md §21; the prompt is shared/recipe-page.ts): a recipe whose page had no recipe data, but
   whose text the vault's Action saved (`article:`), is copied out of that text by Claude from this device with its own
   key (the model for "Recipe from a page", Haiku 5.5 by default), as a short job. The recipe is filled in only where
   it's empty (`fillRecipe`), its servings and times where missing; a recipe saved from a link alone takes the dish's
   name. With Undo. */
import { RECIPE_PAGE_SYSTEM, recipePagePrompt } from "../../shared/recipe-page.ts";
import { fillRecipe } from "../../shared/recipes.ts";
import { articleText } from "../../shared/summary.ts";
import { setBody, setFrontmatter, splitFrontmatter } from "../../shared/vault.ts";
import { claudeClient, claudeError, claudeKey, modelFor, recordSpend } from "../lib/claude";
import { docHref } from "../lib/route";
import { openSheet } from "../lib/sheets";
import { showToast } from "../lib/toast";
import { retitle } from "./actions";
import { jobOf, runJob } from "./claudeJobs";
import { getIndex, readFile, renameFile, writeFile } from "./store";

export const recipePageJob = (path: string) => `recipePage:${path}`;

/** The page text the Action saved for a recipe, if any. */
export function recipePageText(path: string): string | null {
  const a = getIndex().docs.get(path)?.fm.article;
  const t = typeof a === "string" ? readFile(a) : undefined;
  const text = t ? articleText(t) : "";
  return text.length > 100 ? text : null;
}

/** Ask Claude to copy the recipe out of its saved page. False without a key (the key sheet opens) or while one runs. */
export function readRecipePage(path: string): boolean {
  if (!claudeKey()) { openSheet({ kind: "claudeKey" }); return false; }
  const had = jobOf(recipePageJob(path));
  if (had && !had.error) return false;
  return runJob(recipePageJob(path), (progress, signal) => read(path, progress, signal));
}

async function read(path: string, progress: (chars: number) => void, signal: AbortSignal) {
  const d = getIndex().docs.get(path);
  const url = d?.recipe?.source;
  const text = recipePageText(path);
  if (!d || !url || !text) throw new Error("The page's text isn't saved: use Fetch the recipe again first");
  const model = modelFor("recipePage");
  const [{ client, Anthropic }, { zodOutputFormat }, { z }] = await Promise.all([claudeClient(), import("@anthropic-ai/sdk/helpers/zod"), import("zod")]);
  const Extracted = z.object({
    found: z.boolean(),
    title: z.string(),
    intro: z.string().nullable(),
    servings: z.string().nullable(),
    prep: z.string().nullable(),
    cook: z.string().nullable(),
    ingredients: z.array(z.string()),
    steps: z.array(z.string()),
  });
  let x: { found: boolean; title: string; intro: string | null; servings: string | null; prep: string | null; cook: string | null; ingredients: string[]; steps: string[] };
  try {
    let chars = 0;
    const stream = client.messages.stream({
      model,
      max_tokens: 8000,
      system: RECIPE_PAGE_SYSTEM,
      output_config: { effort: "low", format: zodOutputFormat(Extracted) },
      messages: [{ role: "user", content: recipePagePrompt({ url, title: d.title, text }) }],
    }, { signal });
    stream.on("text", (t) => { chars += t.length; progress(chars); });
    const res = await stream.finalMessage();
    recordSpend(model, res.usage);
    if (res.stop_reason === "refusal") throw new Error("Claude declined this one");
    if (!res.parsed_output) throw new Error("The recipe didn't come back whole; try again");
    x = res.parsed_output;
  } catch (e) {
    if (signal.aborted) throw new Error("Stopped");
    throw claudeError(e, Anthropic);
  }
  if (!x.found || (!x.ingredients.length && !x.steps.length)) throw new Error("Claude found no recipe on the page");
  const before = readFile(path);
  if (before == null) throw new Error("The recipe was removed meanwhile");
  const { fm, body } = splitFrontmatter(before);
  const next = setBody(setFrontmatter(before, {
    servings: fm.servings ?? (x.servings || undefined),
    prep: fm.prep ?? (x.prep || undefined),
    cook: fm.cook ?? (x.cook || undefined),
    enrich: "done",
    enrichError: undefined,
    provisional: undefined,
  }), fillRecipe(body, { intro: x.intro ?? undefined, ingredients: x.ingredients, steps: x.steps }));
  writeFile(path, next);
  // a recipe saved from a link alone gets the dish's name
  const to = fm.provisional === true && x.title.trim() ? retitle(path, x.title) : path;
  if (to !== path && location.hash === docHref(path)) { history.replaceState(history.state, "", docHref(to)); window.dispatchEvent(new HashChangeEvent("hashchange")); }
  showToast("The recipe is filled in from its page", {
    label: "Undo",
    run: () => { if (to !== path) renameFile(to, path); writeFile(path, before); },
  });
}
