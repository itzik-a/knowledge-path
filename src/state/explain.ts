/* Explain a passage (PLAN.md §16, milestone 60; the prompt and the kept callout are shared/explain.ts): from this
   device with its Claude key (Claude Haiku 5.5, streamed), else through the vault's Action as a request the enricher
   answers. Keeping an answer puts it in the page's notes as a callout, or with the highlight as its comment. */
import { EXPLAIN_PREFIX, EXPLAIN_SYSTEM, asComment, explainBlock, explainPath, explainPrompt, withExplanation, type ExplainInput, type ExplainRequest } from "../../shared/explain.ts";
import { addHighlight as addHl, setBody, setFrontmatter, splitFrontmatter } from "../../shared/vault.ts";
import { HAIKU, claudeClient, claudeError, recordSpend } from "../lib/claude";
import { showToast } from "../lib/toast";
import { readFile, removeFile, writeFile, writeFiles } from "./store";

/** Ask from this device; `onText` gets the answer as it comes. Resolves to the whole answer and what it cost. */
export async function explainHere(x: ExplainInput, onText: (soFar: string) => void, signal?: AbortSignal): Promise<{ answer: string; usd: number }> {
  const { client, Anthropic } = await claudeClient();
  try {
    let text = "";
    const stream = client.messages.stream({
      model: HAIKU,
      max_tokens: 3000,
      system: EXPLAIN_SYSTEM,
      output_config: { effort: "low" },
      messages: [{ role: "user", content: explainPrompt(x) }],
    }, { signal });
    stream.on("text", (t) => { text += t; onText(text); });
    const res = await stream.finalMessage();
    const usd = recordSpend(HAIKU, res.usage);
    if (res.stop_reason === "refusal") throw new Error("Claude declined this one");
    const answer = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
    if (!answer) throw new Error("No answer came back; try again");
    return { answer, usd };
  } catch (e) {
    if (signal?.aborted) throw new Error("Stopped");
    throw claudeError(e, Anthropic);
  }
}

/** Ask through the vault's Action (no key on this device): the request's id. */
export function requestExplain(x: ExplainInput): string {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const req: ExplainRequest = { kind: "explain", ...x, at: new Date().toISOString() };
  writeFiles([{ path: explainPath(id), content: JSON.stringify(req, null, 2) + "\n" }]);
  return id;
}

/** The request as it is now (answered, failed or waiting); undefined once it's gone. */
export function readExplain(id: string): ExplainRequest | undefined {
  const t = readFile(explainPath(id));
  if (!t) return undefined;
  try { return JSON.parse(t) as ExplainRequest; } catch { return undefined; }
}

/** Done with a request (answered or not): it goes from the vault. */
export const forgetExplain = (id: string) => { if (readFile(explainPath(id)) != null) removeFile(explainPath(id)); };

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

/** Requests left behind (the sheet closed before the answer came) are removed by the enricher after a week. */
export const isExplainPath = (p: string) => p.startsWith(EXPLAIN_PREFIX);
