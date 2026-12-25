/* A word note's line under its title (PLAN.md §27): how many words, how many due, and Review, which opens the
   flashcards of this page alone (#review?of=<path>). */
import { useMemo } from "react";
import { reviewQueue } from "../../shared/cards.ts";
import type { Doc } from "../../shared/index.ts";
import { langName } from "../../shared/words.ts";
import { uri } from "../lib/route";
import { useCards } from "../state/cards";
import { wordsLangOf } from "../state/words";

export const reviewOf = (path: string) => `#review?of=${uri(path)}`;

export function WordsLine({ d }: { d: Doc }) {
  const code = wordsLangOf(d);
  const cards = useCards();
  const mine = useMemo(() => cards.filter((c) => c.path === d.path), [cards, d.path]);
  if (!code) return null;
  const due = reviewQueue(mine, Date.now()).length;
  return (
    <p className="words-line small">
      <span className="muted">{langName(code)} · {mine.length} {mine.length === 1 ? "word" : "words"}{due ? ` · ${due} to review` : ""}</span>
      {mine.length > 0 && <a className="btn sm" href={reviewOf(d.path)}>Review{due ? ` ${due}` : ""}</a>}
      <span className="muted">Add words from search: <kbd>def</kbd> word</span>
    </p>
  );
}
