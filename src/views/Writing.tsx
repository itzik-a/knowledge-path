/* #writing: learning to write (PLAN.md §41). This week (today's journal, the week's lessons, what to make, the drill),
   the whole course, and the pieces written so far. The course is shared/writing.ts; settings and lessons
   src/state/writing.ts. */
import { useMemo, type ReactNode } from "react";
import type { Doc, Index } from "../../shared/index.ts";
import { journalPath } from "../../shared/vault.ts";
import {
  COURSE_WEEKS, DRILLS, LESSONS, WEEKS, courseDay, courseWeek, essayFormOf, journalDays, missTwice, pieceOf, plusDays,
  weekInfo, weekProgress, wordsByDay, type Lesson, type WeekProgress,
} from "../../shared/writing.ts";
import { DocRow } from "../components/bits";
import { IconCheck, IconJournal } from "../components/Icons";
import { Menu, Seg } from "../components/ui";
import { longDate, shortDate, todayISO } from "../lib/dates";
import { docHref, go } from "../lib/route";
import { useIndex } from "../state/store";
import { createEssay, createInsight, openLesson, setWritingPrefs, startCourse, useWritingPrefs } from "../state/writing";

type Tab = "week" | "course" | "pieces";
const TABS: { id: Tab; label: string; href: string }[] = [
  { id: "week", label: "This week", href: "#writing" },
  { id: "course", label: "Course", href: "#writing/course" },
  { id: "pieces", label: "Pieces", href: "#writing/pieces" },
];

/** The writing files and journal days, for shared/writing.ts. */
export const writingDocs = (ix: Index): Doc[] => [...ix.docs.values()].filter((d) => d.kind === "journal" || (d.kind === "note" && !!pieceOf(d.fm)));

export function Writing({ sub }: { sub?: string }) {
  const ix = useIndex();
  const prefs = useWritingPrefs();
  const tab: Tab = TABS.some((t) => t.id === sub) ? sub as Tab : "week";
  const docs = useMemo(() => writingDocs(ix), [ix]);
  const today = todayISO();
  const started = prefs.started;
  const week = started ? courseWeek(started, today) : 0;
  const pieces = docs.filter((d) => { const k = pieceOf(d.fm); return k === "insight" || k === "essay" || k === "drill"; });

  return (
    <>
      <div className="page-head row-head">
        <div>
          <h1 className="display">Writing</h1>
          <p className="muted">{!started ? "A course in writing, from the journal to articles"
            : week === 0 ? `The course starts ${longDate(started)}`
            : week > COURSE_WEEKS ? "After the course: keep the rhythm"
            : `Week ${week} of ${COURSE_WEEKS} · ${weekInfo(week).title}`}</p>
        </div>
        {started && (
          <div className="head-actions">
            <Menu label="Course options" items={[
              { label: "New insight note", run: () => go(docHref(createInsight({}))) },
              { label: "New mini essay", run: () => go(docHref(createEssay("mini"))) },
              { label: "New article", run: () => go(docHref(createEssay("article"))) },
              "-",
              { label: "Reflect on journal days", checked: prefs.reflect !== false, run: () => setWritingPrefs({ reflect: prefs.reflect === false ? undefined : false }, prefs.reflect === false ? "Reflect shows on journal days" : "Reflect hidden on journal days") },
              { label: "Dig in the third person", checked: !!prefs.thirdPerson, run: () => setWritingPrefs({ thirdPerson: prefs.thirdPerson ? undefined : true }, prefs.thirdPerson ? "Dig asks about “you”" : prefs.name ? `Dig asks about ${prefs.name}` : "Dig asks by name: set it from a journal day's Reflect ⋯") },
              "-",
              { label: "Start the course again today", run: () => startCourse() },
              { label: "Go back a week", run: () => setWritingPrefs({ started: plusDays(started, 7) }, "Moved the course back a week") },
              ...(week > 1 ? [{ label: "Skip ahead a week", run: () => setWritingPrefs({ started: plusDays(started, -7) }, "Moved the course ahead a week") }] : []),
            ]} />
          </div>
        )}
      </div>
      {!started ? <StartCard /> : (
        <>
          <Seg<Tab> label="Writing" className="full anime-tabs books-tabs" value={tab} onChange={(id) => location.replace(TABS.find((t) => t.id === id)!.href)}
            options={TABS.map((t) => ({ id: t.id, label: <>{t.label}{t.id === "pieces" && pieces.length ? <span className="seg-count"> {pieces.length}</span> : null}</> }))} />
          {tab === "week" && <ThisWeek docs={docs} started={started} />}
          {tab === "course" && <Course docs={docs} week={week} />}
          {tab === "pieces" && <Pieces ix={ix} docs={pieces} />}
        </>
      )}
    </>
  );
}

