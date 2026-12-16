/* Learning to write (PLAN.md §41): the course's weeks and lessons, the vault's writing files, and the numbers the
   Writing page shows (words a day, what's done this week, "never miss twice"). DOM- and Node-free; tests in
   tests/writing.test.ts. The lessons' text is bundled with the app (src/writing/lessons/) and written into the vault
   the first time a lesson is opened. */

export const WRITING_DIR = "Writing";
export const COURSE_DIR = `${WRITING_DIR}/Course`;
export const INSIGHTS_DIR = `${WRITING_DIR}/Insights`;
export const ESSAYS_DIR = `${WRITING_DIR}/Essays`;
export const DRILLS_DIR = `${WRITING_DIR}/Drills`;

/** What a writing file is, from its `writing:` property. */
export type PieceKind = "lesson" | "insight" | "essay" | "drill";
export const PIECE_KINDS: PieceKind[] = ["lesson", "insight", "essay", "drill"];
export function pieceOf(fm: Record<string, unknown>): PieceKind | undefined {
  const v = fm.writing;
  return typeof v === "string" && (PIECE_KINDS as string[]).includes(v) ? v as PieceKind : undefined;
}

export type EssayForm = "mini" | "article";
export const essayFormOf = (fm: Record<string, unknown>): EssayForm => (fm.form === "article" ? "article" : "mini");

export type DrillKind = "summary" | "franklin" | "combine" | "versions" | "cut" | "outsider";
export const DRILLS: { id: DrillKind; name: string; what: string }[] = [
  { id: "cut", name: "Cut it", what: "Take a paragraph you wrote and make it a third shorter without losing anything that matters." },
  { id: "summary", name: "Summary in 100 words", what: "Read something, close it, and say what it says in 100 words of your own." },
  { id: "franklin", name: "Franklin's imitation", what: "Note a passage's points, put it away, rewrite it from the notes, then compare with the original." },
  { id: "combine", name: "Sentence combining", what: "Join a set of short sentences into one good sentence, several ways." },
  { id: "versions", name: "Three versions", what: "Rewrite one of your sentences three genuinely different ways and keep the best." },
  { id: "outsider", name: "Explain it to an outsider", what: "Explain one of your insights to someone who knows nothing about it." },
];
export const drillName = (id: string) => DRILLS.find((d) => d.id === id)?.name ?? id;

export interface Lesson { id: string; n: number; week: number; title: string; summary: string }

