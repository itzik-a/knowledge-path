/* Unlinked mentions and related items (PLAN.md §16, milestone 59), DOM- and Node-free, no Claude.

   A mention is a page's title (or one of its aliases) written in another file's text without a [[link]]: whole words,
   case and Hebrew vowel marks ignored, one or two Hebrew prefix letters allowed before a Hebrew name (ב, ה, ו, ל, מ,
   ש, כ: "בסטואה" mentions "סטואה", linked as ב[[סטואה]]). Not inside code, links, URLs, tags, comments, callout
   headers or a "## Highlights" section (linking inside a quote would change its flashcard). A one-word Latin name,
   a short name (under 4 letters) or a common word counts only when written with the title's capitals ("Control",
   not "control"); and when the vault also has that word in lowercase (an ordinary word, like "test", unlike "Marcus"),
   not as the first word of a sentence, line, list item or heading either, where any word has a capital ("Test the
   rate" doesn't mention a note called "Test"). Short and common Hebrew words not at all (no capitals to tell apart).
   Matching walks the text's words once and tries the longest name first at each word, so many names cost little.

   Related items are scored by what two pages share (links, linking pages, topics, tags, an author) plus how high the
   other page came in a search for this page's title and headings (the caller runs MiniSearch and passes the order). */
import type { Doc, Index } from "./index.ts";
import { resolve } from "./index.ts";
import { isLockedName } from "./private.ts";
import { isTemplatePath } from "./templates.ts";
import { basename } from "./vault.ts";

const VOWELS = /[֑-ׇ]/g;
const HEB = /[א-ת]/;
const HEB_PREFIX = "בהולמשכ";
/** Words that are also titles often enough that matching them in any case would be noise. */
const COMMON = new Set([
  "love", "time", "life", "mind", "art", "history", "nature", "power", "truth", "death", "god", "self", "will", "being",
  "change", "work", "home", "notes", "note", "ideas", "today", "health", "sleep", "food", "music", "books", "book", "reading",
  "meditation", "practice", "habits", "goals", "plan", "journal", "inbox", "travel", "money", "exercise", "nutrition", "dev",
  "the", "and", "on", "of", "in", "a", "an", "to", "is", "it",
]);

export interface MentionName { name: string; target: string }
interface Entry { words: string[]; target: string; name: string; strict: boolean; hebrew: boolean; plain: boolean }
export interface Matcher { byFirst: Map<string, Entry[]>; maxWords: number }
export interface Mention { start: number; end: number; text: string; target: string; name: string }

const fold = (w: string) => w.normalize("NFC").replace(VOWELS, "").toLowerCase();
const WORD = /[\p{L}\p{M}\p{N}]+/gu;
const wordsOf = (s: string) => [...s.matchAll(WORD)].map((m) => fold(m[0]));

/** `plain(word)`: the word is also written in lowercase (an ordinary word); see the top of the file. */
export function makeMatcher(names: MentionName[], plain: (word: string) => boolean = () => false): Matcher {
  const byFirst = new Map<string, Entry[]>();
  let maxWords = 1;
  const seen = new Set<string>();
  for (const { name, target } of names) {
    const words = wordsOf(name);
    if (!words.length) continue;
    const letters = words.join("").length;
    const hebrew = HEB.test(name);
    // one Latin word ("Control", "Stoicism") is too often a plain word: only with the title's capitals
    const strict = letters < 4 || (words.length === 1 && (COMMON.has(words[0]) || !hebrew));
    if (letters < 2 || (strict && hebrew)) continue; // a short or common Hebrew word can't be told apart by case
    const k = words.join(" ") + "\0" + target;
    if (seen.has(k)) continue;
    seen.add(k);
    const t = name.trim();
    const e: Entry = { words, target, name: t, strict, hebrew, plain: strict && !hebrew && words.length === 1 && t.slice(1) === t.slice(1).toLowerCase() && plain(words[0]) };
    const list = byFirst.get(words[0]) ?? [];
    list.push(e);
    byFirst.set(words[0], list);
    maxWords = Math.max(maxWords, words.length);
  }
  for (const list of byFirst.values()) list.sort((a, b) => b.words.length - a.words.length);
  return { byFirst, maxWords };
}

