/* Reading a saved link with Claude (PLAN.md §40; the prompts and the article file are shared/linkread.ts), only from
   this device with its own key and only when asked:
   - askLink: a question about the link, answered from its saved article, else from the page, which Claude opens with
     the web fetch tool (the model for "Ask about a link", Sonnet 5.5 by default). When it had to open the page, the
     text that came back is handed back too, so the sheet can save it without a second fetch.
   - fetchArticle: a short job that has Claude open the page once (the model for "Save a page", Haiku 5.5 by default)
     and saves the text the fetch returned as the link's article. Claude doesn't write the article out, so the cost is
     the page read once.
   - saveArticle: writes the article file and points the link at it (`article:`), with Undo; also for pasted text.
   Never for rsarchive.org links (its robots.txt) and never for a locked page. */
import { isRsarchive } from "../../shared/books.ts";
import { answerBlock } from "../../shared/ask.ts";
import { withExplanation } from "../../shared/explain.ts";
import {
  ASK_FETCH_MAX_TOKENS, FETCH_MAX_TOKENS, FETCH_SYSTEM, LINK_ASK_SYSTEM, articleFile, articlePathFor, fetchPrompt, fetchedPage,
  linkAskPrompt, usableArticle, wordCount, type Fetched,
} from "../../shared/linkread.ts";
import { setFrontmatter, splitFrontmatter } from "../../shared/vault.ts";
import { claudeClient, claudeError, claudeKey, modelFor, recordSpend } from "../lib/claude";
import { insertInEditor } from "../lib/insert";
import { openSheet } from "../lib/sheets";
import { showToast } from "../lib/toast";
import { setBodyOf } from "./actions";
import { jobOf, runJob } from "./claudeJobs";
import { summarise } from "./summary";
import { exists, getIndex, readFile, removeFiles, writeFile, writeFiles } from "./store";

export const fetchJob = (path: string) => `fetchArticle:${path}`;

/** A link Claude may read: a saved link with a web address, not rsarchive.org, not locked. */
export function canReadLink(path: string): boolean {
  const d = getIndex().docs.get(path);
  const url = d?.resource?.url;
  return !!url && /^https?:\/\//i.test(url) && !isRsarchive(url) && !d.private;
}

/** The link's saved article text, when there's enough of it to read. */
export function savedArticle(path: string): string {
  const a = getIndex().docs.get(path)?.fm.article;
  return typeof a === "string" ? usableArticle(readFile(a)) : "";
}

