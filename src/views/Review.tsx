/* #review: flashcards from highlights and from pages' `## Cards` (shared/cards.ts, src/state/cards.ts). The cards
   due now, one at a time: the front (a cloze with its words hidden, a question, or where a passage is from and my
   comment), Show, then how well I remembered (Again / Hard / Good / Easy, FSRS picks when it comes back). "Type the
   answer" (this session) asks for a question's answer first, then shows both. Below, how many reviews each of the next
   seven days holds, and every card by source. */
import { todayISO } from "../../shared/vault.ts";
import { useEffect, useMemo, useRef, useState } from "react";
import { clozeParts, dueByDay, isCloze, isNew, reviewQueue, type Card } from "../../shared/cards.ts";
import { plainLinks } from "../../shared/books.ts";
import { IconCards, IconChevronDown } from "../components/Icons";
import { docHref } from "../lib/route";
import { preview, Rating, spanText, type Grade } from "../lib/srs";
import { showToast } from "../lib/toast";
import { gradeCard, removeCard, useCards } from "../state/cards";
import { Switch, useLocalState } from "../components/ui";
import { addDays, medDate, parseISO, shortDate } from "../lib/dates";
import { canSay, sayWord } from "../lib/sayword";
import { IconListen } from "../components/Icons";
import { useIndex } from "../state/store";
import { wordsLangOf } from "../state/words";
import { reviewOf } from "../components/Words";

const GRADES: { g: Grade; label: string; key: string }[] = [
  { g: Rating.Again, label: "Again", key: "1" },
  { g: Rating.Hard, label: "Hard", key: "2" },
  { g: Rating.Good, label: "Good", key: "3" },
  { g: Rating.Easy, label: "Easy", key: "4" },
];

/** Cards to review now (for the sidebar badge and Home). */
export function useDueCount(): number {
  const cards = useCards();
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(t); }, []);
  return useMemo(() => reviewQueue(cards, now).length, [cards, now]);
}

/** `of`: only this page's cards (a word note's Review, or the page picker). */
export function Review({ of }: { of?: string }) {
  const everyCard = useCards();
  const sources = useMemo(() => {
    const m = new Map<string, { title: string; n: number }>();
    for (const c of everyCard) m.set(c.path, { title: c.title, n: (m.get(c.path)?.n ?? 0) + 1 });
    return [...m.entries()].sort((a, b) => a[1].title.localeCompare(b[1].title));
  }, [everyCard]);
  const cards = useMemo(() => of ? everyCard.filter((c) => c.path === of) : everyCard, [everyCard, of]);
  const ofTitle = of ? sources.find(([p]) => p === of)?.[1].title : undefined;
  const [now, setNow] = useState(Date.now);
  // early: also what comes back within the next half hour (cards still being learnt)
  const [ahead, setAhead] = useState(false);
  const queue = useMemo(() => reviewQueue(cards, now + (ahead ? 30 * 60_000 : 0)), [cards, now, ahead]);
  const [done, setDone] = useState(0);
  const [typing, setTyping] = useState(false);
  const hasQa = useMemo(() => cards.some((c) => c.qa), [cards]);
  const card = queue[0];
  const soon = useMemo(() => cards.filter((c) => c.rec.srs && c.rec.srs.due > now && c.rec.srs.due <= now + 30 * 60_000).length, [cards, now]);
  // a card being learnt comes back within minutes: look again every 20 s
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 20_000); return () => clearInterval(t); }, []);

  const answer = (c: Card, g: Grade) => {
    const { due, undo } = gradeCard(c, g);
    setDone((x) => x + 1);
    setNow(Date.now());
    showToast(`${GRADES.find((x) => x.g === g)!.label}: back in ${spanText(due - Date.now())}`, { label: "Undo", run: () => { undo(); setDone((x) => Math.max(0, x - 1)); } });
  };

  return (
    <>
      <div className="page-head row-head">
        <div>
          <span className="eyebrow">{ofTitle ? `Only ${ofTitle}` : "From your highlights and pages"}</span>
          <h1 className="display">Flashcards</h1>
        </div>
        {hasQa && <label className="switch-row small"><Switch on={typing} onChange={setTyping} label="Type the answer" /> Type the answer</label>}
      </div>

      {sources.length > 1 && (
        <label className="fc-source small">
          <span className="muted">Cards from</span>
          <select className="text-input" value={of ?? ""} onChange={(e) => { location.hash = e.target.value ? reviewOf(e.target.value) : "#review"; }}>
            <option value="">Every page ({everyCard.length})</option>
            {sources.map(([p, s]) => <option key={p} value={p}>{s.title} ({s.n})</option>)}
          </select>
        </label>
      )}

      {card ? (
        <FlashCard key={`${card.key}-${card.rec.at}`} card={card} left={queue.length} done={done} typing={typing} onAnswer={(g) => answer(card, g)} />
      ) : (
        <section className="card review-done">
          {cards.length ? (
            <>
              <h2>{done ? "Done for now" : "Nothing to review now"}</h2>
              <p className="muted">
                {soon ? `${soon === 1 ? "A card you're learning comes" : `${soon} cards you're learning come`} back within half an hour.` : nextText(cards, now)}
              </p>
              {soon > 0 && <button type="button" className="btn sm" onClick={() => setAhead(true)}>Review {soon === 1 ? "it" : "them"} now</button>}
            </>
          ) : (
            <>
              <h2>No flashcards yet</h2>
              <p className="muted">Any highlight can be a card: press <IconCards width={16} height={16} className="inline-icon" /> beside it on its page. Mark words in it with <code>==…==</code> and the card hides them for you to recall; without marks, you recall the passage from where it's from and your comment.</p>
              <p className="muted">Or let Claude write them: on a saved link, note, journal day, person or study path, More → Make flashcards with Claude. They go in the page's <code>## Cards</code> section, where you can write your own too: <code>Question::Answer</code>, or a sentence with <code>==hidden words==</code>.</p>
            </>
          )}
        </section>
      )}

      <WeekAhead cards={cards} now={now} />
      {cards.length > 0 && <AllCards cards={cards} now={now} />}
    </>
  );
}

