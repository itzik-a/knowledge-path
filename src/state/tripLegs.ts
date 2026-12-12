/* Claude's "How do I get there?" (PLAN.md §34): from this device with its own key only, after a tap; Claude searches
   the web for the lines and fares. The prompt and reading its answer are shared/trip-legs.ts. */
import { lastJson } from "../../shared/food-lookup.ts";
import { LEGS_SYSTEM, legsPrompt, readLegs, type AnsweredLeg, type LegAsk } from "../../shared/trip-legs.ts";
import { HAIKU, claudeClient, claudeError, modelFor, recordSpend } from "../lib/claude";

export interface LegsAnswer { legs: AnsweredLeg[]; usd: number; model: string }

export async function askLegs(a: LegAsk, onStep: (s: string) => void, signal?: AbortSignal): Promise<LegsAnswer> {
  const model = modelFor("trips");
  const { client, Anthropic } = await claudeClient();
  // dynamic filtering (the 2026 tools) needs Sonnet or Opus; Haiku gets the plain search
  const tools = model === HAIKU
    ? [{ type: "web_search_20250305" as const, name: "web_search" as const, max_uses: 4 }]
    : [{ type: "web_search_20260209" as const, name: "web_search" as const, max_uses: 5 }];
  type Param = Parameters<typeof client.messages.stream>[0];
  const messages: Param["messages"] = [{ role: "user", content: legsPrompt(a) }];
  let usd = 0;
  try {
    for (let turn = 0; turn < 4; turn++) {
      const stream = client.messages.stream({ model, max_tokens: 4000, system: LEGS_SYSTEM, output_config: { effort: "low" }, tools, messages }, { signal });
      stream.on("contentBlock", (b) => {
        if (b.type !== "server_tool_use") return;
        const q = (b.input as { query?: string }).query;
        if (q) onStep(`Searching “${q}”`);
      });
      const res = await stream.finalMessage();
      usd += recordSpend(model, res.usage);
      if (res.stop_reason === "pause_turn") { messages.push({ role: "assistant", content: res.content }); continue; }
      if (res.stop_reason === "refusal") throw new Error("Claude declined this one");
      const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
      const legs = readLegs(lastJson(text), a.stops.length);
      if (!legs.length) throw new Error("Claude's answer had no legs in it; try again");
      return { legs, usd, model };
    }
    throw new Error("The search took too long; try again");
  } catch (e) {
    if (signal?.aborted) throw new Error("Stopped");
    if (e instanceof Anthropic.BadRequestError && /web[ _-]?search/i.test(e.message)) {
      throw new Error("Web search isn't on for this key's organisation: turn it on in the Claude Console's settings");
    }
    throw claudeError(e, Anthropic);
  }
}