/** Two lessons a week. Never change an `id` once used: a lesson's file in the vault is found by it. */
export const LESSONS: Lesson[] = [
  { id: "why-write", n: 1, week: 1, title: "Writing is thinking", summary: "Why write at all, and the difference between telling what you know and changing it." },
  { id: "freewrite", n: 2, week: 1, title: "Ten minutes without stopping", summary: "Freewriting, and What? So what? Now what? to finish a day's entry." },
  { id: "plain-words", n: 3, week: 2, title: "Plain words", summary: "Concrete words, short sentences, and cutting what does no work." },
  { id: "characters-actions", n: 4, week: 2, title: "Characters and actions", summary: "Make the people and things your subjects and their actions your verbs." },
  { id: "moments", n: 5, week: 3, title: "Moments worth digging into", summary: "Klein's five triggers: connection, coincidence, curiosity, contradiction, desperation." },
  { id: "distance", n: 6, week: 3, title: "Dig from a distance", summary: "Ask what, and ask why in the third person; analyse hard moments, replay good ones." },
  { id: "seeds", n: 7, week: 4, title: "From a moment to a seed", summary: "Climb from what happened to what might be true, in one sentence." },
  { id: "summary", n: 8, week: 4, title: "Say it in 100 words", summary: "Summarising, the most effective single exercise in the research." },
  { id: "one-idea", n: 9, week: 5, title: "One idea, a claim for a title", summary: "What an insight note is: atomic, a claim, written to last." },
  { id: "closed-book", n: 10, week: 5, title: "Close the book", summary: "Write from memory first, then check against your sources." },
  { id: "reading-around", n: 11, week: 6, title: "Reading around a question", summary: "Gather sources around your own question and read them against each other." },
  { id: "own-words", n: 12, week: 6, title: "In your own words", summary: "The Feynman test, and what you understand now versus what's still unclear." },
  { id: "linking", n: 13, week: 7, title: "Link and connect", summary: "Every note to two others; contradictions are the richest links." },
  { id: "imitation", n: 14, week: 7, title: "Learning from models", summary: "Benjamin Franklin's way of learning to write from writers he admired." },
  { id: "question", n: 15, week: 8, title: "Start from a question", summary: "An essay is an attempt: begin with a question you can't yet answer." },
  { id: "mini-essay", n: 16, week: 8, title: "The mini essay", summary: "One claim in about 300 words: claim, reason, example, objection, so what." },
  { id: "reverse-outline", n: 17, week: 9, title: "The reverse outline", summary: "One line per paragraph, to find your real claim and the order it needs." },
  { id: "outsider", n: 18, week: 9, title: "The curse of knowledge", summary: "You can't see what your reader doesn't know; how to write for them anyway." },
  { id: "combining", n: 19, week: 10, title: "Combining sentences", summary: "Short choppy sentences into clear, connected ones." },
  { id: "versions", n: 20, week: 10, title: "Three versions of every sentence", summary: "Peterson's sentence-level editing, and why it trains your ear." },
  { id: "outline", n: 21, week: 11, title: "Read, then outline in 15 sentences", summary: "Peterson's process for an article begins: a question, a reading list, an outline." },
  { id: "bad-draft", n: 22, week: 11, title: "The bad first draft", summary: "Write it fast and long, and keep writing separate from editing." },
  { id: "rebuild", n: 23, week: 12, title: "Rest, then rebuild from memory", summary: "Let it rest, outline it again without looking, and rebuild from the good parts." },
  { id: "finish", n: 24, week: 12, title: "Finishing, and what comes next", summary: "Read it aloud, cut, stop when nothing improves it; the rhythm after the course." },
];
export const lessonById = (id: string) => LESSONS.find((l) => l.id === id);
/** `Writing/Course/01 Writing is thinking.md` */
export const lessonPath = (l: Lesson) => `${COURSE_DIR}/${String(l.n).padStart(2, "0")} ${l.title}.md`;

export type ProductKind = "journal" | "seed" | "insight" | "mini" | "article";
export interface Week {
  n: number;
  title: string;
  /** what each day asks */
  daily: string;
  /** what the week makes, and how many */
  product: { kind: ProductKind; count: number; text: string };
  drills: DrillKind[];
}

export const WEEKS: Week[] = [
  { n: 1, title: "Writing every day", daily: "10 minutes of writing without stopping, then What? So what? Now what?", product: { kind: "journal", count: 6, text: "Write in the journal on 6 days" }, drills: [] },
  { n: 2, title: "Plain words", daily: "10 minutes of freewriting; end with What? So what? Now what?", product: { kind: "journal", count: 6, text: "Write in the journal on 6 days" }, drills: ["cut"] },
  { n: 3, title: "Digging", daily: "Pick the moment with the most charge: dig into a hard one, savour a good one", product: { kind: "journal", count: 6, text: "Dig into a moment on 6 days" }, drills: ["summary"] },
  { n: 4, title: "Seeds", daily: "Dig into one moment and end with a seed: what might be true beyond today", product: { kind: "seed", count: 4, text: "Plant 4 seeds, and re-read the week's seeds" }, drills: ["summary"] },
  { n: 5, title: "Insight notes", daily: "Journal, then 20 minutes on an insight note, closed book first", product: { kind: "insight", count: 3, text: "Write 3 insight notes" }, drills: ["summary"] },
  { n: 6, title: "Gathering", daily: "Journal; read around a question; write from memory, then check", product: { kind: "insight", count: 3, text: "Write 3 insight notes" }, drills: ["franklin"] },
  { n: 7, title: "Linking", daily: "Journal; link each new insight to two others", product: { kind: "insight", count: 3, text: "Write 3 insight notes" }, drills: ["franklin"] },
  { n: 8, title: "Mini essays", daily: "Journal; draft or revise a mini essay from one insight", product: { kind: "mini", count: 2, text: "Finish 2 mini essays" }, drills: ["versions"] },
  { n: 9, title: "Revising", daily: "Journal; reverse-outline yesterday's draft and revise it", product: { kind: "mini", count: 3, text: "Finish 3 mini essays" }, drills: ["outsider"] },
  { n: 10, title: "Sentences", daily: "Journal; revise one paragraph sentence by sentence", product: { kind: "mini", count: 3, text: "Finish 3 mini essays" }, drills: ["combine", "versions"] },
  { n: 11, title: "The article", daily: "Journal; read, outline, then the bad draft", product: { kind: "article", count: 1, text: "Outline and draft your first article" }, drills: ["outsider"] },
  { n: 12, title: "Rebuild", daily: "Journal; rest the draft, rebuild it from memory, finish it", product: { kind: "article", count: 1, text: "Finish your first article" }, drills: ["versions"] },
];
/** After the course: the rhythm to keep. */
export const AFTER: Week = {
  n: 13, title: "The rhythm", daily: "Journal every day; an insight and a mini essay each week; an article a month",
  product: { kind: "insight", count: 1, text: "An insight note and a mini essay this week" }, drills: ["versions"],
};
export const COURSE_WEEKS = WEEKS.length;
export const COURSE_DAYS = COURSE_WEEKS * 7;

