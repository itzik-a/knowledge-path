/* Cards Claude writes (PLAN.md §16, milestone 65), the parts that need no DOM or SDK: what Claude reads for a page
   (a saved link's summary, notes and saved article; a note, journal day or person's page; one stage of a study path
   with what its steps link to), the prompt, and a drafted card as its `## Cards` line (shared/cards.ts). The call
   is src/state/makecards.ts, from the device's own key only. Never rsarchive.org text. */
import type { Doc, Index } from "./index.ts";
import { resolve } from "./index.ts";
import { isRsarchive } from "./books.ts";
import { cardLine, isCloze, parsePageCards, withoutCards } from "./cards.ts";
import { parseStages } from "./vault.ts";
import { docText, kindLabel, titleOf } from "./vaultask.ts";

const MAX = 60_000;

export interface CardSource {
  title: string;
  kind: string;
  text: string;
  /** the page's cards already, so Claude doesn't repeat them */
  have: string[];
}

/** May Claude make cards from this page? Never a locked one. */
export const canMakeCards = (d: Doc | undefined): d is Doc =>
  !!d && !d.sealed && !d.private && ["note", "journal", "resource", "person", "path"].includes(d.kind) && !(d.kind === "resource" && isRsarchive(d.resource?.url));

const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n).replace(/\s+\S*$/, "") + " …" : s);

/** What Claude reads to make cards from a page (for a study path, one stage: its index in `parseStages`). */
export function cardSource(ix: Index, d: Doc, read: (path: string) => string | undefined, stage?: number): CardSource | null {
  if (!canMakeCards(d)) return null;
  const have = parsePageCards(d.body).map((c) => cardLine(c));
  const body = withoutCards(d.body);
  if (d.kind === "path") {
    const { intro, stages } = parseStages(body);
    const s = stage != null ? stages[stage] : undefined;
    if (!s) {
      const text = cut(body, MAX);
      return text.trim() ? { title: d.title, kind: "study path", text, have } : null;
    }
    // the stage's own text and steps, and what each step links to (its summary, notes, saved article: shortened)
    const parts = [intro && `About the path: ${cut(intro, 1500)}`, `Stage: ${s.title}`, s.text, s.steps.map((x) => `- ${x.text}`).join("\n")];
    let room = MAX - parts.join("\n\n").length;
    for (const st of s.steps) {
      const p = st.link ? resolve(ix, st.link) : undefined;
      const linked = p ? ix.docs.get(p) : undefined;
      if (!linked || linked.sealed || linked.private || room < 500) continue;
      if (linked.kind === "resource" && isRsarchive(linked.resource?.url) && !linked.body.trim()) continue;
      const t = cut(docText({ ...linked, body: withoutCards(linked.body) }, read), Math.min(12_000, room));
      if (!t.trim()) continue;
      parts.push(`<linked title="${titleOf(linked)}" kind="${kindLabel(linked)}">\n${t}\n</linked>`);
      room -= t.length;
    }
    return { title: `${d.title} · ${s.title}`, kind: "study path stage", text: parts.filter(Boolean).join("\n\n"), have };
  }
  const text = cut(d.kind === "resource" ? docText({ ...d, body }, read) : body, MAX);
  return text.trim() ? { title: titleOf(d), kind: kindLabel(d), text, have } : null;
}

export const CARDS_SYSTEM = `You write flashcards for spaced repetition from the user's own material: a saved article or book with their notes, a note, a journal entry, a person's page, or a stage of a study path. The cards are for remembering and understanding what matters in it, reviewed over months.

- Each card tests one idea. Prefer the key ideas, distinctions, causes, definitions and claims over trivia (dates, numbers and names only when they matter).
- A question must make sense on its own, months later, without the source in front of the user: name what it's about.
- Answers are short: a word, a phrase or one sentence.
- Two kinds: "qa" (a question and its answer) and "cloze" (one sentence, from the source or close to it, with one to three key words marked ==like this==; the marked words are what the user recalls). Mostly qa; a cloze when the wording itself is worth keeping.
- Write in the language of the material (often Hebrew or English).
- "from": a short exact quote (at most 15 words) from the material that the card rests on.
- Don't repeat the cards the page already has.
- Fewer good cards beat many weak ones: 5 to 15, fewer for short material; none if there's nothing worth remembering.`;

export function cardsPrompt(s: CardSource, harder: boolean): string {
  return [
    `<material title="${s.title.replace(/"/g, "'")}" kind="${s.kind}">\n${s.text}\n</material>`,
    s.have.length ? `Cards the page has already (don't repeat them):\n${s.have.map((l) => `- ${l}`).join("\n")}` : "",
    harder
      ? "Make harder cards: questions on why and how, on how the ideas connect with each other, and on applying them to a new case; few or no clozes."
      : "Make the cards.",
  ].filter(Boolean).join("\n\n");
}

/** A card as Claude drafts it (the structured output). */
export interface DraftCard { type: "qa" | "cloze"; question?: string | null; answer?: string | null; text?: string | null; from?: string | null }

/** A drafted card as its `## Cards` line, or null if it isn't a whole card. */
export function draftLine(c: DraftCard): string | null {
  if (c.type === "cloze") {
    const t = (c.text ?? "").trim();
    return t && isCloze(t) ? cardLine({ cloze: t }) : null;
  }
  const q = (c.question ?? "").trim(), a = (c.answer ?? "").trim();
  return q && a ? cardLine({ q, a }) : null;
}
