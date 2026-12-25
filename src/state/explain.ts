/* Explain a passage (PLAN.md §16, milestone 60; the prompt and the kept callout are shared/explain.ts): only from this
   device, with its own Claude key (the model chosen for Explain, Sonnet 5.5 by default; streamed), and never from a
   locked page. Keeping an answer
   puts it in the page's notes as a callout, or with the highlight as its comment. */
import { EXPLAIN_SYSTEM, asComment, explainBlock, explainPrompt, withExplanation, type ExplainInput } from "../../shared/explain.ts";
import { addHighlight as addHl, setBody, setFrontmatter, splitFrontmatter } from "../../shared/vault.ts";
import { claudeClient, claudeError, modelFor, recordSpend } from "../lib/claude";
import { showToast } from "../lib/toast";
import { isLocked, readFile, writeFile } from "./store";

/** Ask from this device about a passage on the page `path`; `onText` gets the answer as it comes. Resolves to the whole
    answer and what it cost. */
export async function explainHere(path: string, x: ExplainInput, onText: (soFar: string) => void, signal?: AbortSignal): Promise<{ answer: string; usd: number; model: string }> {
  if (isLocked(path)) throw new Error("Locked notes aren't sent to Claude");
  const { client, Anthropic } = await claudeClient();
  const model = modelFor("explain");
  try {
    let text = "";
    const stream = client.messages.stream({
      model,
      max_tokens: 3000,
      system: EXPLAIN_SYSTEM,
      output_config: { effort: "low" },
      messages: [{ role: "user", content: explainPrompt(x) }],
    }, { signal });
    stream.on("text", (t) => { text += t; onText(text); });
    const res = await stream.finalMessage();
    const usd = recordSpend(model, res.usage);
    if (res.stop_reason === "refusal") throw new Error("Claude declined this one");
    const answer = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
    if (!answer) throw new Error("No answer came back; try again");
    return { answer, usd, model };
  } catch (e) {
    if (signal?.aborted) throw new Error("Stopped");
    throw claudeError(e, Anthropic);
  }
}

/** Put the answer in the page's notes (before its highlights), with Undo. */
export function keepExplanation(path: string, x: ExplainInput, answer: string) {
  const c = readFile(path);
  if (c == null) return;
  const body = splitFrontmatter(c).body;
  writeFile(path, setBody(c, withExplanation(body, explainBlock(x, answer))));
  showToast("Kept in the notes", { label: "Undo", run: () => writeFile(path, c) });
}

/** Highlight the passage with the answer as its comment, with Undo. */
export function highlightWithExplanation(path: string, quote: string, answer: string) {
  const c = readFile(path);
  if (c == null) return;
  writeFile(path, setFrontmatter(setBody(c, addHl(splitFrontmatter(c).body, quote, asComment(answer))), { suggested: undefined }));
  showToast("Highlighted, with Claude's answer as the comment", { label: "Undo", run: () => writeFile(path, c) });
}