// ── dates ───────────────────────────────────────────────────
const parse = (d: string) => { const [y, m, dd] = d.split("-").map(Number); return Date.UTC(y, (m || 1) - 1, dd || 1); };
const isoUTC = (t: number) => new Date(t).toISOString().slice(0, 10);
export const plusDays = (d: string, n: number) => isoUTC(parse(d) + n * 86400000);
/** Days from `a` to `b` (b − a). */
export const daysBetween = (a: string, b: string) => Math.round((parse(b) - parse(a)) / 86400000);

/** The course's day for `today` (0 = the day it started); negative before it starts. */
export const courseDay = (started: string, today: string) => daysBetween(started, today);
/** The week (1–12, then 13 for after the course), or 0 before it starts. */
export function courseWeek(started: string, today: string): number {
  const d = courseDay(started, today);
  return d < 0 ? 0 : Math.min(COURSE_WEEKS + 1, Math.floor(d / 7) + 1);
}
export const weekInfo = (n: number): Week => (n >= 1 && n <= COURSE_WEEKS ? WEEKS[n - 1] : AFTER);
/** The first and last day of the course week holding `today` (weeks run from the start day, not Monday). */
export function weekRange(started: string, today: string): { from: string; to: string } {
  const d = Math.max(0, courseDay(started, today));
  const from = plusDays(started, Math.floor(d / 7) * 7);
  return { from, to: plusDays(from, 6) };
}

// ── words ───────────────────────────────────────────────────
/** Words in Markdown text: links count by their text, not their address; `## Cards` and code blocks don't count. */
export function countWords(md: string): number {
  const text = md
    .replace(/^## Cards[\s\S]*?(?=^#{1,2} |(?![\s\S]))/m, "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/%%[\s\S]*?%%/g, " ")
    .replace(/!\[\[[^\]]*\]\]/g, " ")
    .replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, "$2")
    .replace(/\]\([^)]*\)/g, "]")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/#[\w/-]+/g, " ");
  return text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)?.length ?? 0;
}

/** The least that counts as having written in the journal that day. */
export const WRITTEN_MIN = 50;

export interface WritingDoc { path: string; kind: string; fm: Record<string, unknown>; body: string; created?: string; date?: string }

/** Words per day: each journal day's words on its own date, and each insight, essay or drill on the day it was made. */
export function wordsByDay(docs: Iterable<WritingDoc>): Map<string, number> {
  const out = new Map<string, number>();
  const add = (day: string | undefined, n: number) => { if (day && n) out.set(day, (out.get(day) ?? 0) + n); };
  for (const d of docs) {
    if (d.kind === "journal") add(d.date, countWords(d.body));
    else if (d.kind === "note") { const k = pieceOf(d.fm); if (k && k !== "lesson") add(d.created, countWords(d.body)); }
  }
  return out;
}

/** Journal days with at least `WRITTEN_MIN` words. */
export function journalDays(docs: Iterable<WritingDoc>): Set<string> {
  const out = new Set<string>();
  for (const d of docs) if (d.kind === "journal" && d.date && countWords(d.body) >= WRITTEN_MIN) out.add(d.date);
  return out;
}

