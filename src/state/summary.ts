/* Summarise a saved link with Claude (PLAN.md §21; the prompt is shared/summary.ts): only when I ask, from this device
   with its own key, the model for "Link summaries" (Haiku 5.5 by default), as a short job (src/state/claudeJobs.ts).
   It writes the summary, `summarized:` (today), suggested topics when the link has none, and the author when it has
   none, with Undo. Never for rsarchive.org links. */
import { isRsarchive } from "../../shared/books.ts";
import { SUMMARY_SYSTEM, articleText, summaryPrompt } from "../../shared/summary.ts";
import { setFrontmatter, todayISO } from "../../shared/vault.ts";
import { claudeClient, claudeError, claudeKey, modelFor, recordSpend } from "../lib/claude";
import { openSheet } from "../lib/sheets";
import { showToast } from "../lib/toast";
import { jobOf, runJob } from "./claudeJobs";
import { getIndex, readFile, writeFile } from "./store";

export const summaryJob = (path: string) => `summary:${path}`;

/** What Claude can read for a link: the saved article text, else its title and the page's description; null if nothing. */
export function summarySource(path: string): { text: string; full: boolean } | null {
  const d = getIndex().docs.get(path);
  const r = d?.resource;
  if (!d || !r?.url) return null;
  const article = typeof d.fm.article === "string" ? readFile(d.fm.article) : undefined;
  const text = article ? articleText(article) : "";
  if (text.length > 200) return { text, full: true };
  const desc = [text, typeof r.summary === "string" ? r.summary : ""].filter(Boolean).join("\n\n").trim();
  return desc ? { text: desc, full: false } : null;
}

/** Ask for a summary. False without a key (the key sheet opens), for rsarchive.org, or while one runs. */
export function summarise(path: string): boolean {
  const d = getIndex().docs.get(path);
  if (!d?.resource?.url || isRsarchive(d.resource.url)) return false;
  if (!claudeKey()) { openSheet({ kind: "claudeKey" }); return false; }
  const had = jobOf(summaryJob(path));
  if (had && !had.error) return false;
  return runJob(summaryJob(path), (progress, signal) => write(path, progress, signal));
}

async function write(path: string, progress: (chars: number) => void, signal: AbortSignal) {
  const ix = getIndex();
  const d = ix.docs.get(path);
  const r = d?.resource;
  if (!d || !r?.url) throw new Error("The link isn't here any more");
  const src = summarySource(path);
  if (!src) throw new Error("Nothing from the page is saved yet: use Fetch details again first");
  const topics = ix.topicOrder.map((id) => { const t = ix.topics.get(id)!; return { id, name: t.name, description: t.description }; });
  const model = modelFor("summary");
  const [{ client, Anthropic }, { zodOutputFormat }, { z }] = await Promise.all([claudeClient(), import("@anthropic-ai/sdk/helpers/zod"), import("zod")]);
  const Described = z.object({ summary: z.string(), topics: z.array(z.string()), author: z.string().nullable() });
  let out: { summary: string; topics: string[]; author: string | null };
  try {
    let chars = 0;
    const stream = client.messages.stream({
      model,
      max_tokens: 2000,
      system: SUMMARY_SYSTEM,
      output_config: { effort: "low", format: zodOutputFormat(Described) },
      messages: [{ role: "user", content: summaryPrompt(topics, { url: r.url, title: d.title, site: r.site, author: r.author, text: src.text }) }],
    }, { signal });
    stream.on("text", (t) => { chars += t.length; progress(chars); });
    const res = await stream.finalMessage();
    recordSpend(model, res.usage);
    if (res.stop_reason === "refusal") throw new Error("Claude declined to summarise this one");
    if (!res.parsed_output?.summary.trim()) throw new Error("No summary came back; try again");
    out = res.parsed_output;
  } catch (e) {
    if (signal.aborted) throw new Error("Stopped");
    throw claudeError(e, Anthropic);
  }
  const before = readFile(path);
  if (before == null) throw new Error("The link was removed meanwhile");
  const now = getIndex();
  const hasTopics = (now.docs.get(path)?.topicRefs.length ?? 0) > 0 || now.topicsOf.has(path);
  const ids = new Set(now.topicOrder);
  const suggested = out.topics.filter((t) => ids.has(t)).slice(0, 3);
  writeFile(path, setFrontmatter(before, {
    summary: out.summary.trim(),
    summarized: todayISO(),
    summarize: undefined,
    suggestedTopics: !hasTopics && suggested.length ? suggested.map((id) => `[[${id}]]`) : undefined,
    author: r.author ?? (out.author?.trim() || undefined),
  }));
  showToast(src.full ? "Summarised" : "Summarised from the page's description (no text from the page was saved)", { label: "Undo", run: () => writeFile(path, before) });
}