function StartCard() {
  return (
    <section className="card write-start">
      <p>Twelve weeks, about 25 minutes a day, from a daily journal to your first article. Each week has two short lessons, a drill and something to write; the lessons' main points become flashcards.</p>
      <ol className="write-steps">
        <li><b>Weeks 1–4: the journal.</b> Write every day, dig into the moments that matter, and plant <i>seeds</i>: what might be true beyond today.</li>
        <li><b>Weeks 5–7: insight notes.</b> Grow seeds and reading into notes of one idea each, written from memory first.</li>
        <li><b>Weeks 8–10: mini essays.</b> One claim in about 300 words, revised sentence by sentence.</li>
        <li><b>Weeks 11–12: an article,</b> outlined, drafted badly, rested and rebuilt.</li>
      </ol>
      <p className="muted small">Claude can coach (only when you ask), but never writes for you: the point is that you do the thinking.</p>
      <div className="btn-row"><button type="button" className="btn primary" onClick={() => startCourse()}>Start the course today</button></div>
    </section>
  );
}

// ── this week ────────────────────────────────────────────────
function ThisWeek({ docs, started }: { docs: Doc[]; started: string }) {
  const today = todayISO();
  if (courseDay(started, today) < 0) return <section className="card empty"><p className="muted">The course starts {longDate(started)}.</p></section>;
  const p = weekProgress(docs, started, today);
  return (
    <>
      <TodayCard docs={docs} started={started} />
      <WeekCard p={p} />
      <DaysCard docs={docs} started={started} />
    </>
  );
}

const MISS: Record<string, string> = {
  wrote: "Written today.",
  ok: "Write a little today.",
  once: "You missed yesterday: one day doesn't matter, two do. Write something today, even a few lines.",
  twice: "Two days missed. Start again today with just a few lines; never miss twice.",
};

function TodayCard({ docs, started }: { docs: Doc[]; started: string }) {
  const today = todayISO();
  const words = wordsByDay(docs).get(today) ?? 0;
  const m = missTwice(journalDays(docs), today, started);
  const info = weekInfo(Math.max(1, courseWeek(started, today)));
  return (
    <a className="card journal-card write-today" href={docHref(journalPath(today))}>
      <span className="journal-icon"><IconJournal /></span>
      <span className="grow">
        <b>{words ? `Today's entry · ${words} words` : "Write today's entry"}</b>
        <span className="muted small">{info.daily}</span>
        <span className={`small write-miss m-${m.state}`}>{MISS[m.state]}{m.run > 1 ? ` · ${m.run} days written` : ""}</span>
      </span>
      <span className="chev">›</span>
    </a>
  );
}