/** "Never miss twice" (one missed day doesn't matter; two in a row breaks the habit, Lally 2010):
    `wrote` today; else `ok` (yesterday was written, or it's the first day), `once` (yesterday was missed, so today
    matters), or `twice` (the two days before today were both missed). `run`: the days written since two missed days
    in a row last broke the chain (today not written yet isn't a miss). `since`: days before it don't count as missed. */
export function missTwice(days: Set<string>, today: string, since?: string): { state: "wrote" | "ok" | "once" | "twice"; run: number } {
  const y = plusDays(today, -1), yy = plusDays(today, -2);
  const before = (d: string) => !!since && d < since;
  const state = days.has(today) ? "wrote" : days.has(y) || before(y) ? "ok" : days.has(yy) || before(yy) ? "once" : "twice";
  let run = 0, missed = 0;
  for (let d = days.has(today) ? today : y, i = 0; i < 3650 && !before(d); d = plusDays(d, -1), i++) {
    if (days.has(d)) { run++; missed = 0; }
    else if (++missed >= 2) break;
  }
  return { state, run };
}

// ── this week ───────────────────────────────────────────────
export interface WeekProgress {
  week: number;
  info: Week;
  from: string;
  to: string;
  lessons: { lesson: Lesson; done: boolean; path?: string }[];
  /** how many of the week's product are done */
  made: number;
  /** journal days written this week */
  journal: number;
  drillsDone: number;
}

/** What the week asks and how far along it is. `seeds`: seeds planted this week (counted by shared/seeds.ts). */
export function weekProgress(docs: WritingDoc[], started: string, today: string, seeds = 0): WeekProgress {
  const week = Math.max(1, courseWeek(started, today));
  const info = weekInfo(week);
  const { from, to } = weekRange(started, today);
  const inWeek = (d?: string) => !!d && d >= from && d <= to;
  const byLesson = new Map<string, WritingDoc>();
  for (const d of docs) if (pieceOf(d.fm) === "lesson" && typeof d.fm.lesson === "string") byLesson.set(d.fm.lesson, d);
  const lessons = LESSONS.filter((l) => l.week === Math.min(week, COURSE_WEEKS)).map((lesson) => {
    const d = byLesson.get(lesson.id);
    return { lesson, done: !!d?.fm.done, path: d?.path };
  });
  const journal = [...journalDays(docs)].filter(inWeek).length;
  const pieces = docs.filter((d) => inWeek(d.created));
  const essays = (form: EssayForm) => docs.filter((d) => pieceOf(d.fm) === "essay" && essayFormOf(d.fm) === form
    && (form === "article" ? inWeek(d.created) || inWeek(String(d.fm.finished ?? "")) : d.fm.stage === "done" && inWeek(String(d.fm.finished ?? d.created ?? "")))).length;
  const made = info.product.kind === "journal" ? journal
    : info.product.kind === "seed" ? seeds
    : info.product.kind === "insight" ? pieces.filter((d) => pieceOf(d.fm) === "insight").length
    : essays(info.product.kind);
  const drillsDone = pieces.filter((d) => pieceOf(d.fm) === "drill").length;
  return { week, info, from, to, lessons, made, journal, drillsDone };
}

/** `writing` in `.hub/settings.json`. */
export interface WritingPrefs {
  /** the day the course started, YYYY-MM-DD */
  started?: string;
  /** Dig in the third person (Kross) */
  thirdPerson?: boolean;
  /** the name to dig with in the third person */
  name?: string;
  /** the Reflect card on journal days (on unless false) */
  reflect?: boolean;
  /** the last weekly review of seeds, YYYY-MM-DD */
  reviewed?: string;
}
export function writingPrefsOf(s: Record<string, unknown>): WritingPrefs {
  const w = s.writing && typeof s.writing === "object" ? s.writing as Record<string, unknown> : {};
  const day = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
  return {
    started: day(w.started),
    thirdPerson: w.thirdPerson === true ? true : undefined,
    name: typeof w.name === "string" && w.name.trim() ? w.name.trim() : undefined,
    reflect: w.reflect === false ? false : undefined,
    reviewed: day(w.reviewed),
  };
}

