/* Where I am in the writing course (PLAN.md §41, §57): the course waits for me. A week lasts until I go on to the next
   one (offered when its lessons are read and its writing done), and a lesson passed over stays on This week's list. What
   counts as done is read from the pieces themselves: an empty note, seed or drill doesn't. DOM- and Node-free; tests in
   tests/course.test.ts. */
import { drillMeasure } from "./drills.ts";
import { draftWords, outlineItems, outlineRange } from "./essay.ts";
import type { Seed } from "./seeds.ts";
import {
  COURSE_WEEKS, LESSONS, WRITTEN_MIN, countWords, courseWeek, essayFormOf, journalDays, pieceOf, plusDays, targetOf, weekInfo, weekRange,
  type DrillKind, type Lesson, type Product, type Week, type WritingDoc, type WritingPrefs,
} from "./writing.ts";

/** My own words in a piece: not the seed quoted at its top, nor its headings. */
export const ownWords = (body: string) => countWords(body.split("\n").filter((l) => !/^\s*(>|#{1,6}\s)/.test(l)).join("\n"));

const lessonsDone = (docs: Iterable<WritingDoc>) => {
  const done = new Set<string>();
  for (const d of docs) if (pieceOf(d.fm) === "lesson" && d.fm.done && typeof d.fm.lesson === "string") done.add(d.fm.lesson);
  return done;
};

export interface Position { week: number; from: string }
/** The week I'm on and the day it began. Kept in the settings (`week`, `weekFrom`) once I've gone on to a week by hand;
    a course from before that follows the calendar, but never past a week with a lesson not read. 0 before it starts. */
export function coursePosition(p: Pick<WritingPrefs, "started" | "week" | "weekFrom">, docs: Iterable<WritingDoc>, today: string): Position {
  const started = p.started ?? today;
  if (p.week && p.weekFrom) return { week: Math.min(p.week, COURSE_WEEKS + 1), from: p.weekFrom };
  const cal = courseWeek(started, today);
  if (cal === 0) return { week: 0, from: started };
  const done = lessonsDone(docs);
  const week = Math.min(cal, LESSONS.find((l) => !done.has(l.id))?.week ?? cal);
  return { week, from: plusDays(started, (week - 1) * 7) };
}

export interface Goal { product: Product; made: number }
export interface WeekProgress {
  week: number;
  info: Week;
  from: string;
  /** the day this week was meant to end (it may run on) */
  to: string;
  lessons: { lesson: Lesson; done: boolean }[];
  /** lessons of earlier weeks not read yet */
  missed: Lesson[];
  goals: Goal[];
  /** the week's drills, and whether one was finished this week */
  drills: { id: DrillKind; done: boolean }[];
  /** lessons read and writing done: time to go on */
  ready: boolean;
}

/** What the week asks and how far along it is. */
export function weekProgress(docs: WritingDoc[], pos: Position, today: string, seeds: Seed[] = [], started = pos.from): WeekProgress {
  const week = Math.max(1, pos.week);
  const info = weekInfo(week);
  // after the course the weeks roll on by themselves; in it, a week runs from its first day until I go on
  const { from, to } = week > COURSE_WEEKS ? weekRange(pos.from, today) : { from: pos.from, to: plusDays(pos.from, 6) };
  const inWeek = (d?: unknown) => typeof d === "string" && d.slice(0, 10) >= from && d.slice(0, 10) <= today;
  const done = lessonsDone(docs);
  const articles = docs.filter((d) => pieceOf(d.fm) === "essay" && essayFormOf(d.fm) === "article" && (d.created ?? today) >= started);
  const count = (kind: Product["kind"]): number => {
    switch (kind) {
      case "journal": return [...journalDays(docs)].filter(inWeek).length;
      case "seed": return seeds.filter((s) => inWeek(s.date) && !!s.text).length;
      case "insight": return docs.filter((d) => pieceOf(d.fm) === "insight" && inWeek(d.created) && ownWords(d.body) >= WRITTEN_MIN).length;
      case "mini": return docs.filter((d) => pieceOf(d.fm) === "essay" && essayFormOf(d.fm) === "mini" && d.fm.stage === "done"
        && inWeek(d.fm.finished ?? d.created) && ownWords(d.body) >= WRITTEN_MIN).length;
      // the article's four steps, whichever week they were done in
      case "outline": return articles.filter((d) => d.fm.rebuilt || outlineItems(d.body).length >= outlineRange(targetOf(d.fm))[0]).length;
      case "draft": return articles.filter((d) => d.fm.rebuilt || draftWords(d.body) >= targetOf(d.fm)).length;
      case "rebuild": return articles.filter((d) => d.fm.rebuilt).length;
      case "article": return articles.filter((d) => d.fm.stage === "done" && ownWords(d.body) >= WRITTEN_MIN).length;
    }
  };
  const lessons = LESSONS.filter((l) => l.week === week).map((lesson) => ({ lesson, done: done.has(lesson.id) }));
  const missed = LESSONS.filter((l) => l.week < week && !done.has(l.id));
  const goals = info.products.map((product) => ({ product, made: count(product.kind) }));
  const drills = info.drills.map((id) => ({ id, done: docs.some((d) => pieceOf(d.fm) === "drill" && d.fm.drill === id && inWeek(d.created) && drillMeasure(id, d.body).ok) }));
  return { week, info, from, to, lessons, missed, goals, drills, ready: lessons.every((l) => l.done) && goals.every((g) => g.made >= g.product.count) };
}
