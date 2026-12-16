/* Learning to write (PLAN.md §41): the course's settings (`writing` in .hub/settings.json), lessons written into the
   vault when first opened, and new writing pieces. The course itself is shared/writing.ts. */
import { setFrontmatter, todayISO } from "../../shared/vault.ts";
import { COURSE_DIR, ESSAYS_DIR, INSIGHTS_DIR, lessonById, lessonPath, writingPrefsOf, type EssayForm, type WritingPrefs } from "../../shared/writing.ts";
import { createNote } from "./actions";
import { docHref, go } from "../lib/route";
import { showToast } from "../lib/toast";
import { readSettings, useSettings, writeSetting } from "./settings";
import { getIndex, readFile, removeFile, writeFile } from "./store";

export const useWritingPrefs = () => writingPrefsOf(useSettings());
export const writingPrefs = () => writingPrefsOf(readSettings());

/** Change the writing settings, keeping the rest; `toast` offers Undo. */
export function setWritingPrefs(p: Partial<WritingPrefs>, toast?: string) {
  const before = readSettings().writing;
  const next = { ...writingPrefsOf(readSettings()), ...p };
  const clean = Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined));
  writeSetting("writing", Object.keys(clean).length ? clean : undefined);
  if (toast) showToast(toast, { label: "Undo", run: () => writeSetting("writing", before) });
}

export function startCourse(day = todayISO()) {
  setWritingPrefs({ started: day }, "The writing course starts today");
}

// ── lessons ─────────────────────────────────────────────────
// the lessons' text, bundled with the app and fetched only when a lesson is opened
const LESSON_TEXT = import.meta.glob("../writing/lessons/*.md", { query: "?raw", import: "default" }) as Record<string, () => Promise<string>>;

/** A lesson's text as the app ships it (frontmatter-free Markdown), or undefined if it's missing. */
export async function lessonText(id: string): Promise<string | undefined> {
  const l = lessonById(id);
  if (!l) return undefined;
  const key = Object.keys(LESSON_TEXT).find((k) => k.endsWith(`/${String(l.n).padStart(2, "0")}-${id}.md`));
  return key ? LESSON_TEXT[key]() : undefined;
}

/** The lesson's file in the vault, found by `lesson:` (so a renamed or moved file still counts). */
export function lessonFile(id: string): string | undefined {
  for (const d of getIndex().docs.values()) if (d.fm.writing === "lesson" && d.fm.lesson === id) return d.path;
  return undefined;
}

/** Open a lesson: its file, written into the vault from the app's copy the first time. Returns its path. */
export async function ensureLesson(id: string): Promise<string | undefined> {
  const had = lessonFile(id);
  if (had) return had;
  const l = lessonById(id);
  const text = await lessonText(id);
  if (!l || text == null) return undefined;
  const path = lessonPath(l);
  if (readFile(path) != null) return path;
  writeFile(path, setFrontmatter("", { writing: "lesson", lesson: id, week: l.week, inbox: false, created: todayISO() }) + text.trim() + "\n");
  return path;
}

/** Open a lesson (writing it into the vault the first time). */
export async function openLesson(id: string) {
  const path = await ensureLesson(id);
  if (path) go(docHref(path));
}

/** Mark a lesson done (or not), with Undo. */
export function setLessonDone(path: string, done: boolean) {
  const before = readFile(path);
  if (before == null) return;
  writeFile(path, setFrontmatter(before, { done: done ? todayISO() : undefined }));
  showToast(done ? "Lesson done" : "Lesson not done", { label: "Undo", run: () => writeFile(path, before) });
}

/** Take a lesson back out of the vault (it's written again from the app's copy when opened), with Undo. */
export function resetLesson(path: string) {
  const undo = removeFile(path);
  showToast("Lesson removed; it comes back fresh when opened", { label: "Undo", run: undo });
}

export const isCoursePath = (path: string) => path.startsWith(COURSE_DIR + "/");

// ── pieces ──────────────────────────────────────────────────
/** A new insight note (`Writing/Insights/`): one idea, its title a claim; `seed` the seed it grows from (a journal
    day's [[link]] goes in `seeds:`), `title` a first title. */
export function createInsight(o: { title?: string; seedFrom?: string; topics?: string[] }): string {
  return createNote({
    title: o.title?.trim() || "New insight",
    folder: INSIGHTS_DIR,
    topics: o.topics,
    fm: { writing: "insight", stage: "seedling", seeds: o.seedFrom ? [`[[${o.seedFrom}]]`] : undefined, inbox: false },
    body: "\n\n## What I understand now\n\n## Still unclear\n",
  });
}

/** A new essay (`Writing/Essays/`): a mini essay (one claim, ~300 words) or an article (Peterson's process). */
export function createEssay(form: EssayForm, o: { title?: string; from?: string } = {}): string {
  const mini = form === "mini";
  return createNote({
    title: o.title?.trim() || (mini ? "New mini essay" : "New article"),
    folder: ESSAYS_DIR,
    fm: {
      writing: "essay", form, stage: "question", target: mini ? 300 : 1500,
      goal: mini ? "One claim, argued in about 300 words, with one objection answered" : undefined,
      from: o.from ? [`[[${o.from}]]`] : undefined, inbox: false,
    },
    body: mini ? "" : "\n\n## Outline\n\n1. \n\n## Draft\n\n",
  });
}
