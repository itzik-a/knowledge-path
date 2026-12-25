/* Words (PLAN.md §27): Claude's look-up from this device's key, the per-language notes and saving a word as a card
   in one, and the languages shown first. What's typed, Wiktionary's answer and the card line are shared/words.ts;
   Wiktionary itself is src/lib/wiktionary.ts. */
import { addPageCards, CARDS_PATH, parsePageCards, qaKey, writeCards } from "../../shared/cards.ts";
import { DEFAULT_LANGS, langByCode, langName, WORDS_FOLDER, WORDS_SYSTEM, wordsPrompt, wordsTitle, type ClaudeWord, type WordReq } from "../../shared/words.ts";
import { setBody, splitFrontmatter, todayISO } from "../../shared/vault.ts";
import { IN_CONTEXT_SYSTEM, inContextPrompt } from "../../shared/translate.ts";
import type { Doc } from "../../shared/index.ts";
import { claudeClient, claudeError, claudeKey, modelFor, recordSpend } from "../lib/claude";
import { showToast } from "../lib/toast";
import { createNote } from "./actions";
import { readCards } from "./cards";
import { readSettings, writeSetting } from "./settings";
import { getIndex, readFile, removeFiles, writeFiles } from "./store";

// ── my languages (all devices, `.hub/settings.json` `wordLangs`) ─────────────

export function wordLangsOf(s: Record<string, unknown> = readSettings()): string[] {
  const v = s.wordLangs;
  return Array.isArray(v) && v.every((x) => typeof x === "string") && v.length ? v as string[] : DEFAULT_LANGS;
}

export function setWordLangs(codes: string[]) {
  const same = codes.length === DEFAULT_LANGS.length && codes.every((c, i) => c === DEFAULT_LANGS[i]);
  writeSetting("wordLangs", same || !codes.length ? undefined : codes);
}

// ── Claude ───────────────────────────────────────────────────────────────────

/** Claude's entries for a word (or English → `to`), from this device's key, the model for Words (Haiku by default). */
export async function askWord(r: WordReq, signal?: AbortSignal): Promise<{ words: ClaudeWord[]; usd: number; model: string }> {
  if (!claudeKey()) throw new Error("Add a Claude key on this device first (Vault & settings → Claude).");
  const model = modelFor("words");
  const [{ client, Anthropic }, { zodOutputFormat }, { z }] = await Promise.all([
    claudeClient(), import("@anthropic-ai/sdk/helpers/zod"), import("zod"),
  ]);
  const Out = z.object({
    entries: z.array(z.object({
      word: z.string(), lang: z.string(), pos: z.string(), gender: z.string().nullable(), forms: z.string().nullable(),
      meaning: z.string(), example: z.string().nullable(), exampleTranslation: z.string().nullable(),
    })),
  });
  try {
    const res = await client.messages.parse({
      model,
      max_tokens: 1500,
      system: WORDS_SYSTEM,
      output_config: { effort: "low", format: zodOutputFormat(Out) },
      messages: [{ role: "user", content: wordsPrompt(r) }],
    }, { signal });
    const usd = recordSpend(model, res.usage);
    if (res.stop_reason === "refusal") throw new Error("Claude declined this one");
    if (!res.parsed_output) throw new Error("The answer didn't come back whole; try again");
    const words = res.parsed_output.entries
      .filter((e) => e.word.trim() && e.meaning.trim())
      .map((e) => ({ ...e, lang: langByCode(e.lang.trim().toLowerCase())?.code ?? e.lang.trim() }));
    return { words, usd, model };
  } catch (e) {
    if (signal?.aborted) throw new Error("Stopped");
    throw claudeError(e, Anthropic);
  }
}

/** What a word means in its sentence (the word drawer's "In this sentence", PLAN.md §45): asked only on that tap, from
    this device's key, the model for Words; two short lines (the meaning here, then "Hebrew: …"). */
