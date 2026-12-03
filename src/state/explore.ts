/* Explore a topic (PLAN.md §21; the prompt and context are shared/explore.ts): asked from this device with its own
   Claude key, the model for "Explore a topic" (Opus 5.5 by default, effort high), as a job (src/state/claudeJobs.ts)
   so the page can be left meanwhile. The answer is written to `.hub/explore/<topic>.json`, which every device then shows. */
import { EXPLORE_SYSTEM, exploreContext, explorePrompt } from "../../shared/explore.ts";
import { explorePath, RESOURCE_TYPES, type ExploreResult } from "../../shared/vault.ts";
import { claudeClient, claudeError, claudeKey, modelFor, recordSpend } from "../lib/claude";
import { openSheet } from "../lib/sheets";
import { jobOf, runJob } from "./claudeJobs";
import { getIndex, writeFile } from "./store";

export const exploreJob = (topicId: string) => `explore:${topicId}`;

/** Ask Claude about a topic (a question is optional). False without a key (the key sheet opens) or while one runs. */
export function askExplore(topicId: string, ask?: string): boolean {
  if (!claudeKey()) { openSheet({ kind: "claudeKey" }); return false; }
  const had = jobOf(exploreJob(topicId));
  if (had && !had.error) return false;
  return runJob(exploreJob(topicId), (progress, signal) => explore(topicId, ask?.trim() || undefined, progress, signal));
}

async function explore(topicId: string, ask: string | undefined, progress: (chars: number) => void, signal: AbortSignal) {
  const ctx = exploreContext(getIndex(), topicId);
  if (!ctx) throw new Error("The topic isn't here any more");
  const model = modelFor("explore");
  const [{ client, Anthropic }, { zodOutputFormat }, { z }] = await Promise.all([claudeClient(), import("@anthropic-ai/sdk/helpers/zod"), import("zod")]);
  const Explored = z.object({
    answer: z.string().nullable(),
    overview: z.string(),
    subtopics: z.array(z.object({ name: z.string(), why: z.string() })),
    people: z.array(z.object({ name: z.string(), years: z.string(), why: z.string() })),
    timeline: z.array(z.object({ when: z.string(), what: z.string() })),
    questions: z.array(z.string()),
    reads: z.array(z.object({ title: z.string(), author: z.string(), type: z.enum(RESOURCE_TYPES), level: z.enum(["intro", "deeper", "advanced"]), why: z.string() })),
    next: z.string(),
  });
  try {
    let chars = 0;
    const stream = client.messages.stream({
      model,
      max_tokens: 16000,
      system: EXPLORE_SYSTEM,
      output_config: { effort: "high", format: zodOutputFormat(Explored) },
      messages: [{ role: "user", content: explorePrompt(ctx, ask) }],
    }, { signal });
    stream.on("text", (t) => { chars += t.length; progress(chars); });
    const res = await stream.finalMessage();
    recordSpend(model, res.usage);
    if (res.stop_reason === "refusal") throw new Error("Claude declined to answer this one");
    if (res.stop_reason === "max_tokens") throw new Error("The answer came out too long; try again");
    const out = res.parsed_output;
    if (!out) throw new Error("The answer didn't come back whole; try again");
    const result: ExploreResult = { topic: topicId, at: new Date().toISOString(), model: res.model, ask, ...out, answer: out.answer ?? undefined };
    writeFile(explorePath(topicId), JSON.stringify(result, null, 2) + "\n");
  } catch (e) {
    if (signal.aborted) throw new Error("Stopped");
    throw claudeError(e, Anthropic);
  }
}
