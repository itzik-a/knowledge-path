/* Words (PLAN.md §27; DOM- and Node-free, tests in tests/words.test.ts): the languages, what's typed to look a word
   up ("def kot", "tr cat to greek"), Wiktionary's answer read into entries, and a word as a flashcard line for a
   per-language note's `## Cards`. Fetching is src/lib/wiktionary.ts; Claude and saving are src/state/words.ts. */

// ── languages ────────────────────────────────────────────────────────────────

export interface Lang {
  /** Wiktionary's code (also the key of its answer) */
  code: string;
  name: string;
  /** for the browser's speech */
  speech: string;
  /** other ways to name it after a word: "greek", "gr" */
  names: string[];
}

export const LANGS: Lang[] = [
  { code: "en", name: "English", speech: "en-US", names: ["english", "eng"] },
  { code: "ja", name: "Japanese", speech: "ja-JP", names: ["japanese", "jp", "jpn"] },
  { code: "pl", name: "Polish", speech: "pl-PL", names: ["polish", "pol"] },
  { code: "ar", name: "Arabic", speech: "ar-SA", names: ["arabic", "ara"] },
  { code: "el", name: "Greek", speech: "el-GR", names: ["greek", "gr", "gre"] },
  { code: "pt", name: "Portuguese", speech: "pt-PT", names: ["portuguese", "por"] },
  { code: "ru", name: "Russian", speech: "ru-RU", names: ["russian", "rus"] },
  { code: "es", name: "Spanish", speech: "es-ES", names: ["spanish", "spa", "sp"] },
  { code: "fr", name: "French", speech: "fr-FR", names: ["french", "fre", "fra"] },
  { code: "it", name: "Italian", speech: "it-IT", names: ["italian", "ita"] },
  { code: "de", name: "German", speech: "de-DE", names: ["german", "ger", "deu"] },
  { code: "nl", name: "Dutch", speech: "nl-NL", names: ["dutch", "nld"] },
  { code: "he", name: "Hebrew", speech: "he-IL", names: ["hebrew", "heb"] },
  { code: "zh", name: "Chinese", speech: "zh-CN", names: ["chinese", "mandarin"] },
  { code: "ko", name: "Korean", speech: "ko-KR", names: ["korean", "kor"] },
  { code: "tr", name: "Turkish", speech: "tr-TR", names: ["turkish", "tur"] },
  { code: "uk", name: "Ukrainian", speech: "uk-UA", names: ["ukrainian", "ukr"] },
  { code: "sv", name: "Swedish", speech: "sv-SE", names: ["swedish", "swe"] },
  { code: "la", name: "Latin", speech: "it-IT", names: ["latin", "lat"] },
];

/** The languages shown first, in this order, unless the settings choose others. */
export const DEFAULT_LANGS = ["ja", "pl", "ar", "el", "pt", "ru", "es", "fr", "it", "de", "nl", "en"];

export const langByCode = (code: string): Lang | undefined => LANGS.find((l) => l.code === code);

/** A language named after a word: its code ("pl") or a name ("polish"). Two-letter codes only for the languages in
    the table, so "def come in" isn't Indonesian. */
export function langOf(s: string): Lang | undefined {
  const t = s.trim().toLowerCase();
  if (!t) return undefined;
  return LANGS.find((l) => l.code === t || l.names.includes(t) || l.name.toLowerCase() === t);
}

/** A language's name for Wiktionary's code or its name (an unknown code stays as it is). */
export const langName = (code: string) => langByCode(code)?.name ?? code;

/** What to say a word in for the browser's speech. */
export const speechLang = (code: string) => langByCode(code)?.speech ?? code;

// ── what's typed ─────────────────────────────────────────────────────────────

export interface WordReq {
  /** the word or phrase */
  word: string;
  /** the language it's in, when said ("def gato pt") */
  lang?: string;
  /** into this language (English → it: "tr cat to greek"), which Claude does */
  to?: string;
  /** "tr …": a trailing language may be the target */
  tr?: boolean;
}

const VERBS = ["define", "def", "translate", "tr"];

/** "def kot", "define gato pt", "tr kot polish", "tr cat to greek", "def kot in polish" → the word and languages;
    anything else null. */
export function wordQuery(q: string): WordReq | null {
  const m = /^\s*(\S+)\s+(\S[\s\S]*)$/.exec(q);
  if (!m || !VERBS.includes(m[1].toLowerCase())) return null;
  const tr = m[1].toLowerCase().startsWith("tr");
  const r = wordArgs(m[2], tr);
  return r && { ...r, tr: tr || undefined };
}

