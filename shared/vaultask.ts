/* Ask the vault (PLAN.md §16, milestones 61–62), the parts that need no DOM, Node or SDK: what Claude may read, the
   tools it calls (search, read, topic, backlinks) and their results as `search_result` blocks with citations on,
   and the answer it gives back, turned into text with numbered sources. The loop itself runs on the device with its
   own Claude key (src/state/vaultask.ts).

   What Claude sees: notes, the journal, saved links (my notes, highlights, cards, the summary and the saved article
   text), people, study paths, recipes and topic overviews. Never food days, habits, `.hub/` data (Finance, Training's
   JSON), templates, book chapters (today they're all rsarchive.org's, which Claude never reads) or an rsarchive.org
   link's text; a locked note only when I tick "Include locked notes" for the question (and never one still sealed). */
import { noImages } from "./ask.ts";
import type { Doc, Index } from "./index.ts";
import { resolve, subtree } from "./index.ts";
import { isRsarchive } from "./books.ts";
import { isTemplatePath } from "./templates.ts";
import { basename, cutAt, splitFrontmatter } from "./vault.ts";

export interface AskScope {
  /** only this topic (and its subtopics) */
  topic?: string;
  /** locked notes too (device only) */
  locked: boolean;
}

// ── what Claude may read ─────────────────────────────────────────

const KINDS = new Set<Doc["kind"]>(["note", "journal", "resource", "person", "path", "recipe", "topic"]);

/** The topic and its subtopics' files, or null for no topic filter. */
export function scopePaths(ix: Index, scope: AskScope): Set<string> | null {
  if (!scope.topic || !ix.topics.has(scope.topic)) return null;
  const out = new Set<string>();
  for (const id of subtree(ix, scope.topic)) {
    const t = ix.topics.get(id);
    if (t) out.add(t.path);
    for (const p of ix.itemsOf.get(id) ?? []) out.add(p);
  }
  return out;
}

/** May Claude read this file for this question? */
export function askable(d: Doc | undefined, scope: AskScope, within: Set<string> | null = null): d is Doc {
  if (!d || !KINDS.has(d.kind) || d.sealed || isTemplatePath(d.path)) return false;
  if (d.private && !scope.locked) return false;
  if (d.kind === "resource" && isRsarchive(d.resource?.url) && !d.body.trim()) return false;
  return !within || within.has(d.path);
}

/** The text Claude reads for a file: its body; for a saved link also who wrote it, the summary and the saved
    article (not rsarchive.org's). `read` gives a file's text by path (the article lives in `.hub/articles/`). */
export function docText(d: Doc, read: (path: string) => string | undefined): string {
  if (d.kind !== "resource" || !d.resource) return d.body.trim();
  const r = d.resource;
  const head = [r.author && `By ${r.author}${r.year ? ` (${r.year})` : ""}.`, r.url && `Link: ${r.url}`, r.summary && `Summary: ${r.summary}`].filter(Boolean).join("\n");
  const notes = d.body.trim();
  const art = typeof d.fm.article === "string" && !isRsarchive(r.url) ? splitFrontmatter(read(d.fm.article) ?? "").body.trim() : "";
  return [head, notes && `My notes:\n${notes}`, art && `The saved article:\n${art}`].filter(Boolean).join("\n\n");
}

/** What a file is, for Claude and for the sources list. */
export function kindLabel(d: Doc): string {
  if (d.kind === "resource") return d.resource?.type ?? "saved link";
  if (d.kind === "journal") return "journal entry";
  if (d.kind === "path") return "study path";
  return d.kind;
}

/** A file's title as Claude and I see it ("Journal · 2026-11-03" for a day). */
export const titleOf = (d: Doc) => (d.kind === "journal" && d.date ? `Journal · ${d.date}` : d.title);

// ── passages ─────────────────────────────────────────────────────

/** A text cut into passages: paragraphs (a heading starts a new one), short ones joined up to ~600 characters,
    long ones cut at sentence ends near 1,200. */
