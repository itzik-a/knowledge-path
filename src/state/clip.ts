/* Claude on the clipboard (PLAN.md §28; the commands and prompts are shared/clip.ts): asked from this device with its
   own key, the model chosen for "Clipboard" (Haiku 5.5 by default), streamed; only from the launcher's or ⌘K's rows. */
import { CLIP_SYSTEM, clipNote, clipPrompt, type ClipReq } from "../../shared/clip.ts";
import { claudeClient, claudeError, claudeKey, modelFor, modelName, recordSpend } from "../lib/claude";
import { showToast } from "../lib/toast";
import { createNote } from "./actions";
import { removeFiles } from "./store";

/** `onText` gets the answer so far as it comes. */
export async function askClip(r: ClipReq, text: string, onText: (soFar: string) => void, signal?: AbortSignal): Promise<{ answer: string; model: string }> {
  if (!claudeKey()) throw new Error("Add a Claude key on this device first (Vault & settings → Claude).");
  if (!text.trim()) throw new Error("The clipboard has no text");
  const { client, Anthropic } = await claudeClient();
  const model = modelFor("clip");
  try {
    let out = "";
    const stream = client.messages.stream({
      model,
      max_tokens: 3000,
      system: CLIP_SYSTEM,
      output_config: { effort: "low" },
      messages: [{ role: "user", content: clipPrompt(r, text) }],
    }, { signal });
    stream.on("text", (t) => { out += t; onText(out); });
    const res = await stream.finalMessage();
    recordSpend(model, res.usage);
    if (res.stop_reason === "refusal") throw new Error("Claude declined this one");
    const answer = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
    if (!answer) throw new Error("No answer came back; try again");
    return { answer, model };
  } catch (e) {
    if (signal?.aborted) throw new Error("Stopped");
    throw claudeError(e, Anthropic);
  }
}

/** Keep the copied text and the answer as a note in the Inbox, with Undo. */
export function saveClipNote(r: ClipReq, text: string, answer: string, model: string): string {
  const n = clipNote(r, text, answer, modelName(model));
  const path = createNote({ title: n.title, body: n.body });
  showToast("Saved as a note in the Inbox", { label: "Undo", run: () => removeFiles([path]) });
  return path;
}