function nextText(cards: Card[], now: number) {
  const next = cards.filter((c) => c.rec.srs && c.rec.srs.due > now).sort((a, b) => a.rec.srs!.due - b.rec.srs!.due)[0];
  return next ? `The next one is due in ${spanText(next.rec.srs!.due - now)}.` : "";
}

function FlashCard({ card, left, done, typing, onAnswer }: { card: Card; left: number; done: number; typing: boolean; onAnswer: (g: Grade) => void }) {
  const [shown, setShown] = useState(false);
  const [typed, setTyped] = useState("");
  const typeBox = useRef<HTMLInputElement>(null);
  const qa = card.qa;
  const cloze = !qa && isCloze(card.h.quote);
  const typeIt = typing && !!qa;
  useEffect(() => { if (typeIt && !shown) typeBox.current?.focus(); }, [typeIt, shown]);
  // worked out as the answer shows: the card may have been left open a while
  const times = useMemo(() => preview(card.key, card.rec.srs), [card, shown]);
  // a word note's card: its word can be said in the note's language
  const lang = wordsLangOf(useIndex().docs.get(card.path));
  const sayable = qa && lang && canSay() ? qa.q.replace(/\s*\([^)]*\)\s*$/, "") : "";

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector("dialog[open]")) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (!shown && (e.key === " " || e.key === "Enter")) { e.preventDefault(); setShown(true); return; }
      const g = shown ? GRADES.find((x) => x.key === e.key) : undefined;
      if (g) { e.preventDefault(); onAnswer(g.g); }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [shown, onAnswer]);

  const words = card.h.quote.replace(/==/g, "").split(/\s+/);
  const cue = words.slice(0, 4).join(" ") + (words.length > 4 ? " …" : "");
  return (
    <section className="card flashcard" aria-live="polite">
      <div className="card-head">
        <span className="eyebrow">{isNew(card) ? "New" : "Review"} · {left} left{done ? ` · ${done} done` : ""}</span>
        <a className="link small clamp1" href={docHref(card.path)} dir="auto">{card.title}</a>
      </div>
      {qa ? (
        <div className="fc-front">
          <div className="fc-question-row">
            <p className="fc-question" dir="auto">{qa.q}</p>
            {sayable && <button type="button" className="icon-btn" aria-label="Say it" title="Say it" onClick={() => sayWord(sayable, lang!)}><IconListen /></button>}
          </div>
          {typeIt && !shown && (
            <form className="fc-type" onSubmit={(e) => { e.preventDefault(); setShown(true); }}>
              <input ref={typeBox} className="text-input" dir="auto" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Your answer" aria-label="Your answer" />
            </form>
          )}
          {shown && typeIt && typed.trim() && <p className="muted small fc-typed" dir="auto">You wrote: {typed}</p>}
          {shown && <p className="fc-answer" dir="auto">{qa.a}</p>}
        </div>
      ) : cloze ? (
        <blockquote className="fc-quote" dir="auto">
          {clozeParts(card.h.quote).map((p, i) => p.hidden
            ? (shown ? <mark key={i}>{p.text}</mark> : <span key={i} className="cloze-blank" aria-label="hidden words">{" ".repeat(Math.min(6, Math.max(2, Math.ceil(p.text.length / 4))))}</span>)
            : <span key={i}>{p.text}</span>)}
        </blockquote>
      ) : shown ? (
        <blockquote className="fc-quote" dir="auto">{card.h.quote}</blockquote>
      ) : (
        <div className="fc-front">
          <p className="muted small">Recall the passage that starts</p>
          <p className="fc-cue" dir="auto">{cue}</p>
        </div>
      )}
      {card.h.comment && <p className="muted small" dir="auto">{plainLinks(card.h.comment)}</p>}
      {!shown ? (
        <button type="button" className="btn primary fc-show" onClick={() => setShown(true)}>Show <kbd className="fc-kbd">Space</kbd></button>
      ) : (
        <div className="fc-grades" role="group" aria-label="How well did you remember it?">
          {GRADES.map(({ g, label, key }) => (
            <button key={g} type="button" className={`btn fc-grade g${g}`} onClick={() => onAnswer(g)}>
              <span>{label}</span>
              <span className="fc-when">{spanText(times[g])}</span>
              <kbd className="fc-kbd">{key}</kbd>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

/** Reviews due each day for a week, today with what's overdue. Nothing until a card has been answered once. */
function WeekAhead({ cards, now }: { cards: Card[]; now: number }) {
  const days = useMemo(() => dueByDay(cards, now), [cards, now]);
  const fresh = useMemo(() => cards.filter(isNew).length, [cards]);
  if (fresh === cards.length) return null;
  const total = days.reduce((a, b) => a + b, 0), max = Math.max(1, ...days);
  const today = todayISO(new Date(now));
  return (
    <section className="card fc-week" aria-labelledby="fc-week-title">
      <div className="card-head">
        <h2 id="fc-week-title">The week ahead</h2>
        <span className="muted small">{total} {total === 1 ? "review" : "reviews"}{fresh ? ` · ${fresh} new` : ""}</span>
      </div>
      <ol className="fc-days">
        {days.map((n, i) => {
          const day = addDays(today, i);
          const label = `${i ? shortDate(day) : "Today"}: ${n} ${n === 1 ? "review" : "reviews"}`;
          return (
            <li key={day} className={i ? undefined : "now"} title={label} aria-label={label}>
              <span className="fc-day-n" aria-hidden="true">{n}</span>
              <span className="fc-day-bar" aria-hidden="true" style={{ height: `${(n / max) * 72}px` }} />
              <span className="fc-day-name" aria-hidden="true">{i ? parseISO(day).toLocaleDateString("en-GB", { weekday: "short" }) : "Today"}</span>
            </li>
          );
        })}
      </ol>
      <p className="muted small">Today includes anything overdue. New cards join once you've answered them.</p>
    </section>
  );
}

/** Every card, by the file it's in, with when it's due; a card can be taken out. */
function AllCards({ cards, now }: { cards: Card[]; now: number }) {
  // folded at first, and questions only, so the answers aren't on screen under the card being reviewed
  const [open, setOpen] = useLocalState("knowledgePath.allCardsOpen", false);
  const groups = useMemo(() => {
    const m = new Map<string, Card[]>();
    for (const c of cards) m.set(c.path, [...(m.get(c.path) ?? []), c]);
    return [...m.entries()].sort((a, b) => a[1][0].title.localeCompare(b[1][0].title));
  }, [cards]);
  return (
    <section className="card">
      <h2 className="fc-all-head">
        <button type="button" className="fold-head" aria-expanded={open} onClick={() => setOpen(!open)}>
          <IconChevronDown className="fold-chev" /> All cards <span className="muted">· {cards.length}</span>
        </button>
      </h2>
      {open && groups.map(([path, cs]) => (
        <div key={path} className="fc-group">
          <a className="fc-group-head" href={docHref(path)} dir="auto">{cs[0].title}</a>
          <ul className="fc-list">
            {cs.map((c) => (
              <li key={c.key}>
                <span className="grow clamp2" dir="auto">{c.qa ? c.qa.q : c.h.quote.replace(/==[^=\n]+?==/g, "[…]")}</span>
                <span className="muted small fc-due">{dueText(c, now)}</span>
                <button type="button" className="icon-btn subtle on" aria-label={c.inPage ? "Remove the card from its page" : "Stop being a flashcard"} title={c.inPage ? "Remove the card from its page" : "Stop being a flashcard"} onClick={() => removeCard(c)}><IconCards /></button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function dueText(c: Card, now: number) {
  if (!c.rec.srs || c.rec.srs.state === 0) return "New";
  const d = c.rec.srs.due - now;
  if (d <= 0) return "Due";
  return d < 7 * 86_400_000 ? `In ${spanText(d)}` : medDate(todayISO(new Date(c.rec.srs.due)));
}