export async function askInContext(word: string, sentence: string, book?: string, signal?: AbortSignal): Promise<{ text: string; usd: number; model: string }> {
  if (!claudeKey()) throw new Error("Add a Claude key on this device first (Vault & settings → Claude).");
  const model = modelFor("words");
  const { client, Anthropic } = await claudeClient();
  try {
    const res = await client.messages.create({
      model,
      max_tokens: 2000, // (thinking counts too, and with 300 could leave no room for the two lines)
      system: IN_CONTEXT_SYSTEM,
      output_config: { effort: "low" },
      messages: [{ role: "user", content: inContextPrompt(word, sentence, book) }],
    }, { signal });
    const usd = recordSpend(model, res.usage);
    if (res.stop_reason === "refusal") throw new Error("Claude declined this one");
    if (res.stop_reason === "max_tokens") throw new Error("The answer was cut off; try again");
    const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
    if (!text) throw new Error("No answer came back; try again");
    return { text, usd, model };
  } catch (e) {
    if (signal?.aborted) throw new Error("Stopped");
    throw claudeError(e, Anthropic);
  }
}

// ── the notes and the cards ──────────────────────────────────────────────────

/** A language's note: `words: <code>` in its frontmatter (so a renamed one is still found), else by its title. */
export function wordsNote(code: string, ix = getIndex()): Doc | undefined {
  let byTitle: Doc | undefined;
  for (const d of ix.docs.values()) {
    if (d.kind !== "note") continue;
    if (d.fm.words === code) return d;
    if (!byTitle && d.title === wordsTitle(code)) byTitle = d;
  }
  return byTitle;
}

/** The language a page's cards are in, when it's a word note. */
export const wordsLangOf = (d?: Doc) => typeof d?.fm.words === "string" ? d.fm.words : undefined;

/** The topic for a language's new note: one named after the language, else "Languages". */
function topicFor(code: string): string[] {
  const ix = getIndex();
  const names = [langName(code).toLowerCase(), "languages", "language learning"];
  for (const n of names) {
    const t = [...ix.topics.values()].find((x) => x.name.toLowerCase() === n);
    if (t) return [t.id];
  }
  return [];
}

export interface Saved { ok: boolean; text: string; path?: string }

/** Keep a word as a card in its language's note (made on the first save), with one Undo for both. */
export function saveWordCard(code: string, front: string, back: string): Saved {
  const f = front.trim(), b = back.trim();
  if (!f || !b) return { ok: false, text: "The card needs both sides" };
  const line = `${f.replace(/::+/g, ":")}::${b.replace(/::+/g, ":")}`;
  const lang = langName(code);
  const ix = getIndex();
  const note = wordsNote(code, ix);
  if (note?.sealed) return { ok: false, text: `${note.title} is locked on this device` };

  let path = note?.path;
  let made = false;
  if (!path) {
    path = createNote({
      title: wordsTitle(code), folder: WORDS_FOLDER, topics: topicFor(code),
      fm: { words: code, inbox: topicFor(code).length ? undefined : false },
      body: `Words in ${lang}, kept from look-ups. Each line of Cards is a flashcard: the word, then what it means.\n`,
    });
    made = true;
  }
  const content = readFile(path)!;
  const body = splitFrontmatter(content).body;
  const q = line.slice(0, line.indexOf("::"));
  if (parsePageCards(body).some((c) => c.key === qaKey(q))) {
    if (made) removeFiles([path]);
    return { ok: true, text: `Already a card in ${wordsTitle(code)}`, path };
  }
  const next = addPageCards(body, [line]);
  const before = readFile(CARDS_PATH);
  const m = readCards();
  m[qaKey(q)] ??= { src: path, added: todayISO(), at: Date.now() };
  writeFiles([{ path, content: setBody(content, next) }, { path: CARDS_PATH, content: writeCards(m) }]);
  const p = path;
  const text = `Saved to ${wordsTitle(code)}`;
  showToast(text, {
    label: "Undo",
    run: () => {
      if (before != null) writeFiles([{ path: CARDS_PATH, content: before }]); else removeFiles([CARDS_PATH]);
      if (made) removeFiles([p]); else writeFiles([{ path: p, content }]);
    },
  });
  return { ok: true, text, path };
}