function WeekCard({ p }: { p: WeekProgress }) {
  const { info } = p;
  const count = info.product.count;
  const act: ReactNode =
    info.product.kind === "insight" ? <button type="button" className="btn sm" onClick={() => go(docHref(createInsight({})))}>New insight note</button>
    : info.product.kind === "mini" ? <button type="button" className="btn sm" onClick={() => go(docHref(createEssay("mini")))}>New mini essay</button>
    : info.product.kind === "article" ? <ArticleButton />
    : null;
  return (
    <section className="card">
      <div className="card-head"><h2>{p.week > COURSE_WEEKS ? "This week" : `Week ${p.week}: ${info.title}`}</h2><span className="muted small">{shortDate(p.from)} – {shortDate(p.to)}</span></div>
      {p.lessons.length > 0 && (
        <ul className="item-list write-lessons">
          {p.lessons.map(({ lesson, done }) => <LessonRow key={lesson.id} lesson={lesson} done={done} />)}
        </ul>
      )}
      <div className="write-goal">
        <div className="grow">
          <b>{info.product.text}</b>
          <span className="progress" aria-hidden="true"><span style={{ width: `${Math.min(100, (p.made / count) * 100)}%` }} /></span>
          <span className="muted small">{Math.min(p.made, count)} of {count}{p.made > count ? ` (+${p.made - count})` : ""}</span>
        </div>
        {act}
      </div>
      {info.drills.length > 0 && (
        <p className="small write-drill"><b>Drill:</b> {info.drills.map((id) => DRILLS.find((d) => d.id === id)!).map((d) => <span key={d.id}>{d.name}: <span className="muted">{d.what}</span> </span>)}
          {p.drillsDone > 0 && <span className="muted"> · {p.drillsDone} done this week</span>}</p>
      )}
    </section>
  );
}

function ArticleButton() {
  const ix = useIndex();
  const open = [...ix.docs.values()].find((d) => pieceOf(d.fm) === "essay" && essayFormOf(d.fm) === "article" && d.fm.stage !== "done");
  return open ? <a className="btn sm" href={docHref(open.path)}>Open the article</a>
    : <button type="button" className="btn sm" onClick={() => go(docHref(createEssay("article")))}>Start an article</button>;
}

function LessonRow({ lesson, done }: { lesson: Lesson; done: boolean }) {
  return (
    <li>
      <button type="button" className="item-link write-lesson" onClick={() => void openLesson(lesson.id)}>
        <span className={`write-tick${done ? " on" : ""}`} aria-hidden="true">{done ? <IconCheck width={14} height={14} /> : lesson.n}</span>
        <span className="grow">
          <span className="item-title">{lesson.title}</span>
          <span className="item-meta clamp1">{lesson.summary}</span>
        </span>
        <span className="sr-only">{done ? "done" : "not done yet"}</span>
      </button>
    </li>
  );
}

/** The last 14 days: a square each, filled by how much was written. */
function DaysCard({ docs, started }: { docs: Doc[]; started: string }) {
  const today = todayISO();
  const words = wordsByDay(docs);
  const days = Array.from({ length: 14 }, (_, i) => plusDays(today, i - 13));
  const total = days.reduce((n, d) => n + (words.get(d) ?? 0), 0);
  return (
    <section className="card">
      <div className="card-head"><h2>Two weeks</h2><span className="muted small">{total.toLocaleString("en-GB")} words</span></div>
      <div className="write-days" role="list">
        {days.map((d) => {
          const n = words.get(d) ?? 0;
          const before = d < started;
          return (
            <a key={d} role="listitem" href={docHref(journalPath(d))} className={`write-day${n >= 300 ? " lots" : n >= 50 ? " some" : n > 0 ? " few" : ""}${before ? " before" : ""}${d === today ? " today" : ""}`}
              title={`${shortDate(d)}: ${n} words`} aria-label={`${shortDate(d)}: ${n} words`}>
              <span>{Number(d.slice(8))}</span>
            </a>
          );
        })}
      </div>
    </section>
  );
}