type Page = Extract<Fetched, { ok: true }>;
const host = (url: string) => url.replace(/^https?:\/\/(www\.)?/, "").split(/[/?#]/)[0];

/** Ask about a link; `onText` gets the answer as it comes, `onNote` what it's doing ("Reading example.com"). */
export async function askLink(path: string, question: string, onText: (soFar: string) => void, onNote: (note: string) => void, signal?: AbortSignal):
  Promise<{ answer: string; usd: number; model: string; fetched?: Page; fetchError?: string }> {
  const d = getIndex().docs.get(path);
  const url = d?.resource?.url;
  if (!d || !url || !canReadLink(path)) throw new Error("Claude can't read this link");
  const article = savedArticle(path);
  const notes = splitFrontmatter(readFile(path) ?? "").body.replace(/^##\s+highlights[\s\S]*$/im, "");
  const model = modelFor("link");
  const { client, Anthropic } = await claudeClient();
  type Param = Parameters<typeof client.messages.stream>[0];
  const messages: Param["messages"] = [{ role: "user", content: linkAskPrompt({ title: d.title, url, article: article || undefined, notes }, question) }];
  const tools = article ? undefined : [{ type: "web_fetch_20250910" as const, name: "web_fetch" as const, max_uses: 2, max_content_tokens: ASK_FETCH_MAX_TOKENS }];
  let text = "", usd = 0, fetched: Page | undefined, fetchError: string | undefined;
  try {
    for (let turn = 0; turn < 4; turn++) {
      const stream = client.messages.stream({ model, max_tokens: 8000, system: LINK_ASK_SYSTEM, output_config: { effort: "medium" }, ...(tools ? { tools } : {}), messages }, { signal });
      stream.on("text", (t) => { text += t; onText(text); });
      stream.on("contentBlock", (b) => { if (b.type === "server_tool_use") onNote(`Reading ${host(url)}…`); });
      const res = await stream.finalMessage();
      usd += recordSpend(model, res.usage);
      const page = fetchedPage(res.content);
      if (page?.ok) fetched = page; else if (page) fetchError = page.error;
      if (res.stop_reason === "pause_turn") { messages.push({ role: "assistant", content: res.content }); continue; }
      if (res.stop_reason === "refusal") throw new Error("Claude declined to answer this one");
      const answer = text.trim();
      if (!answer) throw new Error("No answer came back; try again");
      return { answer, usd, model, fetched, fetchError: fetched ? undefined : fetchError };
    }
    throw new Error("Reading the page took too long; try again");
  } catch (e) {
    if (signal?.aborted) throw new Error("Stopped");
    if (e instanceof Anthropic.BadRequestError && /web[ _-]?fetch/i.test(e.message)) {
      throw new Error("Web fetch isn't on for this key's organisation: turn it on in the Claude Console's settings");
    }
    throw claudeError(e, Anthropic);
  }
}

/** Keep an answer in the link's notes: at the editor's cursor when it's open, else before the highlights; with Undo. */
export function keepLinkAnswer(path: string, question: string, answer: string) {
  const before = readFile(path);
  if (before == null) return;
  const block = answerBlock(question, answer);
  if (!insertInEditor(path, block)) setBodyOf(path, withExplanation(splitFrontmatter(before).body, block));
  showToast("Claude's answer is in your notes", { label: "Undo", run: () => writeFile(path, before) });
}

/** Save text as the link's article (`article:`), in one write with Undo. `how` words the toast. */
export function saveArticle(path: string, text: string, how: "claude" | "pasted", title?: string, offerSummary = true): boolean {
  const d = getIndex().docs.get(path);
  const before = readFile(path);
  const url = d?.resource?.url;
  if (!d || before == null || !url) return false;
  const file = articlePathFor(path, d.fm.article, exists);
  const oldArticle = readFile(file);
  const content = articleFile(title || d.title, url, text);
  writeFiles([
    { path: file, content },
    { path, content: setFrontmatter(before, { article: file, enrich: d.resource!.enrich === "failed" ? "done" : d.fm.enrich, enrichError: undefined }) },
  ]);
  const words = wordCount(text).toLocaleString("en");
  showToast(`${how === "pasted" ? "Article saved" : "Claude saved it"} · ${words} words`, {
    label: "Undo",
    run: () => {
      if (oldArticle != null) writeFiles([{ path: file, content: oldArticle }, { path, content: before }]);
      else { writeFile(path, before); removeFiles([file]); }
    },
  // the next step, on a tap only: a summary from the text just saved, with topics and tags to suggest
  }, offerSummary ? { label: "Summarise", run: () => { summarise(path); } } : undefined);
  return true;
}

/** Have Claude open the page and save its text. False without a key (the key sheet opens) or while one runs. */
export function fetchArticle(path: string): boolean {
  if (!canReadLink(path)) return false;
  if (!claudeKey()) { openSheet({ kind: "claudeKey" }); return false; }
  const had = jobOf(fetchJob(path));
  if (had && !had.error) return false;
  return runJob(fetchJob(path), (progress, signal) => fetchAndSave(path, progress, signal));
}

async function fetchAndSave(path: string, progress: (chars: number, note?: string) => void, signal: AbortSignal) {
  const url = getIndex().docs.get(path)?.resource?.url;
  if (!url) throw new Error("The link isn't here any more");
  const model = modelFor("fetch");
  const { client, Anthropic } = await claudeClient();
  type Param = Parameters<typeof client.messages.create>[0];
  const messages: Param["messages"] = [{ role: "user", content: fetchPrompt(url) }];
  let page: Fetched | null = null;
  progress(0, `Opening ${host(url)}…`);
  try {
    for (let turn = 0; turn < 3 && !page; turn++) {
      const res = await client.messages.create({
        model, max_tokens: 2000, system: FETCH_SYSTEM, // (thinking counts too: with 400 it could stop before opening the page)
        output_config: { effort: "low" },
        tools: [{ type: "web_fetch_20250910", name: "web_fetch", max_uses: 1, max_content_tokens: FETCH_MAX_TOKENS }],
        messages,
      }, { signal });
      recordSpend(model, res.usage);
      page = fetchedPage(res.content);
      if (res.stop_reason === "pause_turn") { messages.push({ role: "assistant", content: res.content }); continue; }
      if (res.stop_reason === "refusal") throw new Error("Claude declined to open this page");
      break;
    }
  } catch (e) {
    if (signal.aborted) throw new Error("Stopped");
    if (e instanceof Anthropic.BadRequestError && /web[ _-]?fetch/i.test(e.message)) {
      throw new Error("Web fetch isn't on for this key's organisation: turn it on in the Claude Console's settings");
    }
    throw claudeError(e, Anthropic);
  }
  if (!page) throw new Error("Claude didn't open the page; try again");
  if (!page.ok) throw new Error(`Couldn't save it: ${page.error}. Paste the article instead`);
  if (!saveArticle(path, page.text, "claude", page.title)) throw new Error("The link was removed meanwhile");
}