/** The words after the verb: a trailing "to/into X" is the target, "in/from X" or a bare trailing language the
    word's own language. */
export function wordArgs(text: string, tr = false): WordReq | null {
  const parts = text.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return null;
  let lang: string | undefined, to: string | undefined;
  if (parts.length >= 3) {
    const pre = parts[parts.length - 2].toLowerCase();
    const l = langOf(parts[parts.length - 1]);
    if (l && (pre === "to" || pre === "into")) { to = l.code; parts.splice(-2); }
    else if (l && (pre === "in" || pre === "from")) { lang = l.code; parts.splice(-2); }
  }
  if (!lang && !to && parts.length >= 2) {
    const l = langOf(parts[parts.length - 1]);
    if (l) { parts.pop(); if (tr) to = l.code; else lang = l.code; }
  }
  const word = parts.join(" ").replace(/^["“'‘]+|["”'’?.!,;:]+$/g, "").trim();
  return word ? { word, lang, to } : null;
}

/** A word worth a "Look up" row: one or two words of letters (any script), no digits or URL. */
export function lookupWorthy(q: string): boolean {
  const s = q.trim();
  if (!s || s.length > 40) return false;
  const ws = s.split(/\s+/);
  return ws.length <= 2 && ws.every((w) => /^[\p{L}\p{M}'’-]+$/u.test(w));
}

// ── Wiktionary ───────────────────────────────────────────────────────────────

export const wiktionaryApi = (word: string) => `https://en.wiktionary.org/api/rest_v1/page/definition/${encodeURIComponent(word.replace(/ /g, "_"))}`;
export const wiktionaryPage = (word: string, langName?: string) =>
  `https://en.wiktionary.org/wiki/${encodeURIComponent(word.replace(/ /g, "_"))}${langName ? `#${encodeURIComponent(langName.replace(/ /g, "_"))}` : ""}`;

export interface Sense {
  text: string;
  /** "genitive singular of kot": the word it's a form of */
  of?: string;
  example?: { text: string; translation?: string };
}

export interface WordEntry {
  /** Wiktionary's code ("other" entries get their language name as the code) */
  code: string;
  lang: string;
  pos: string;
  senses: Sense[];
}

interface RawDef { definition?: string; parsedExamples?: { example?: string; translation?: string }[] }
interface RawEntry { partOfSpeech?: string; language?: string; definitions?: RawDef[] }

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", "#39": "'" };

/** Wiktionary's HTML as plain text: styles, ruby readings and hidden bits out, tags out, entities decoded. */
export function plainText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<(rt|rp)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<span class="mw-empty-elt"[\s\S]*?<\/span>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => {
      if (e[0] === "#") { const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : m; }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/\s+/g, " ")
    .replace(/\(\s*\)/g, "")
    .replace(/\s+([,.;:)])/g, "$1")
    .replace(/\(\s+/g, "(")
    .trim();
}

/** The word a "form of" definition points at ("genitive singular of kot" → "kot"). */
function formOf(html: string): string | undefined {
  if (!/form-of-definition/.test(html)) return undefined;
  const link = /class="form-of-definition-link"[\s\S]*?<a [^>]*title="([^"]+)"/.exec(html);
  return link ? plainText(link[1]) : undefined;
}

/** Wiktionary's JSON (keyed by language code, "other" for the rest) → entries, with empty senses dropped. */
export function readWiktionary(json: unknown): WordEntry[] {
  if (!json || typeof json !== "object") return [];
  const out: WordEntry[] = [];
  for (const [key, list] of Object.entries(json as Record<string, unknown>)) {
    if (!Array.isArray(list)) continue;
    for (const e of list as RawEntry[]) {
      const senses: Sense[] = [];
      for (const d of e.definitions ?? []) {
        const text = plainText(d.definition ?? "");
        if (!text) continue;
        const ex = (d.parsedExamples ?? []).map((x) => ({ text: plainText(x.example ?? ""), translation: x.translation ? plainText(x.translation) : undefined })).find((x) => x.text);
        senses.push({ text, of: formOf(d.definition ?? ""), example: ex });
      }
      if (!senses.length) continue;
      const lang = e.language?.trim() || langName(key);
      out.push({ code: key === "other" ? lang : key, lang, pos: e.partOfSpeech?.trim() || "", senses });
    }
  }
  return out;
}

/** Entries by language, my languages first in their order (`order`: codes), then the rest as Wiktionary gave them;
    `lang` (asked for) before everything. */
export function byLanguage(entries: WordEntry[], order: string[], lang?: string): { code: string; lang: string; entries: WordEntry[]; mine: boolean }[] {
  const groups = new Map<string, { code: string; lang: string; entries: WordEntry[]; mine: boolean }>();
  for (const e of entries) {
    const g = groups.get(e.code) ?? { code: e.code, lang: e.lang, entries: [], mine: order.includes(e.code) || e.code === lang };
    g.entries.push(e);
    groups.set(e.code, g);
  }
  const rank = (code: string) => code === lang ? -1 : order.includes(code) ? order.indexOf(code) : 1000;
  return [...groups.values()].sort((a, b) => rank(a.code) - rank(b.code));
}

// ── cards ────────────────────────────────────────────────────────────────────

/** A line of a page's `## Cards` can't hold "::" inside a side, a new line, or start like a list. */
const side = (s: string) => s.replace(/::+/g, ":").replace(/\s*\n+\s*/g, " ").replace(/\s+/g, " ").trim();

/** The front of a word's card: "kot (Polish, noun)". */
export function wordFront(word: string, lang: string, pos?: string): string {
  const p = pos?.trim().toLowerCase();
  return side(`${word} (${langName(lang)}${p ? `, ${p}` : ""})`);
}

/** The card line: "kot (Polish, noun)::cat". */
export const wordCardLine = (front: string, back: string) => `${side(front)}::${side(back)}`;

/** A sense as the back of a card: its text, and its example with the translation when short. */
export function senseBack(s: Sense): string {
  const ex = s.example && s.example.text.length + (s.example.translation?.length ?? 0) <= 140
    ? ` — ${s.example.text}${s.example.translation ? ` (${s.example.translation})` : ""}` : "";
  return side(s.text + ex);
}

/** What Claude says about a word (src/state/words.ts asks for this shape). */
export interface ClaudeWord {
  word: string;
  /** a code from LANGS, else the language's name */
  lang: string;
  pos: string;
  gender?: string | null;
  /** a few key forms: "pl. koty" */
  forms?: string | null;
  meaning: string;
  example?: string | null;
  exampleTranslation?: string | null;
}

/** Claude's word as the back of a card: "cat · m., pl. koty — Kot śpi. (The cat is sleeping.)". */
export function claudeBack(w: ClaudeWord): string {
  const extra = [w.gender, w.forms].map((x) => x?.trim()).filter(Boolean).join(", ");
  const ex = w.example?.trim() ? ` — ${w.example.trim()}${w.exampleTranslation?.trim() ? ` (${w.exampleTranslation.trim()})` : ""}` : "";
  return side(`${w.meaning.trim()}${extra ? ` · ${extra}` : ""}${ex}`);
}

/** The per-language note's title and file: "Polish words", `Words/Polish words.md`. */
export const WORDS_FOLDER = "Words";
export const wordsTitle = (code: string) => `${langName(code)} words`;

export const WORDS_SYSTEM = `You are a concise bilingual dictionary for a language learner whose own language is English.
Answer only about the word or phrase asked. Give the dictionary form (lemma) when asked about an inflected form, and say which form it was in the meaning.
For each entry: the word in its own script (Greek, Arabic with vowel marks only if commonly written so, Japanese in kanji/kana with the reading in "forms"), its language as a two-letter code (en, ja, pl, ar, el, pt, ru, es, fr, it, de, nl, he, …), the part of speech in English lower case, the grammatical gender when the language has one (m., f., n.), a few key forms (plural, aspect pair, principal parts, reading) in one short line, the meaning in English (a few words, the most common senses first, separated by "; "), and one short, natural example sentence with its English translation.
Portuguese is European Portuguese (pt-PT). Spanish is Spain's. Keep everything short: these become flashcards.`;

/** The question for Claude. */
export function wordsPrompt(r: WordReq): string {
  if (r.to) return `Translate “${r.word}” into ${langName(r.to)}. Give one entry per common ${langName(r.to)} translation (at most 3), each entry's word in ${langName(r.to)} and its language "${r.to}". If “${r.word}” is already a ${langName(r.to)} word and not English, give its meanings in English instead.`;
  return `Look up “${r.word}”${r.lang ? ` (${langName(r.lang)})` : ""}. Give one entry per part of speech or clearly different meaning (at most 3).`;
}