export function passages(text: string, max = 1200, min = 200): string[] {
  const paras: string[] = [];
  let cur: string[] = [];
  const flush = () => { const p = cur.join("\n").trim(); if (p) paras.push(p); cur = []; };
  for (const line of text.split("\n")) {
    if (!line.trim()) { flush(); continue; }
    if (/^#{1,6}\s/.test(line)) flush();
    cur.push(line);
  }
  flush();
  const cut: string[] = [];
  for (const p of paras) {
    if (p.length <= max) { cut.push(p); continue; }
    let rest = p;
    while (rest.length > max) {
      const window = rest.slice(0, max);
      const end = Math.max(window.lastIndexOf(". "), window.lastIndexOf("? "), window.lastIndexOf("! "), window.lastIndexOf("\n"));
      const at = end > max / 2 ? end + 1 : max;
      cut.push(rest.slice(0, at).trim());
      rest = rest.slice(at).trim();
    }
    if (rest) cut.push(rest);
  }
  const out: string[] = [];
  for (const p of cut) {
    const last = out[out.length - 1];
    if (last != null && last.length < min && !/^#{1,6}\s/.test(p) && last.length + p.length < 600) out[out.length - 1] = `${last}\n\n${p}`;
    else out.push(p);
  }
  return out;
}

const words = (q: string) => [...new Set(q.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1).map((w) => w.replace(/[֑-ׇ]/g, "")))];

/** How many of the query's words a passage has (a word matches as a prefix, like the search). */
function hits(p: string, ws: string[]): number {
  const toks = p.toLowerCase().replace(/[֑-ׇ]/g, "").split(/[^\p{L}\p{N}]+/u);
  return ws.filter((w) => toks.some((t) => t.startsWith(w))).length;
}

/** The passages of a text that best match a query, in their order, up to `budget` characters (the first ones when
    none match: the search found it by its title or tags). */
export function bestPassages(text: string, q: string, budget = 2500, most = 4): string[] {
  const ps = passages(text);
  const ws = words(q);
  const scored = ps.map((p, i) => ({ i, p, s: hits(p, ws) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s || a.i - b.i);
  const pick = (scored.length ? scored : ps.slice(0, 2).map((p, i) => ({ i, p, s: 0 }))).slice(0, most);
  const out: { i: number; p: string }[] = [];
  let used = 0;
  for (const x of pick) {
    if (used && used + x.p.length > budget) continue;
    out.push(x);
    used += x.p.length;
  }
  return out.sort((a, b) => a.i - b.i).map((x) => x.p);
}

// ── the tools ────────────────────────────────────────────────────

/** A `search_result` content block (the API's shape; `source` is the vault path). */
export interface SearchResult {
  type: "search_result";
  source: string;
  title: string;
  content: { type: "text"; text: string }[];
  citations: { enabled: true };
}
export type ToolContent = SearchResult | { type: "text"; text: string };
export interface ToolOut { content: ToolContent[]; isError?: boolean; step: string }

export const ASK_TOOLS = [
  {
    name: "search",
    description: "Full-text search over my knowledge vault (notes, journal, saved links with their summaries, notes, highlights and saved article text, people, study paths, recipes, topic overviews). Returns the best-matching passages of each matching file, which you can cite. Use several short searches with different words (names, key terms, synonyms, Hebrew or English) rather than one long question.",
    input_schema: {
      type: "object" as const,
      properties: {
        query: { type: "string", description: "A few search words." },
        topic: { type: "string", description: "Only files in this topic (by name), including its subtopics." },
        kind: { type: "string", enum: ["note", "journal", "saved link", "person", "study path", "recipe", "topic"], description: "Only this kind of file." },
        tag: { type: "string", description: "Only files with this tag (without #)." },
        after: { type: "string", description: "Only files made or dated on or after this day, YYYY-MM-DD." },
        before: { type: "string", description: "Only files made or dated on or before this day, YYYY-MM-DD." },
      },
      required: ["query"],
    },
  },
  {
    name: "read",
    description: "Read one file of the vault in full (or one section of a long file, by its heading). Use it when a search passage looks relevant but you need the rest. The file is given by its path (the search results' source) or its title.",
    input_schema: {
      type: "object" as const,
      properties: {
        file: { type: "string", description: "The file's path (e.g. Notes/Stoicism.md) or its title." },
        section: { type: "string", description: "Optional: a heading in the file, to read only that section." },
      },
      required: ["file"],
    },
  },
  {
    name: "topic",
    description: "List what a topic holds: its saved links, notes, paths and people, with a line about each and their paths. Use it for questions about a whole topic (\"what have I collected on…\").",
    input_schema: { type: "object" as const, properties: { name: { type: "string", description: "The topic's name." } }, required: ["name"] },
  },
  {
    name: "backlinks",
    description: "The files that link to a file, each with the line where they link it. Use it to see where an idea, person or book comes up in my notes.",
    input_schema: { type: "object" as const, properties: { file: { type: "string", description: "The file's path or title." } }, required: ["file"] },
  },
];

export const ASK_SYSTEM = `You answer questions about the user's personal knowledge vault: the notes, journal, saved links (with their summaries, highlights and saved article text), people, study paths and recipes they collect in their knowledge hub app. Answer from the vault, using the tools to find what's there: search with a few different wordings before deciding the vault has nothing on something, and read a file when its passage is promising but cut short. Cite the passages you use; every claim drawn from the vault should carry a citation. When the vault doesn't say, say so plainly instead of filling the gap from general knowledge; if you add general knowledge, mark it as yours, not the vault's. When web search is available, use it only for what the vault lacks, and say which parts come from the web. Answer in the language of the question (often Hebrew or English). Keep it as short as the question allows: a few paragraphs or a short list, in Markdown, no preamble.`;

export interface AskInput { query?: string; topic?: string; kind?: string; tag?: string; after?: string; before?: string; file?: string; section?: string; name?: string }

export interface AskCtx {
  ix: Index;
  scope: AskScope;
  /** the device's full-text search (MiniSearch), best first */
  find: (q: string, limit: number) => Doc[];
  read: (path: string) => string | undefined;
}

const KIND_OF: Record<string, Doc["kind"]> = { note: "note", journal: "journal", "saved link": "resource", person: "person", "study path": "path", recipe: "recipe", topic: "topic" };
const dayOf = (d: Doc) => d.date ?? d.created ?? (d.updated ? d.updated.slice(0, 10) : undefined);

function topicNamed(ix: Index, name: string): string | undefined {
  const n = name.trim().toLowerCase();
  for (const t of ix.topics.values()) if (t.name.toLowerCase() === n) return t.id;
  for (const t of ix.topics.values()) if (t.name.toLowerCase().includes(n)) return t.id;
  return undefined;
}

/** A file by path or title, if Claude may read it. */
function fileNamed(c: AskCtx, f: string, within: Set<string> | null): Doc | undefined {
  const s = f.trim().replace(/^\[\[|\]\]$/g, "");
  const p = c.ix.docs.has(s) ? s : resolve(c.ix, s) ?? resolve(c.ix, s.replace(/\.md$/i, ""));
  const d = p ? c.ix.docs.get(p) : undefined;
  return askable(d, c.scope, within) ? d : undefined;
}

const result = (d: Doc, ps: string[]): SearchResult => ({
  type: "search_result", source: d.path, title: `${titleOf(d)} (${kindLabel(d)})`,
  content: ps.map((text) => ({ type: "text", text })), citations: { enabled: true },
});

export function runSearch(c: AskCtx, i: AskInput): ToolOut {
  const q = (i.query ?? "").trim();
  const step = `Searching “${q}”`;
  if (!q) return { content: [{ type: "text", text: "Give a few search words." }], isError: true, step };
  let within = scopePaths(c.ix, c.scope);
  if (i.topic) {
    const id = topicNamed(c.ix, i.topic);
    if (!id) return { content: [{ type: "text", text: `No topic named “${i.topic}”. Topics: ${[...c.ix.topics.values()].map((t) => t.name).join(", ")}` }], isError: true, step };
    const t = scopePaths(c.ix, { ...c.scope, topic: id })!;
    within = within ? new Set([...t].filter((p) => within!.has(p))) : t;
  }
  const kind = i.kind ? KIND_OF[i.kind] : undefined;
  const tag = i.tag?.replace(/^#/, "").toLowerCase();
  const docs: Doc[] = c.find(q, 80).filter((d) => askable(d, c.scope, within)
    && (!kind || d.kind === kind)
    && (!tag || d.tags.some((t) => t.toLowerCase() === tag || t.toLowerCase().startsWith(tag + "/")))
    && (!i.after || (dayOf(d) ?? "") >= i.after)
    && (!i.before || ((dayOf(d) ?? "9999") <= i.before)));
  // the search index has a saved link's notes, not its summary or saved article: look through those too
  if (docs.length < 6 && (!kind || kind === "resource") && !tag) {
    const ws = words(q);
    const need = Math.max(1, Math.ceil(ws.length / 2));
    const more = [...c.ix.docs.values()]
      .filter((d) => d.kind === "resource" && !docs.includes(d) && askable(d, c.scope, within)
        && (!i.after || (dayOf(d) ?? "") >= i.after) && (!i.before || ((dayOf(d) ?? "9999") <= i.before)))
      .map((d) => ({ d, s: hits(docText(d, c.read), ws) })).filter((x) => x.s >= need).sort((x, y) => y.s - x.s);
    docs.push(...more.map((x) => x.d));
  }
  docs.splice(6);
  if (!docs.length) return { content: [{ type: "text", text: `Nothing in the vault matches “${q}”${within ? " here" : ""}. Try other words.` }], step };
  return { content: docs.map((d) => result(d, bestPassages(docText(d, c.read), q))), step };
}

export function runRead(c: AskCtx, i: AskInput): ToolOut {
  const f = (i.file ?? "").trim();
  const within = scopePaths(c.ix, c.scope);
  const d = fileNamed(c, f, within);
  const step = `Reading ${d ? titleOf(d) : f}`;
  if (!d) return { content: [{ type: "text", text: `No file “${f}” that I can read here.` }], isError: true, step };
  let ps = passages(docText(d, c.read));
  const heads = ps.filter((p) => /^#{1,6}\s/.test(p)).map((p) => p.split("\n")[0].replace(/^#+\s*/, ""));
  if (i.section) {
    const want = i.section.trim().toLowerCase();
    const start = ps.findIndex((p) => /^#{1,6}\s/.test(p) && p.split("\n")[0].replace(/^#+\s*/, "").toLowerCase().includes(want));
    if (start < 0) return { content: [{ type: "text", text: `No section “${i.section}” in ${titleOf(d)}. Its headings: ${heads.join(" · ") || "none"}` }], isError: true, step };
    const level = /^(#+)/.exec(ps[start])![1].length;
    const end = ps.findIndex((p, k) => k > start && /^(#+)\s/.test(p) && /^(#+)/.exec(p)![1].length <= level);
    ps = ps.slice(start, end < 0 ? undefined : end);
  }
  const out: string[] = [];
  let used = 0;
  for (const p of ps) { if (used + p.length > 16000) break; out.push(p); used += p.length; }
  const content: ToolContent[] = [result(d, out.length ? out : ["(empty)"])];
  if (out.length < ps.length) content.push({ type: "text", text: `That's the first part (${out.length} of ${ps.length} passages). Headings to read by section: ${heads.join(" · ")}` });
  return { content, step };
}

export function runTopic(c: AskCtx, i: AskInput): ToolOut {
  const name = (i.name ?? "").trim();
  const id = topicNamed(c.ix, name);
  const step = `Looking through ${id ? c.ix.topics.get(id)!.name : name}`;
  if (!id) return { content: [{ type: "text", text: `No topic named “${name}”. Topics: ${[...c.ix.topics.values()].map((t) => t.name).join(", ")}` }], isError: true, step };
  const within = scopePaths(c.ix, c.scope);
  const t = c.ix.topics.get(id)!;
  const lines: string[] = [];
  for (const sid of subtree(c.ix, id)) {
    const s = c.ix.topics.get(sid)!;
    const items = (c.ix.itemsOf.get(sid) ?? []).map((p) => c.ix.docs.get(p)).filter((d): d is Doc => askable(d, c.scope, within) && d.kind !== "topic");
    if (!items.length) continue;
    lines.push(`## ${s.name}`);
    for (const d of items.sort((a, b) => a.title.localeCompare(b.title))) {
      const about = d.resource?.summary ?? (d.excerpt || "");
      const who = d.resource?.author ? `, ${d.resource.author}` : "";
      lines.push(`- ${titleOf(d)} (${kindLabel(d)}${who}; ${d.path})${about ? `: ${about.slice(0, 220)}` : ""}`);
    }
  }
  const text = lines.length ? `${t.name}${t.description ? `: ${t.description}` : ""}\n\n${lines.join("\n")}` : `${t.name} holds nothing I can read here.`;
  return { content: [{ type: "text", text: text.slice(0, 20000) }], step };
}

export function runBacklinks(c: AskCtx, i: AskInput): ToolOut {
  const f = (i.file ?? "").trim();
  const within = scopePaths(c.ix, c.scope);
  const s = f.replace(/^\[\[|\]\]$/g, "");
  const p = c.ix.docs.has(s) ? s : resolve(c.ix, s);
  const step = `Finding what links to ${p ? titleOf(c.ix.docs.get(p)!) : f}`;
  if (!p) return { content: [{ type: "text", text: `No file “${f}”.` }], isError: true, step };
  const target = c.ix.docs.get(p)!;
  const names = [target.title, ...target.aliases, basename(p).replace(/\.md$/i, "")].map((n) => n.toLowerCase());
  const from = (c.ix.backlinks.get(p) ?? []).map((x) => c.ix.docs.get(x)).filter((d): d is Doc => askable(d, c.scope, within));
  if (!from.length) return { content: [{ type: "text", text: `Nothing links to ${titleOf(target)}.` }], step };
  const out: SearchResult[] = from.slice(0, 12).map((d) => {
    const ps = passages(d.body).filter((x) => /\[\[([^\]]+)\]\]/.test(x) && [...x.matchAll(/\[\[([^\]|#]+)/g)].some((m) => names.includes(m[1].trim().toLowerCase())));
    return result(d, (ps.length ? ps : passages(d.body).slice(0, 1)).slice(0, 3));
  });
  return { content: out, step };
}

/** Run one of the tools. */
export function runTool(c: AskCtx, name: string, input: unknown): ToolOut {
  const i = (input && typeof input === "object" ? input : {}) as AskInput;
  if (name === "search") return runSearch(c, i);
  if (name === "read") return runRead(c, i);
  if (name === "topic") return runTopic(c, i);
  if (name === "backlinks") return runBacklinks(c, i);
  return { content: [{ type: "text", text: `No tool “${name}”.` }], isError: true, step: name };
}

// ── the answer ───────────────────────────────────────────────────

/** A place the answer cites: a vault file or a web page. */
export interface AskSource {
  n: number;
  web: boolean;
  /** the vault path, or the page's address */
  ref: string;
  title: string;
  /** the passages cited, in order */
  quotes: string[];
}
/** A run of the answer's text and the sources it cites (number and the passage). */
export interface AskPart { text: string; cites: { n: number; quote: string }[] }
export interface AskAnswer { parts: AskPart[]; sources: AskSource[] }

/** The bits of the API's response this needs (text blocks and their citations). */
interface Cite { type: string; source?: string; url?: string; title?: string | null; cited_text?: string }
interface Block { type: string; text?: string; citations?: Cite[] | null }

/** The answer from the last response's text blocks: each citation numbered by its source, first cited first. */
export function answerOf(blocks: Block[], titleFor: (path: string) => string | undefined): AskAnswer {
  const sources: AskSource[] = [];
  const parts: AskPart[] = [];
  for (const b of blocks) {
    if (b.type !== "text" || b.text == null) continue;
    const cites: AskPart["cites"] = [];
    for (const c of b.citations ?? []) {
      const web = c.type === "web_search_result_location";
      const ref = web ? c.url : c.type === "search_result_location" ? c.source : undefined;
      if (!ref) continue;
      let s = sources.find((x) => x.ref === ref);
      if (!s) {
        s = { n: sources.length + 1, web, ref, title: (web ? c.title : titleFor(ref) ?? c.title) || ref, quotes: [] };
        sources.push(s);
      }
      const quote = (c.cited_text ?? "").trim();
      if (quote && !s.quotes.includes(quote)) s.quotes.push(quote);
      if (!cites.some((x) => x.n === s!.n)) cites.push({ n: s.n, quote });
    }
    parts.push({ text: b.text, cites });
  }
  return { parts, sources };
}

/** A few words to find a quote on its page by (the find bar falls back to the words). */
export function findWords(quote: string, n = 7): string {
  const plain = quote.replace(/\[\[([^\]|]+\|)?([^\]]+)\]\]/g, "$2").replace(/[#>*_`=[\]]/g, " ").replace(/\s+/g, " ").trim();
  return plain.split(" ").slice(0, n).join(" ");
}

/** The answer as Markdown for the page: each citation a numbered link (`href` for a source and its passage). */
export function answerMarkdown(a: AskAnswer, href: (s: AskSource, quote: string) => string): string {
  return a.parts.map((p) => {
    if (!p.cites.length) return p.text;
    const marks = p.cites.map((c) => {
      const s = a.sources.find((x) => x.n === c.n)!;
      return `[${c.n}](${href(s, c.quote)} ${JSON.stringify(s.title.replace(/"/g, "'"))})`;
    }).join("");
    // the marks go before the text's own trailing space or line break
    const m = /(\s*)$/.exec(p.text)!;
    return `${p.text.slice(0, p.text.length - m[1].length)} ${marks}${m[1]}`;
  }).join("");
}

/** The answer as Obsidian Markdown to keep in a note: footnotes [^n] for the citations, and a Sources list. */
export function answerForNote(a: AskAnswer, linkName: (path: string) => string): { body: string; sources: string } {
  const body = noImages(a.parts.map((p) => {
    if (!p.cites.length) return p.text;
    const m = /(\s*)$/.exec(p.text)!;
    return `${p.text.slice(0, p.text.length - m[1].length)}${p.cites.map((c) => `[^${c.n}]`).join("")}${m[1]}`;
  }).join("")).trim();
  const sources = a.sources.map((s) => {
    const where = s.web ? `[${s.title.replace(/[[\]]/g, "")}](${s.ref})` : `[[${linkName(s.ref)}]]`;
    const q = s.quotes[0] ? `: “${s.quotes[0].replace(/\s+/g, " ").slice(0, 200)}${s.quotes[0].length > 200 ? "…" : ""}”` : "";
    return `[^${s.n}]: ${where}${noImages(q)}`;
  }).join("\n");
  return { body, sources };
}

/** A saved Ask as a note's body: the question, the answer with its footnotes. */
export function askNoteBody(question: string, a: AskAnswer, linkName: (path: string) => string): string {
  const { body, sources } = answerForNote(a, linkName);
  return `> [!question] ${question.replace(/\s+/g, " ").trim()}\n\n${body}\n${sources ? `\n${sources}\n` : ""}`;
}

/** The same as a callout to add to an existing note (one callout; its footnotes after it). */
export function askCallout(question: string, a: AskAnswer, linkName: (path: string) => string): string {
  const { body, sources } = answerForNote(a, linkName);
  const quoted = body.split("\n").map((l) => (l.trim() ? `> ${l}` : ">")).join("\n");
  return `> [!info] Claude: ${question.replace(/\s+/g, " ").trim()}\n${quoted}${sources ? `\n\n${sources}` : ""}`;
}

/** Topics the cited vault files share (in two or more of them, or the only one's), at most three. */
export function sharedTopics(ix: Index, a: AskAnswer): string[] {
  const vault = a.sources.filter((s) => !s.web).map((s) => s.ref);
  const count = new Map<string, number>();
  for (const p of vault) for (const id of ix.topicsOf.get(p) ?? []) count.set(id, (count.get(id) ?? 0) + 1);
  const need = vault.length > 1 ? 2 : 1;
  return [...count.entries()].filter(([, n]) => n >= need).sort((x, y) => y[1] - x[1]).slice(0, 3).map(([id]) => id);
}

/** A note's file name from a question (short, no characters a file name can't have). */
export function askNoteTitle(q: string): string {
  const t = q.replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim();
  return t.length > 80 ? cutAt(t, 80).replace(/\s+\S*$/, "") + "…" : t || "Asked";
}

/** Questions to start from, made from what I opened or saved lately (no Claude). */
export function suggestedQuestions(ix: Index, today: string, scope: AskScope, n = 4): string[] {
  const since = new Date(Date.parse(today) - 7 * 86_400_000).toISOString().slice(0, 10);
  const within = scopePaths(ix, scope);
  const recent = [...ix.docs.values()]
    .filter((d) => askable(d, scope, within) && d.kind !== "topic" && d.kind !== "journal" && ((d.updated ?? "").slice(0, 10) >= since || (d.created ?? "") >= since))
    .sort((a, b) => (b.updated ?? b.created ?? "").localeCompare(a.updated ?? a.created ?? ""));
  const out: string[] = [];
  if (scope.topic && ix.topics.has(scope.topic)) out.push(`What have I collected on ${ix.topics.get(scope.topic)!.name}, and what's missing?`);
  for (const d of recent) {
    if (out.length >= n) break;
    if (d.kind === "person") out.push(`What do my notes say about ${d.title}?`);
    else if (d.kind === "resource") out.push(`What did I take from “${d.title}”, and where does it connect to my other notes?`);
    else if (d.kind === "path") out.push(`Where am I in “${d.title}”, and what should I read next?`);
    else out.push(`What else in my vault relates to “${d.title}”?`);
  }
  if (out.length < n) {
    const topics = new Map<string, number>();
    for (const d of recent) for (const id of ix.topicsOf.get(d.path) ?? []) topics.set(id, (topics.get(id) ?? 0) + 1);
    for (const [id] of [...topics.entries()].sort((a, b) => b[1] - a[1])) {
      if (out.length >= n) break;
      const q = `What are the main ideas in my notes on ${ix.topics.get(id)?.name}?`;
      if (!out.includes(q)) out.push(q);
    }
  }
  if (!out.length) out.push("What have I been reading and thinking about lately?");
  return out.slice(0, n);
}
