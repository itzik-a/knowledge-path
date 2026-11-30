/* Ask Claude for a recipe (shared/recipe-ask.ts): only from this device, with its own Claude key (src/lib/claude.ts),
   the model chosen for recipes (Sonnet 5.5 by default) with structured output, streamed so the sheet can show the dish's name while it's written.
   Nothing goes through the vault; only what I typed and the names of my recipes go, to Anthropic alone. */
import { RECIPE_ASK_SYSTEM, recipeAskPrompt, writtenRecipe, type RecipeAsk, type WrittenRecipe } from "../../shared/recipe-ask.ts";
import { claudeClient, claudeError, modelFor, modelName, recordSpend } from "../lib/claude";
import { docHref, go } from "../lib/route";
import { showToast } from "../lib/toast";
import { createRecipe } from "./actions";
import { getIndex, removeFile } from "./store";

/** The names of the recipes I keep (sent as a hint of taste). */
export const recipeNames = () => [...getIndex().docs.values()].filter((d) => d.kind === "recipe").map((d) => d.title);

/** Write a recipe; `onTitle` gets the dish's name as soon as it's in the stream. Throws with a message to show. */
export async function askRecipe(a: RecipeAsk, onTitle: (t: string) => void, signal?: AbortSignal): Promise<{ recipe: WrittenRecipe; usd: number; model: string }> {
  const model = modelFor("recipe");
  const [{ client, Anthropic }, { zodOutputFormat }, { z }] = await Promise.all([
    claudeClient(), import("@anthropic-ai/sdk/helpers/zod"), import("zod"),
  ]);
  const Written = z.object({
    cannot: z.string().nullable(),
    title: z.string(),
    intro: z.string().nullable(),
    servings: z.string().nullable(),
    prep: z.number().nullable(),
    cook: z.number().nullable(),
    tags: z.array(z.string()),
    ingredients: z.array(z.string()),
    steps: z.array(z.string()),
    notes: z.string().nullable(),
  });
  try {
    let json = "";
    let named = false;
    const stream = client.messages.stream({
      model,
      max_tokens: 6000,
      system: RECIPE_ASK_SYSTEM,
      output_config: { effort: "low", format: zodOutputFormat(Written) },
      messages: [{ role: "user", content: recipeAskPrompt(a) }],
    }, { signal });
    stream.on("text", (t) => {
      json += t;
      if (named) return;
      const m = json.match(/"title"\s*:\s*"((?:[^"\\]|\\.)*)"/);
      if (m) { named = true; try { onTitle(JSON.parse(`"${m[1]}"`) as string); } catch { /* a half-written escape */ } }
    });
    const res = await stream.finalMessage();
    const usd = recordSpend(model, res.usage);
    if (res.stop_reason === "refusal") throw new Error("Claude declined this one");
    if (res.stop_reason === "max_tokens") throw new Error("The recipe came out too long; try asking for something simpler");
    const out = res.parsed_output;
    if (!out) throw new Error("The recipe didn't come back whole; try again");
    if (out.cannot?.trim()) throw new Error(out.cannot.trim());
    if (!out.ingredients.length || !out.steps.length) throw new Error("No recipe came back; try describing it differently");
    return { recipe: out, usd, model };
  } catch (e) {
    if (signal?.aborted) throw new Error("Stopped");
    throw claudeError(e, Anthropic);
  }
}

/** Save a written recipe as a new recipe file and open it, with Undo. */
export function saveAskedRecipe(r: WrittenRecipe, asked: string, topics: string[], model: string): string {
  const w = writtenRecipe(r, asked, modelName(model));
  const path = createRecipe({ title: w.title, topics, body: w.body, more: w.more });
  go(docHref(path));
  showToast("Recipe saved", { label: "Undo", run: () => { removeFile(path); go("#recipes"); } });
  return path;
}
