/* #writing: learning to write (PLAN.md §41). This week (today's journal, the week's lessons, what to make, the drill),
   the whole course, and the pieces written so far. The course is shared/writing.ts; settings and lessons
   src/state/writing.ts. */
import { useMemo, useState, type ReactNode } from "react";
import { resolve, type Doc, type Index } from "../../shared/index.ts";
import { journalPath } from "../../shared/vault.ts";
import {
  COURSE_WEEKS, DRILLS, LESSONS, WEEKS, courseDay, courseWeek, daysBetween, essayFormOf, journalDays, missTwice, pieceOf, plusDays,
  STAGES, courseWindow, stageOf, weekInfo, weekProgress, weekRange, wordsByDay, wordsByWeek, type Lesson, type WeekProgress,
} from "../../shared/writing.ts";
import { TRIGGERS, type Trigger } from "../../shared/reflect.ts";
import { allSeeds, isOpenSeed, seedsBetween, type Seed } from "../../shared/seeds.ts";
import { DocRow } from "../components/bits";
import { IconCheck, IconJournal } from "../components/Icons";
import { Menu, Seg } from "../components/ui";
import { longDate, shortDate, todayISO } from "../lib/dates";
import { docHref, go } from "../lib/route";
import { allRecords, useIndex, useVault } from "../state/store";
import { FEEDBACK_DIR, RUBRICS, calibration, readFeedback } from "../../shared/coach.ts";
import { createDrill, createEssay, createInsight, dropSeed, growSeed, openLesson, seedToToday, seedsReviewed, setWritingPrefs, startCourse, useWritingPrefs } from "../state/writing";

type Tab = "week" | "seeds" | "course" | "pieces" | "progress";
const TABS: { id: Tab; label: string; href: string }[] = [
  { id: "week", label: "This week", href: "#writing" },
  { id: "seeds", label: "Seeds", href: "#writing/seeds" },
  { id: "course", label: "Course", href: "#writing/course" },
  { id: "pieces", label: "Pieces", href: "#writing/pieces" },
  { id: "progress", label: "Progress", href: "#writing/progress" },
];

/** Every seed in the journal and notes, newest first. */
export const seedsOf = (ix: Index): Seed[] => allSeeds([...ix.docs.values()].filter((d) => (d.kind === "journal" || d.kind === "note") && !d.sealed));

/** The writing files and journal days, for shared/writing.ts. */
export const writingDocs = (ix: Index): Doc[] => [...ix.docs.values()].filter((d) => d.kind === "journal" || (d.kind === "note" && !!pieceOf(d.fm)));