// ── insight notes (milestone 161) ───────────────────────────
export type InsightStage = "seedling" | "budding" | "evergreen";
export const STAGES: { id: InsightStage; name: string; what: string }[] = [
  { id: "seedling", name: "Seedling", what: "a first version, from memory" },
  { id: "budding", name: "Budding", what: "checked against the sources, linked" },
  { id: "evergreen", name: "Evergreen", what: "clear enough to build on" },
];
export const stageOf = (fm: Record<string, unknown>): InsightStage => (STAGES.some((s) => s.id === fm.stage) ? fm.stage as InsightStage : "seedling");

/** The text of a `## Heading` section (to the next heading of level 1–2), trimmed; "" when it's missing or empty. */
export function sectionText(body: string, heading: string): string {
  const lines = body.split("\n");
  const want = heading.trim().toLowerCase();
  const at = lines.findIndex((l) => /^#{1,3}\s/.test(l) && l.replace(/^#+\s*/, "").trim().toLowerCase() === want);
  if (at < 0) return "";
  const out: string[] = [];
  for (const l of lines.slice(at + 1)) { if (/^#{1,2}\s/.test(l)) break; out.push(l); }
  return out.join("\n").trim();
}

export interface Check { id: string; label: string; ok: boolean; auto: boolean }
/** An insight note's checklist: some read from the note itself, the rest ticked by me (`checks:`). */
export const MANUAL_CHECKS = [
  { id: "one", label: "One idea, not a topic" },
  { id: "memory", label: "Written from memory first, in my own words" },
  { id: "example", label: "An example or evidence" },
] as const;
export function insightChecks(title: string, fm: Record<string, unknown>, body: string, links: number): Check[] {
  const ticked = new Set(Array.isArray(fm.checks) ? fm.checks.map(String) : []);
  const words = title.trim().split(/\s+/).filter(Boolean).length;
  const main = body.replace(/^#{1,3}\s+(What I understand now|Still unclear)[\s\S]*$/im, "");
  return [
    { id: "claim", label: "The title is a claim (a sentence I could argue for)", ok: words >= 4 && !/^new insight$/i.test(title.trim()), auto: true },
    ...MANUAL_CHECKS.map((c) => ({ ...c, ok: ticked.has(c.id), auto: false })),
    { id: "body", label: "At least 100 words of my own", ok: countWords(main) >= 100, auto: true },
    { id: "links", label: "Linked to 2 or more notes", ok: links >= 2, auto: true },
    { id: "understand", label: "Says what I understand now", ok: !!sectionText(body, "What I understand now"), auto: true },
    { id: "unclear", label: "Says what's still unclear", ok: !!sectionText(body, "Still unclear"), auto: true },
  ];
}

// ── progress (milestone 166) ────────────────────────────────
export interface WeekWords { from: string; to: string; words: number }
/** Words written in each of the last `n` course weeks (weeks run from the start day), oldest first. */
export function wordsByWeek(words: Map<string, number>, started: string, today: string, n = 12): WeekWords[] {
  const { from } = weekRange(started, today);
  return Array.from({ length: n }, (_, i) => {
    const f = plusDays(from, (i - n + 1) * 7), t = plusDays(f, 6);
    let sum = 0;
    for (let d = f; d <= t; d = plusDays(d, 1)) sum += words.get(d) ?? 0;
    return { from: f, to: t, words: sum };
  });
}

export interface Window { days: { day: string; wrote: boolean; future: boolean }[]; wrote: number; longest: number; twice: number }
/** The course's 84 days from the start: which were written, the longest run, and how often two in a row were missed. */
export function courseWindow(written: Set<string>, started: string, today: string): Window {
  const days = Array.from({ length: COURSE_DAYS }, (_, i) => { const day = plusDays(started, i); return { day, wrote: written.has(day), future: day > today }; });
  let run = 0, longest = 0, miss = 0, twice = 0;
  for (const d of days) {
    if (d.future) break;
    if (d.wrote) { run++; longest = Math.max(longest, run); miss = 0; }
    else { run = 0; miss++; if (miss === 2) twice++; }
  }
  return { days, wrote: days.filter((d) => d.wrote).length, longest, twice };
}