/** The text with everything a mention can't be in blanked out (same length, so offsets still match). */
export function maskText(body: string): string {
  const blank = (s: string) => s.replace(/[^\n]/g, " ");
  let t = body;
  // a "## Highlights" section, to the next heading of level 1 or 2
  t = t.replace(/^##\s+highlights\s*$[\s\S]*?(?=^#{1,2}\s|(?![\s\S]))/gim, blank);
  t = t.replace(/^(```|~~~)[^\n]*\n[\s\S]*?(^\1[^\n]*$|(?![\s\S]))/gm, blank);
  t = t.replace(/`[^`\n]*`/g, blank);
  t = t.replace(/%%[\s\S]*?%%/g, blank);
  t = t.replace(/<!--[\s\S]*?-->/g, blank);
  t = t.replace(/!?\[\[[^\]\n]*\]\]/g, blank);
  t = t.replace(/!?\[[^\]\n]*\]\([^)\n]*\)/g, blank);
  t = t.replace(/\[![\w-]+\][+-]?/g, blank);
  t = t.replace(/\[\^[^\]\n]*\]/g, blank);
  t = t.replace(/\b(?:https?|ftp|mailto):[^\s)>\]]+/gi, blank);
  t = t.replace(/\bwww\.[^\s)>\]]+/gi, blank);
  t = t.replace(/(^|[\s(,;])#[\p{L}\p{N}_\-/]+/gu, (m, pre: string) => pre + blank(m.slice(pre.length)));
  t = t.replace(/\s\^[\w-]+$/gm, blank);
  t = t.replace(/<[^>\n]+>/g, blank);
  return t;
}

/** Every mention of the matcher's names in `body`, in order (longest name first where they overlap). */
export function findMentions(body: string, m: Matcher): Mention[] {
  // a few names (one page's): skip text that doesn't contain any of their first words at all
  if (m.byFirst.size <= 8) {
    const low = (VOWELS.test(body) ? body.replace(VOWELS, "") : body).toLowerCase();
    VOWELS.lastIndex = 0;
    if (![...m.byFirst.keys()].some((w) => low.includes(w))) return [];
  }
  const masked = maskText(body);
  const toks = [...masked.matchAll(WORD)].map((x) => ({ raw: x[0], w: fold(x[0]), start: x.index!, end: x.index! + x[0].length }));
  const out: Mention[] = [];
  // between two words of a name only spaces, hyphens or apostrophes, on one line
  const joined = (a: number, b: number) => /^[ \t\-'’]*$/.test(masked.slice(toks[a].end, toks[b].start));
  for (let i = 0; i < toks.length; i++) {
    const tok = toks[i];
    let firsts: { w: string; cut: number }[] = [{ w: tok.w, cut: 0 }];
    if (HEB.test(tok.raw[0])) {
      // ב / וה / שב… before a Hebrew name
      for (let c = 1; c <= 2 && c < tok.w.length - 1; c++) {
        if (!HEB_PREFIX.includes(tok.w[c - 1])) break;
        firsts.push({ w: tok.w.slice(c), cut: c });
      }
    }
    firsts = firsts.filter((f) => m.byFirst.has(f.w));
    let hit: { e: Entry; n: number; cut: number } | undefined;
    for (const f of firsts) {
      for (const e of m.byFirst.get(f.w)!) {
        const n = e.words.length;
        if (i + n > toks.length || (hit && hit.n >= n)) continue;
        let ok = true;
        for (let k = 1; k < n && ok; k++) ok = toks[i + k].w === e.words[k] && joined(i + k - 1, i + k);
        if (!ok) continue;
        if (e.strict && f.cut === 0) {
          // only with the name's own capitals
          const written = toks.slice(i, i + n).map((t) => t.raw).join(" ");
          if (written !== wordsOfRaw(e.name).join(" ")) continue;
          // an ordinary word: a capital any sentence would have proves nothing
          if (e.plain && sentenceStart(body, tok.start)) continue;
        } else if (e.strict) continue;
        // a mention must end at a word's end: the next character isn't a letter (the tokens make sure of that)
        hit = { e, n, cut: f.cut };
      }
    }
    if (!hit) continue;
    // the cut only applies to a prefix on the whole first word; the match must not start mid-word otherwise
    const start = tok.start + rawCut(tok.raw, hit.cut);
    const end = toks[i + hit.n - 1].end;
    out.push({ start, end, text: body.slice(start, end), target: hit.e.target, name: hit.e.name });
    i += hit.n - 1;
  }
  return out;
}

/** Where the `cut`-th letter (vowel marks not counted) starts in the raw word. */
function rawCut(raw: string, cut: number): number {
  if (!cut) return 0;
  let n = 0;
  for (let i = 0; i < raw.length; i++) {
    if (/[\u0591-\u05C7]/.test(raw[i])) continue;
    if (n === cut) return i;
    n++;
  }
  return raw.length;
}

const wordsOfRaw = (s: string) => [...s.matchAll(WORD)].map((x) => x[0]);

/** Whether a word at `at` begins a sentence: first on its line (after a list, heading, quote or task marker) or after
    . ! ? … (and a closing quote or bracket). */
function sentenceStart(body: string, at: number): boolean {
  const before = body.slice(body.lastIndexOf("\n", at - 1) + 1, at);
  if (/^\s*(?:(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?|#{1,6}\s+|>\s*)*["“‘'(*_]*$/.test(before)) return true;
  return /[.!?…]["”’')*_]*\s+["“‘'(*_]*$/.test(before);
}

/** The [[link]] that replaces a mention: [[Name]] when the text is the name as written, else [[Name|text]]; `\|` in a table row. */
export function linkFor(linkName: string, text: string, inTable = false): string {
  if (text === linkName) return `[[${linkName}]]`;
  return `[[${linkName}${inTable ? "\\|" : "|"}${text}]]`;
}

/** The body with these mentions linked (each to the link name its target has). */
export function linkMentions(body: string, ms: Mention[], linkName: (target: string) => string): string {
  let out = body;
  for (const x of [...ms].sort((a, b) => b.start - a.start)) {
    const lineStart = out.lastIndexOf("\n", x.start - 1) + 1;
    const inTable = /^\s*\|/.test(out.slice(lineStart, x.start + 1));
    out = out.slice(0, x.start) + linkFor(linkName(x.target), x.text, inTable) + out.slice(x.end);
  }
  return out;
}

/** A line of text around a mention, for a row. */
export function contextOf(body: string, start: number, end: number, len = 110): string {
  const a = Math.max(0, start - Math.floor(len / 2));
  const b = Math.min(body.length, end + Math.floor(len / 2));
  const s = body.slice(a, b).replace(/\s+/g, " ").trim();
  return (a > 0 ? "…" : "") + s + (b < body.length ? "…" : "");
}

// ── which files and names take part ────────────────────────────────
const SOURCE_KINDS = new Set(["note", "journal", "resource", "person", "path", "recipe"]);
const TARGET_KINDS = new Set(["note", "resource", "person", "path", "recipe", "topic"]);

/** Files whose text can be searched for mentions and linked (not locked here, not templates). */
export const isMentionSource = (d: Doc) => SOURCE_KINDS.has(d.kind) && !d.sealed && !isTemplatePath(d.path);

/** Pages that can be mentioned: not journal days, chapters, habits, locked notes or templates. */
export const isMentionTarget = (d: Doc) => TARGET_KINDS.has(d.kind) && !d.private && !isLockedName(d.name) && !isTemplatePath(d.path);

/** Every Latin word the vault's text has in lowercase: ordinary words, not names (worked out once per index). */
const plainCache = new WeakMap<Index, Set<string>>();
export function plainWords(ix: Index): Set<string> {
  let s = plainCache.get(ix);
  if (!s) {
    s = new Set();
    for (const d of ix.docs.values()) {
      if (!isMentionSource(d) || !d.body) continue;
      for (const m of d.body.matchAll(/(?<![\p{L}\p{N}])[a-z]{2,}(?![\p{L}\p{N}])/gu)) s.add(m[0]);
    }
    plainCache.set(ix, s);
  }
  return s;
}

/** A matcher for these names in this vault (ordinary words told apart, see the top of the file). */
export const matcherIn = (ix: Index, names: MentionName[]) => makeMatcher(names, (w) => plainWords(ix).has(w));

/** A page's names: its title and its aliases. */
export const namesOf = (d: Doc): MentionName[] => [d.title, ...d.aliases].filter(Boolean).map((name) => ({ name, target: d.path }));

/** What to write inside [[ ]] for a page: its title when that finds it, else its file name. */
export function linkNameOf(ix: Index, path: string): string {
  const d = ix.docs.get(path);
  if (d && resolve(ix, d.title) === path) return d.title;
  return basename(path).replace(/\.md$/i, "");
}

/** Every page a file links to (resolved), to leave out of its mentions. */
export function linkedFrom(ix: Index, d: Doc): Set<string> {
  const out = new Set<string>();
  for (const l of d.links) { const p = resolve(ix, l.target, d.path); if (p) out.add(p); }
  return out;
}

export interface MentionRow { doc: Doc; mentions: Mention[] }

/** Files that mention `path` without linking it. */
export function unlinkedMentions(ix: Index, path: string): MentionRow[] {
  const t = ix.docs.get(path);
  if (!t || !isMentionTarget(t)) return [];
  const m = matcherIn(ix, namesOf(t));
  const linking = new Set(ix.backlinks.get(path) ?? []);
  const rows: MentionRow[] = [];
  for (const d of ix.docs.values()) {
    if (d.path === path || linking.has(d.path) || !isMentionSource(d) || !d.body) continue;
    const ms = findMentions(d.body, m);
    if (ms.length) rows.push({ doc: d, mentions: ms });
  }
  return rows.sort((a, b) => b.mentions.length - a.mentions.length || a.doc.title.localeCompare(b.doc.title));
}

/** Other pages a file names without linking them (each target once, its first mention first). */
export function mentionsIn(ix: Index, path: string, every: MentionName[]): Mention[] {
  const d = ix.docs.get(path);
  if (!d || !isMentionSource(d)) return [];
  const skip = linkedFrom(ix, d);
  skip.add(path);
  const m = matcherIn(ix, every.filter((n) => !skip.has(n.target)));
  return findMentions(d.body, m);
}

/** Every page's names, for `mentionsIn`. */
export const allNames = (ix: Index): MentionName[] => [...ix.docs.values()].filter(isMentionTarget).flatMap(namesOf);

// ── related ──────────────────────────────────────────────────────
export interface Related { doc: Doc; score: number; why: string[] }

const RELATED_KINDS = new Set(["note", "journal", "resource", "person", "path", "recipe"]);

/** Up to `max` pages that share most with `path`; `searchOrder` is a search for its title and headings, best first. */
export function relatedTo(ix: Index, path: string, searchOrder: string[] = [], max = 8, exclude: Set<string> = new Set()): Related[] {
  const d = ix.docs.get(path);
  if (!d) return [];
  const isTopic = (p: string) => ix.docs.get(p)?.kind === "topic";
  const outOf = (x: Doc) => new Set([...linkedFrom(ix, x)].filter((p) => !isTopic(p)));
  const mineOut = outOf(d);
  const mineBack = new Set(ix.backlinks.get(path) ?? []);
  const mineTopics = new Set(ix.topicsOf.get(path) ?? []);
  const mineTags = new Set(d.tags);
  const authorKey = (x: Doc) => (x.resource?.author ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const mineAuthor = authorKey(d);
  const rank = new Map(searchOrder.filter((p) => p !== path).slice(0, 20).map((p, i) => [p, i]));
  const out: Related[] = [];
  for (const c of ix.docs.values()) {
    if (c.path === path || exclude.has(c.path) || !RELATED_KINDS.has(c.kind) || c.sealed || isTemplatePath(c.path)) continue;
    // linked either way: already on the page (its links, Linked from)
    if (mineOut.has(c.path) || mineBack.has(c.path)) continue;
    const cOut = outOf(c);
    if (cOut.has(path)) continue;
    let score = 0;
    const why: string[] = [];
    const links = [...cOut].filter((p) => mineOut.has(p)).length;
    if (links) { score += 2 * links; why.push(`${links} ${links === 1 ? "link" : "links"} in common`); }
    const back = (ix.backlinks.get(c.path) ?? []).filter((p) => mineBack.has(p)).length;
    if (back) { score += 1.5 * back; why.push(`${back} ${back === 1 ? "page links" : "pages link"} to both`); }
    const topics = (ix.topicsOf.get(c.path) ?? []).filter((t) => mineTopics.has(t));
    if (topics.length) { score += topics.length; why.push(...topics.slice(0, 2).map((t) => ix.topics.get(t)?.name ?? t)); }
    // a tag that is what puts both in a topic was counted with the topic
    const topicNames = new Set(topics.map((t) => (ix.topics.get(t)?.name ?? t).toLowerCase()));
    const tags = c.tags.filter((t) => mineTags.has(t) && !topicNames.has(t));
    if (tags.length) { score += tags.length; why.push(...tags.slice(0, 2).map((t) => `#${t}`)); }
    if (mineAuthor && authorKey(c) === mineAuthor) { score += 2; why.push("Same author"); }
    const r = rank.get(c.path);
    if (r != null) { score += 1.5 * (1 - r / 20); why.push("Similar words"); }
    if (score >= 2) out.push({ doc: c, score, why });
  }
  return out.sort((a, b) => b.score - a.score || a.doc.title.localeCompare(b.doc.title)).slice(0, max);
}

/** What to search for to find pages like this one: its title and headings. */
export function relatedQuery(d: Doc): string {
  const heads = [...d.body.matchAll(/^#{1,4}\s+(.+)$/gm)].map((m) => m[1]).slice(0, 6);
  return [d.title, ...heads].join(" ").replace(/[^\p{L}\p{N}\s]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 200);
}