export function Writing({ sub }: { sub?: string }) {
  const ix = useIndex();
  const prefs = useWritingPrefs();
  const tab: Tab = TABS.some((t) => t.id === sub) ? sub as Tab : "week";
  const docs = useMemo(() => writingDocs(ix), [ix]);
  const seeds = useMemo(() => seedsOf(ix), [ix]);
  const open = seeds.filter(isOpenSeed);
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
              ...DRILLS.map((x) => ({ label: `Drill: ${x.name}`, run: () => go(docHref(createDrill(x.id))) })),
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
          <Seg<Tab> label="Writing" className="full shelf-tabs books-tabs" value={tab} onChange={(id) => location.replace(TABS.find((t) => t.id === id)!.href)}
            options={TABS.map((t) => ({ id: t.id, label: <>{t.label}{t.id === "pieces" && pieces.length ? <span className="seg-count"> {pieces.length}</span> : t.id === "seeds" && open.length ? <span className="seg-count"> {open.length}</span> : null}</> }))} />
          {tab === "week" && <ThisWeek docs={docs} started={started} seeds={seeds} />}
          {tab === "seeds" && <Seeds ix={ix} seeds={seeds} reviewed={prefs.reviewed} />}
          {tab === "course" && <Course docs={docs} week={week} />}
          {tab === "pieces" && <Pieces ix={ix} docs={pieces} />}
          {tab === "progress" && <Progress ix={ix} docs={docs} started={started} />}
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
function ThisWeek({ docs, started, seeds }: { docs: Doc[]; started: string; seeds: Seed[] }) {
  const today = todayISO();
  if (courseDay(started, today) < 0) return <section className="card empty"><p className="muted">The course starts {longDate(started)}.</p></section>;
  const range = weekRange(started, today);
  const p = weekProgress(docs, started, today, seedsBetween(seeds, range.from, range.to));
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
        <div className="write-drill">
          {info.drills.map((id) => DRILLS.find((d) => d.id === id)!).map((d) => (
            <div key={d.id} className="write-panel-row">
              <span className="grow small"><b>Drill: {d.name}.</b> <span className="muted">{d.what}</span></span>
              <button type="button" className="btn ghost sm" onClick={() => go(docHref(createDrill(d.id)))}>Start</button>
            </div>
          ))}
          {p.drillsDone > 0 && <p className="muted small">{p.drillsDone} done this week</p>}
        </div>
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

// ── seeds ────────────────────────────────────────────────────
const triggerName = (t?: Trigger) => (t ? TRIGGERS.find((x) => x.id === t)!.name : "Seed");

function Seeds({ ix, seeds, reviewed }: { ix: Index; seeds: Seed[]; reviewed?: string }) {
  const [kind, setKind] = useState<Trigger | "all">("all");
  const today = todayISO();
  const open = seeds.filter(isOpenSeed);
  const shown = open.filter((s) => kind === "all" || s.trigger === kind);
  const grown = seeds.filter((s) => s.grown);
  const dropped = seeds.filter((s) => s.dropped);
  const week = open.filter((s) => s.date && s.date >= plusDays(today, -6));
  const due = open.length > 0 && (!reviewed || reviewed <= plusDays(today, -7));
  const kinds = TRIGGERS.filter((t) => open.some((s) => s.trigger === t.id));
  if (!seeds.length) {
    return (
      <section className="card empty">
        <p className="muted">No seeds yet. A seed is a line in the journal tagged <code>#seed</code>: something from today that might be true beyond it. Plant one from a journal day's Reflect card, or type <code>/seed</code>.</p>
      </section>
    );
  }
  return (
    <>
      {due && (
        <section className="card write-review">
          <div className="card-head"><h2>Weekly review</h2><span className="muted small">{reviewed ? `last ${shortDate(reviewed)}` : "the first"}</span></div>
          <p className="small">Read {week.length ? `this week's ${week.length === 1 ? "seed" : `${week.length} seeds`}` : "the open seeds"} again. Grow the one that still pulls at you; drop what doesn't. Seeds that keep coming back are the ones to write about.</p>
          <button type="button" className="btn sm" onClick={() => seedsReviewed()}>Done reviewing</button>
        </section>
      )}
      <section className="card">
        <div className="card-head"><h2>Open seeds <span className="muted">· {open.length}</span></h2></div>
        {kinds.length > 0 && (
          <div className="chips write-kinds" role="group" aria-label="Kind of seed">
            <button type="button" className={`chip${kind === "all" ? " on" : ""}`} aria-pressed={kind === "all"} onClick={() => setKind("all")}>All</button>
            {kinds.map((t) => <button key={t.id} type="button" className={`chip${kind === t.id ? " on" : ""}`} aria-pressed={kind === t.id} title={t.what} onClick={() => setKind(t.id)}>{t.name}</button>)}
          </div>
        )}
        {shown.length ? <ul className="item-list write-seeds">{shown.map((s) => <SeedRow key={`${s.path}:${s.line}`} ix={ix} s={s} />)}</ul>
          : <p className="muted small">None open. Grown and dropped ones are below.</p>}
      </section>
      {grown.length > 0 && (
        <details className="card write-fold">
          <summary><h2>Grown <span className="muted">· {grown.length}</span></h2></summary>
          <ul className="item-list write-seeds">{grown.map((s) => <SeedRow key={`${s.path}:${s.line}`} ix={ix} s={s} />)}</ul>
        </details>
      )}
      {dropped.length > 0 && (
        <details className="card write-fold">
          <summary><h2>Dropped <span className="muted">· {dropped.length}</span></h2></summary>
          <ul className="item-list write-seeds">{dropped.map((s) => <SeedRow key={`${s.path}:${s.line}`} ix={ix} s={s} />)}</ul>
        </details>
      )}
    </>
  );
}

function SeedRow({ ix, s }: { ix: Index; s: Seed }) {
  const today = todayISO();
  const src = ix.docs.get(s.path);
  const where = src?.kind === "journal" && s.date ? shortDate(s.date) : src?.title ?? s.path;
  const age = s.date ? daysBetween(s.date, today) : undefined;
  const target = s.grown ? resolve(ix, s.grown, s.path) : undefined;
  const fromToday = s.path === journalPath(today);
  return (
    <li className="write-seed">
      <div className="grow">
        <p className="write-seed-text" dir="auto">{s.text || <span className="muted">(empty)</span>}</p>
        <span className="item-meta">
          <span className="write-seed-kind">{triggerName(s.trigger)}</span> · <a href={docHref(s.path)}>{where}</a>
          {age != null && age > 0 && !s.grown && !s.dropped ? <> · {age === 1 ? "yesterday" : `${age} days ago`}</> : null}
          {s.grown && <> · grew into {target ? <a href={docHref(target)}>{s.grown}</a> : s.grown}</>}
        </span>
      </div>
      {isOpenSeed(s) && (
        <div className="btn-row write-seed-acts">
          <button type="button" className="btn sm primary" onClick={() => { const p = growSeed(s); if (p) go(docHref(p)); }}>Grow</button>
          {!fromToday && <button type="button" className="btn ghost sm" onClick={() => { const p = seedToToday(s); if (p) go(docHref(p)); }}>Write more today</button>}
          <button type="button" className="btn ghost sm" onClick={() => dropSeed(s)}>Drop</button>
        </div>
      )}
    </li>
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

// ── progress ─────────────────────────────────────────────────
function Progress({ ix, docs, started }: { ix: Index; docs: Doc[]; started: string }) {
  useVault(); // the coach's files are .hub files
  const today = todayISO();
  const words = useMemo(() => wordsByDay(docs), [docs]);
  const weeks = wordsByWeek(words, started, today);
  const max = Math.max(1, ...weeks.map((w) => w.words));
  const total = weeks.reduce((n, w) => n + w.words, 0);
  const win = courseWindow(journalDays(docs), started, today);
  const elapsed = win.days.filter((d) => !d.future).length;
  const insights = docs.filter((d) => pieceOf(d.fm) === "insight");
  const done = docs.filter((d) => pieceOf(d.fm) === "essay" && d.fm.stage === "done")
    .sort((a, b) => String(b.fm.finished ?? "").localeCompare(String(a.fm.finished ?? "")));
  const evergreen = insights.filter((d) => stageOf(d.fm) === "evergreen");
  const files = allRecords().filter((r) => !r.deleted && r.path.startsWith(FEEDBACK_DIR + "/")).flatMap((r) => { const f = readFeedback(r.content); return f ? [f] : []; });
  const cal = calibration(files);
  const prios = files.flatMap((f) => f.rounds.flatMap((r) => (r.result?.mode === "feedback" ? r.result.out.priorities : [])));
  const accepted = prios.filter((p) => p.answer === "accept").length, declined = prios.filter((p) => p.answer === "decline").length;
  const crit = new Map(Object.values(RUBRICS).flat().map((c) => [c.id, c.name]));
  return (
    <>
      <section className="card">
        <div className="card-head"><h2>Words a week</h2><span className="muted small">{total.toLocaleString("en-GB")} in 12 weeks · {Math.round(total / 12).toLocaleString("en-GB")} a week</span></div>
        <div className="write-bars" role="list" aria-label="Words written each week">
          {weeks.map((w, i) => (
            <div key={w.from} role="listitem" className={`write-bar-col${i === weeks.length - 1 ? " now" : ""}`} title={`${shortDate(w.from)} – ${shortDate(w.to)}: ${w.words} words`} aria-label={`${shortDate(w.from)} – ${shortDate(w.to)}: ${w.words} words`}>
              <span className="write-bar-fill" style={{ height: `${(w.words / max) * 100}%` }} />
            </div>
          ))}
        </div>
        <p className="muted small">Each bar is a week of the course, this week last: the journal and every writing piece.</p>
      </section>
      <section className="card">
        <div className="card-head"><h2>The 84 days</h2><span className="muted small">{win.wrote} of {elapsed} days written</span></div>
        <div className="write-window" role="list" aria-label="The course's days">
          {win.days.map((d) => <span key={d.day} role="listitem" className={`write-win-day${d.wrote ? " on" : ""}${d.future ? " future" : ""}${d.day === today ? " today" : ""}`} title={`${shortDate(d.day)}${d.future ? "" : d.wrote ? ": written" : ": not written"}`} />)}
        </div>
        <p className="small">Longest run: <b>{win.longest} {win.longest === 1 ? "day" : "days"}</b> · missed two in a row: <b>{win.twice === 0 ? "never" : win.twice === 1 ? "once" : `${win.twice} times`}</b></p>
        <p className="muted small">A habit takes about 66 days. Missing a day doesn't matter; never miss two.</p>
      </section>
      <section className="card">
        <div className="card-head"><h2>Portfolio</h2><span className="muted small">{done.length} finished · {evergreen.length} evergreen</span></div>
        <p className="small muted">Insight notes: {STAGES.map((st) => `${insights.filter((d) => stageOf(d.fm) === st.id).length} ${st.name.toLowerCase()}`).join(" · ")}</p>
        {done.length + evergreen.length > 0
          ? <ul className="item-list">{[...done, ...evergreen].map((d) => <DocRow key={d.path} d={d} ix={ix} showTopics={false} />)}</ul>
          : <p className="muted small">Finished essays and evergreen insight notes gather here.</p>}
      </section>
      <section className="card">
        <div className="card-head"><h2>You and the coach</h2>{cal.rounds > 0 && <span className="muted small">{cal.rounds} {cal.rounds === 1 ? "round" : "rounds"}</span>}</div>
        {cal.rounds === 0 ? <p className="muted small">Score a piece yourself and ask the coach for feedback: this shows how your scores compare with its, and whether the gap closes.</p> : (
          <>
            <p className="small">{Math.abs(cal.gap) < 0.25 ? "Your scores match the coach's, on average." : `You score yourself ${Math.abs(cal.gap).toFixed(1)} ${cal.gap > 0 ? "higher" : "lower"} than the coach, on average.`}</p>
            <ul className="coach-whys small">
              {Object.entries(cal.byCriterion).map(([id, g]) => <li key={id}>{crit.get(id) ?? id}: {Math.abs(g) < 0.25 ? "about the same" : `${g > 0 ? "+" : "−"}${Math.abs(g).toFixed(1)}`}</li>)}
            </ul>
            {prios.length > 0 && <p className="muted small">Priorities: {accepted} accepted, {declined} declined, {prios.length - accepted - declined} not answered.</p>}
          </>
        )}
      </section>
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
  const range = weekRange(prefs.started, today);
  const p = weekProgress(docs, prefs.started, today, seedsBetween(seedsOf(ix), range.from, range.to));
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
