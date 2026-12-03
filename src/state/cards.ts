/* Flashcards (shared/cards.ts): which highlights are cards, the cards written in pages' `## Cards`, and their
   schedules, in .hub/cards.json. */
import { useMemo } from "react";
import { addPageCards, cardKey, CARDS_PATH, collectCards, parseCardLine, parseCards, parsePageCards, qaKey, removePageCard, writeCards, type Card, type CardMap } from "../../shared/cards.ts";
import { setBody, splitFrontmatter, todayISO } from "../../shared/vault.ts";
import { review, type Grade } from "../lib/srs";
import { showToast } from "../lib/toast";
import { getIndex, readFile, useIndex, writeFile, writeFiles } from "./store";

export const readCards = (): CardMap => parseCards(readFile(CARDS_PATH));
const save = (m: CardMap) => writeFile(CARDS_PATH, writeCards(m));

/** Every card whose highlight is still there. Re-renders when the vault changes. */
export function useCards(): Card[] {
  const ix = useIndex();
  const raw = readFile(CARDS_PATH);
  return useMemo(() => collectCards(ix, parseCards(raw)).cards, [ix, raw]);
}

/** Is this highlight a card? */
export const isCard = (quote: string, m: CardMap = readCards()) => cardKey(quote) in m;

/** Make a highlight a card, or stop it being one (its schedule goes too), with Undo. */
export function setCard(path: string, quote: string, on: boolean) {
  const before = readCards();
  const k = cardKey(quote);
  if (on === k in before) return;
  const next = { ...before };
  if (on) next[k] = { src: path, added: todayISO(), at: Date.now() };
  else delete next[k];
  save(next);
  showToast(on ? "Made a flashcard" : "No longer a flashcard", { label: "Undo", run: () => save(before) });
}

/** Answer a card: when it comes back, and how to take the answer back. */
export function gradeCard(card: Card, grade: Grade): { due: number; undo: () => void } {
  const before = readCards();
  // a card from a page's `## Cards` has no record until its first review
  const had = before[card.key];
  const rec = had ?? (card.inPage ? card.rec : undefined);
  if (!rec) return { due: 0, undo: () => {} };
  const now = Date.now();
  const srs = review(rec.srs, grade, now);
  save({ ...before, [card.key]: { ...rec, src: card.path, at: now, srs } });
  return {
    due: srs.due,
    undo: () => {
      const cur = { ...readCards() };
      if (had) cur[card.key] = had;
      else delete cur[card.key];
      save(cur);
    },
  };
}

/** A highlight's text changed: its card follows (the schedule kept). */
export function moveCard(path: string, from: string, to: string | null) {
  const m = readCards();
  const a = cardKey(from);
  if (!(a in m)) return;
  const next = { ...m };
  const rec = next[a];
  delete next[a];
  if (to != null) next[cardKey(to)] = { ...rec, src: path, at: Date.now() };
  save(next);
}

/** Cards whose highlight is gone from every file (removed elsewhere, or in Obsidian). */
export function forgetLostCards() {
  const m = readCards();
  const { lost } = collectCards(getIndex(), m);
  if (!lost.length) return;
  const next = { ...m };
  for (const k of lost) delete next[k];
  save(next);
}

/** Put cards in a page's `## Cards` section (they start as new, added today), with Undo. Returns how many were new. */
export function addCardsToPage(path: string, lines: string[]): number {
  const c = readFile(path);
  if (c == null) return 0;
  const body = splitFrontmatter(c).body;
  const next = addPageCards(body, lines);
  if (next === body) return 0;
  const before = readFile(CARDS_PATH);
  const m = readCards();
  const now = Date.now();
  for (const l of lines) {
    const p = parseCardLine(l);
    if (!p) continue;
    const k = p.q != null ? qaKey(p.q) : cardKey(p.cloze!);
    if (!(k in m)) m[k] = { src: path, added: todayISO(), at: now };
  }
  const n = parsePageCards(next).length - parsePageCards(body).length;
  writeFiles([{ path, content: setBody(c, next) }, { path: CARDS_PATH, content: writeCards(m) }]);
  showToast(`${n} ${n === 1 ? "card" : "cards"} added to the page`, {
    label: "Undo",
    run: () => writeFiles([{ path, content: c }, ...(before != null ? [{ path: CARDS_PATH, content: before }] : [])]),
  });
  return n;
}

/** Take a card out: a highlight stops being one; a card written in a page loses its line. With Undo. */
export function removeCard(card: Card) {
  if (!card.inPage) { setCard(card.path, card.h.quote, false); return; }
  const c = readFile(card.path);
  if (c == null) return;
  const before = readFile(CARDS_PATH);
  const m = readCards();
  delete m[card.key];
  writeFiles([{ path: card.path, content: setBody(c, removePageCard(splitFrontmatter(c).body, card.key)) }, { path: CARDS_PATH, content: writeCards(m) }]);
  showToast("Card removed from the page", {
    label: "Undo",
    run: () => writeFiles([{ path: card.path, content: c }, ...(before != null ? [{ path: CARDS_PATH, content: before }] : [])]),
  });
}
