/* Make flashcards with Claude (PLAN.md §16, milestone 65): from this device with its own key only (the model chosen
   for Flashcards, Haiku 5.5 by default; "Harder questions" uses Opus 5.5), structured output. What Claude reads and
   the prompt are shared/cardmaker.ts; the cards kept go into the page's `## Cards` (src/state/cards.ts). */
import { CARDS_SYSTEM, cardsPrompt, draftLine, type CardSource } from "../../shared/cardmaker.ts";
import { OPUS, claudeClient, claudeError, modelFor, recordSpend } from "../lib/claude";

export interface Drafted { line: string; from?: string }

export async function draftCards(s: CardSource, harder: boolean, signal?: AbortSignal): Promise<{ cards: Drafted[]; usd: number; model: string }> {
  const model = harder ? OPUS : modelFor("cards");
  const [{ client, Anthropic }, { zodOutputFormat }, { z }] = await Promise.all([
    claudeClient(), import("@anthropic-ai/sdk/helpers/zod"), import("zod"),
  ]);
  const Out = z.object({
    cards: z.array(z.object({
      type: z.enum(["qa", "cloze"]),
      question: z.string().nullable(),
      answer: z.string().nullable(),
      text: z.string().nullable(),
      from: z.string().nullable(),
    })),
  });
  try {
    const res = await client.messages.parse({
      model,
      max_tokens: 8000,
      system: CARDS_SYSTEM,
      output_config: { effort: harder ? "high" : "medium", format: zodOutputFormat(Out) },
      messages: [{ role: "user", content: cardsPrompt(s, harder) }],
    }, { signal });
    const usd = recordSpend(model, res.usage);
    if (res.stop_reason === "refusal") throw new Error("Claude declined this one");
    if (!res.parsed_output) throw new Error(res.stop_reason === "max_tokens" ? "The cards didn't fit; try a shorter page or one stage" : "The cards didn't come back whole; try again");
    const seen = new Set(s.have);
    const cards = res.parsed_output.cards.flatMap((c) => {
      const line = draftLine(c);
      if (!line || seen.has(line)) return [];
      seen.add(line);
      return [{ line, from: c.from?.trim() || undefined }];
    });
    return { cards, usd, model };
  } catch (e) {
    if (signal?.aborted) throw new Error("Stopped");
    throw claudeError(e, Anthropic);
  }
}
