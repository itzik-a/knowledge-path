/* /ask in a note (PLAN.md §21; the prompt and callout are shared/ask.ts): only from this device, with its own Claude
   key and the model chosen for it (Sonnet 5.5 by default), streamed into the sheet. When it's done the answer goes into
   the note where the cursor was (else at the end), with Undo. Nothing goes through the vault; locked notes are never sent. */
import { ASK_SYSTEM, answerBlock, askPrompt } from "../../shared/ask.ts";
import { isPrivate } from "../../shared/private.ts";
import { splitFrontmatter } from "../../shared/vault.ts";
import { claudeClient, claudeError, modelFor, recordSpend } from "../lib/claude";
import { insertInEditor } from "../lib/insert";
import { showToast } from "../lib/toast";
import { setBodyOf } from "./actions";
import { getIndex, readFile, writeFile } from "./store";

/** Ask about a note; `onText` gets the answer as it comes. Throws with a message to show. */
export async function askNote(path: string, question: string, onText: (soFar: string) => void, signal?: AbortSignal): Promise<{ answer: string; usd: number; model: string }> {
  const c = readFile(path);
  if (c == null) throw new Error("The note isn't here any more");
  const { body } = splitFrontmatter(c);
  if (isPrivate(c)) throw new Error("Locked notes aren't sent to Claude");
  const title = getIndex().docs.get(path)?.title ?? path;
  const { client, Anthropic } = await claudeClient();
  const model = modelFor("note");
  try {
    let text = "";
    const stream = client.messages.stream({
      model,
      max_tokens: 8000,
      system: ASK_SYSTEM,
      output_config: { effort: "medium" },
      messages: [{ role: "user", content: askPrompt({ title, text: body }, question) }],
    }, { signal });
    stream.on("text", (t) => { text += t; onText(text); });
    const res = await stream.finalMessage();
    const usd = recordSpend(model, res.usage);
    if (res.stop_reason === "refusal") throw new Error("Claude declined to answer this one");
    const answer = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
    if (!answer) throw new Error("No answer came back; try again");
    return { answer, usd, model };
  } catch (e) {
    if (signal?.aborted) throw new Error("Stopped");
    throw claudeError(e, Anthropic);
  }
}

/** Put the answer in the note: at the editor's cursor when it's open, else at the end; with Undo. */
export function putAnswer(path: string, question: string, answer: string) {
  const before = readFile(path);
  if (before == null) return;
  const block = answerBlock(question, answer);
  if (!insertInEditor(path, block)) {
    const body = splitFrontmatter(before).body;
    setBodyOf(path, `${body.trimEnd()}${body.trim() ? "\n\n" : ""}${block}\n`);
  }
  showToast("Claude's answer is in the note", { label: "Undo", run: () => writeFile(path, before) });
}