// ── the course ───────────────────────────────────────────────
function Course({ docs, week }: { docs: Doc[]; week: number }) {
  const done = new Set(docs.filter((d) => pieceOf(d.fm) === "lesson" && d.fm.done).map((d) => String(d.fm.lesson)));
  return (
    <>
      {WEEKS.map((w) => (
        <section key={w.n} className={`card write-week${w.n === week ? " now" : ""}`}>
          <div className="card-head"><h2>Week {w.n}: {w.title}</h2>{w.n === week && <span className="eyebrow">Now</span>}</div>
          <p className="small muted">{w.daily}. {w.product.text}.{w.drills.length ? ` Drill: ${w.drills.map((id) => DRILLS.find((d) => d.id === id)!.name).join(", ")}.` : ""}</p>
          <ul className="item-list write-lessons">
            {LESSONS.filter((l) => l.week === w.n).map((l) => <LessonRow key={l.id} lesson={l} done={done.has(l.id)} />)}
          </ul>
        </section>
      ))}
      <p className="muted small write-note">After week 12: journal every day, an insight and a mini essay each week, an article a month.</p>
    </>
  );
}

// ── pieces ───────────────────────────────────────────────────
function Pieces({ ix, docs }: { ix: Index; docs: Doc[] }) {
  const sorted = [...docs].sort((a, b) => (b.updated ?? b.created ?? "").localeCompare(a.updated ?? a.created ?? ""));
  const groups: [string, Doc[]][] = [
    ["Insight notes", sorted.filter((d) => pieceOf(d.fm) === "insight")],
    ["Mini essays", sorted.filter((d) => pieceOf(d.fm) === "essay" && essayFormOf(d.fm) === "mini")],
    ["Articles", sorted.filter((d) => pieceOf(d.fm) === "essay" && essayFormOf(d.fm) === "article")],
    ["Drills", sorted.filter((d) => pieceOf(d.fm) === "drill")],
  ];
  if (!docs.length) return <section className="card empty"><p className="muted">Nothing written yet beyond the journal. Insight notes, essays and drills will gather here.</p></section>;
  return (
    <>
      {groups.filter(([, list]) => list.length).map(([title, list]) => (
        <section key={title} className="card">
          <div className="card-head"><h2>{title} <span className="muted">· {list.length}</span></h2></div>
          <ul className="item-list">{list.map((d) => <DocRow key={d.path} d={d} ix={ix} showTopics={false} />)}</ul>
        </section>
      ))}
    </>
  );
}

/** Home's Writing card: today's entry and this week's lessons and goal (or an offer to start). */
export function WritingHomeCard() {
  const ix = useIndex();
  const prefs = useWritingPrefs();
  const docs = useMemo(() => writingDocs(ix), [ix]);
  const today = todayISO();
  if (!prefs.started || courseDay(prefs.started, today) < 0) {
    return (
      <a className="card journal-card" href="#writing">
        <span className="journal-icon"><IconJournal /></span>
        <span className="grow"><b>Learn to write</b><span className="muted small">A 12-week course: the journal, insight notes, essays.</span></span>
        <span className="chev">›</span>
      </a>
    );
  }
  const p = weekProgress(docs, prefs.started, today);
  const next = p.lessons.find((l) => !l.done);
  const m = missTwice(journalDays(docs), today, prefs.started);
  return (
    <div className="write-home">
      {next && <ul className="item-list write-lessons"><LessonRow lesson={next.lesson} done={false} /></ul>}
      <a className="write-home-goal" href="#writing">
        <span className="grow"><b>{p.info.product.text}</b> <span className="muted small">· {Math.min(p.made, p.info.product.count)} of {p.info.product.count}</span></span>
        {m.state !== "wrote" && <span className={`small write-miss m-${m.state}`}>{m.state === "once" || m.state === "twice" ? "Write today" : "Not written today"}</span>}
      </a>
    </div>
  );
}

/** For Home's heading: "Week 3 · Digging". */
export function writingHomeTitle(started?: string): string {
  if (!started) return "Writing";
  const w = courseWeek(started, todayISO());
  return w === 0 ? "Writing" : w > COURSE_WEEKS ? "Writing" : `Writing · week ${w}`;
}
