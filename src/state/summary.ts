/* Summarise a saved link with Claude (PLAN.md §21; the prompt is shared/summary.ts): only when I ask, from this device
   with its own key, the model for "Link summaries" (Haiku 5.5 by default), as a short job (src/state/claudeJobs.ts).
   It writes the summary, `summarized:` (today), suggested topics it isn't filed under and suggested tags from the
   library's own (chips to tap; nothing is filed by Claude), and the author when it has none, with Undo. Never for rsarchive.org links. */
import { isRsarchive } from "../../shared/books.ts";
import { SUMMARY_SYSTEM, articleText, pickSuggestions, summaryPrompt, SUMMARY_TAGS } from "../../shared/summary.ts";
import type { Index } from "../../shared/index.ts";
import { setFrontmatter, splitFrontmatter, strList, todayISO } from "../../shared/vault.ts";
import { claudeClient, claudeError, claudeKey, modelFor, recordSpend } from "../lib/claude";
import { openSheet } from "../lib/sheets";
import { showToast } from "../lib/toast";
import { jobOf, runJob } from "./claudeJobs";
import { getIndex, readFile, writeFile } from "./store";

export const summaryJob = (path: string) => `summary:${path}`;

/** The library's tags for Claude to pick from, most used first: only tags some page that isn't locked uses. */
export function libraryTags(ix: Index): string[] {
  return [...ix.tags.entries()]
    .map(([tag, paths]) => [tag, paths.filter((p) => !ix.docs.get(p)?.private).length] as const)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, SUMMARY_TAGS)
    .map(([tag]) => tag);
}

/** The topic ids a page is filed under (its `topics:` and what links or tags put it in). */
const filedUnder = (ix: Index, path: string) => [...new Set(ix.topicsOf.get(path) ?? [])];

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

/** Ask for a summary. False without a key (the key sheet opens), for rsarchive.org, a locked link, or while one runs. */
export function summarise(path: string): boolean {
  const d = getIndex().docs.get(path);
  if (!d?.resource?.url || d.private || isRsarchive(d.resource.url)) return false;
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
  const ctx = { filed: filedUnder(ix, path), tags: libraryTags(ix), hasTags: d.tags };
  const model = modelFor("summary");
  const [{ client, Anthropic }, { zodOutputFormat }, { z }] = await Promise.all([claudeClient(), import("@anthropic-ai/sdk/helpers/zod"), import("zod")]);
  const Described = z.object({ summary: z.string(), topics: z.array(z.string()), tags: z.array(z.string()), author: z.string().nullable() });
  let out: { summary: string; topics: string[]; tags: string[]; author: string | null };
  try {
    let chars = 0;
    const stream = client.messages.stream({
      model,
      max_tokens: 2000,
      system: SUMMARY_SYSTEM,
      output_config: { effort: "low", format: zodOutputFormat(Described) },
      messages: [{ role: "user", content: summaryPrompt(topics, { url: r.url, title: d.title, site: r.site, author: r.author, text: src.text }, ctx) }],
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
  const nd = now.docs.get(path);
  // suggest only what's still missing now (topics or tags may have been added while Claude read)
  const picked = pickSuggestions(out, { topicIds: now.topicOrder, filed: filedUnder(now, path), tags: libraryTags(now), hasTags: nd?.tags ?? [] });
  writeFile(path, setFrontmatter(before, {
    summary: out.summary.trim(),
    summarized: todayISO(),
    summarize: undefined,
    suggestedTopics: picked.topics.length ? picked.topics.map((id) => `[[${id}]]`) : undefined,
    suggestedTags: picked.tags.length ? picked.tags : undefined,
    author: r.author ?? (out.author?.trim() || undefined),
  }));
  const n = picked.topics.length + picked.tags.length;
  const sugg = n ? ` · ${n} suggestion${n === 1 ? "" : "s"} to tap under Topics` : "";
  showToast(src.full ? `Summarised${sugg}` : `Summarised from the page's description (no text from the page was saved)${sugg}`, { label: "Undo", run: () => writeFile(path, before) });
}

/** Tap a suggested tag: it goes into the link's `tags:` and leaves the suggestions; with Undo. */
export function acceptSuggestedTag(path: string, tag: string) {
  const before = readFile(path);
  if (before == null) return;
  const { fm } = splitFrontmatter(before);
  const tags = strList(fm.tags);
  const rest = strList(fm.suggestedTags).filter((t) => t.replace(/^#/, "").toLowerCase() !== tag);
  writeFile(path, setFrontmatter(before, {
    tags: tags.some((t) => t.replace(/^#/, "").toLowerCase() === tag) ? fm.tags : [...tags, tag],
    suggestedTags: rest.length ? rest : undefined,
  }));
  showToast(`Tagged #${tag}`, { label: "Undo", run: () => writeFile(path, before) });
}

/** Not these: clear the topics and tags Claude suggested; with Undo. */
export function dismissSuggestions(path: string) {
  const before = readFile(path);
  if (before == null) return;
  writeFile(path, setFrontmatter(before, { suggestedTopics: undefined, suggestedTags: undefined }));
  showToast("Suggestions cleared", { label: "Undo", run: () => writeFile(path, before) });
}
