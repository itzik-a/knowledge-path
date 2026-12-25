/* Learning to write (PLAN.md §41): the course's settings (`writing` in .hub/settings.json), lessons written into the
   vault when first opened, and new writing pieces. The course itself is shared/writing.ts. */
import { useMemo } from "react";
import { isPrivate, isSealed } from "../../shared/private.ts";
import { ESSAY_STAGES, essayId, rebuildBody, reorderDraft, replaceParagraph, snapDir, snapPath, snapStamp, snapText, stagePatch, type EssayStage } from "../../shared/essay.ts";
import { KERNEL_SETS, drillBody, hasOriginal, kernelBlock, kernelSet, passagePath, withSection } from "../../shared/drills.ts";
import { droppedLine, findSeedLine, grownLine, seedTitle, type Seed } from "../../shared/seeds.ts";
import { journalPath, setBody, setFrontmatter, splitFrontmatter, todayISO } from "../../shared/vault.ts";
import { coursePosition, type Position } from "../../shared/course.ts";
import { cardKey } from "../../shared/cards.ts";
import { COURSE_WEEKS, DRILLS_DIR, ESSAYS_DIR, INSIGHTS_DIR, drillName, lessonById, lessonPath, pieceOf, writingPrefsOf, type DrillKind, type EssayForm, type WritingPrefs } from "../../shared/writing.ts";
import LESSON_HASHES from "../writing/lessons/hashes.json";
import { createNote } from "./actions";
import { docHref, go } from "../lib/route";
import { showToast } from "../lib/toast";
import { readSettings, useSettings, writeSetting } from "./settings";
import { setPrivate } from "./privacy";
import { allRecords, getIndex, isLocked, readFile, useIndex, removeFile, writeFile } from "./store";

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
  setWritingPrefs({ started: day, week: 1, weekFrom: day }, "The writing course starts today");
}

/** The week I'm on (0 before the course starts, or without one). */
export function useCoursePosition(): Position {
  const ix = useIndex();
  const p = useWritingPrefs();
  return useMemo(() => (p.started ? coursePosition(p, [...ix.docs.values()].filter((d) => pieceOf(d.fm) === "lesson"), todayISO()) : { week: 0, from: todayISO() }),
    [ix, p.started, p.week, p.weekFrom]);
}
/** Go on (or back) to a week: it starts today and lasts until the next one is chosen. */
export function goToWeek(week: number) {
  const w = Math.min(COURSE_WEEKS + 1, Math.max(1, week));
  setWritingPrefs({ week: w, weekFrom: todayISO() }, w > COURSE_WEEKS ? "The course is done. Now the rhythm" : `Now week ${w}`);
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
  if (had) { await refreshLesson(id, had); return had; }
  const l = lessonById(id);
  const text = await lessonText(id);
  if (!l || text == null) return undefined;
  const path = lessonPath(l);
  if (readFile(path) != null) return path;
  writeFile(path, setFrontmatter("", { writing: "lesson", lesson: id, week: l.week, inbox: false, created: todayISO() }) + text.trim() + "\n");
  return path;
}

/** A lesson copied into the vault before its text was corrected gets the new text, if I never changed it: its body is
    still one the app shipped (`hashes.json`: every version of each lesson, the last the current one). */
async function refreshLesson(id: string, path: string) {
  const c = readFile(path);
  if (c == null || isPrivate(c) || isSealed(c)) return;
  const known = (LESSON_HASHES as Record<string, string[]>)[id] ?? [];
  const at = known.indexOf(cardKey(splitFrontmatter(c).body));
  if (at < 0 || at === known.length - 1) return;
  const text = await lessonText(id);
  const now = readFile(path);
  if (text != null && now === c) writeFile(path, setBody(c, text.trim() + "\n"));
}
let refreshed = false;
/** All of them, once each time the app runs (from the Writing page), so their flashcards are right too. */
export async function refreshLessons() {
  if (refreshed) return;
  refreshed = true;
  for (const d of [...getIndex().docs.values()]) if (pieceOf(d.fm) === "lesson" && typeof d.fm.lesson === "string") await refreshLesson(d.fm.lesson, d.path);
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

// ── pieces ──────────────────────────────────────────────────
/** A new insight note (`Writing/Insights/`): one idea, its title a claim; `seed` the seed it grows from (a journal
    day's [[link]] goes in `seeds:`), `title` a first title, `private` when that page is locked. */
export function createInsight(o: { title?: string; seedFrom?: string; seedText?: string; topics?: string[]; private?: boolean }): string {
  return createNote({
    title: o.title?.trim() || "New insight",
    folder: INSIGHTS_DIR,
    topics: o.topics,
    private: o.private,
    fm: { writing: "insight", stage: "seedling", seeds: o.seedFrom ? [`[[${o.seedFrom}]]`] : undefined, inbox: false },
    body: `${o.seedText ? `> ${o.seedText}\n\n` : ""}\n\n## What I understand now\n\n## Still unclear\n`,
  });
}

// ── insight notes ───────────────────────────────────────────
const strs = (v: unknown) => (Array.isArray(v) ? v.map(String) : typeof v === "string" && v ? [v] : []);

/** Change frontmatter keys with an Undo toast. */
function patchUndo(path: string, p: Record<string, unknown>, toast?: string) {
  const c = readFile(path);
  if (c == null) return;
  writeFile(path, setFrontmatter(c, p));
  if (toast) showToast(toast, { label: "Undo", run: () => writeFile(path, c) });
}

export const setStage = (path: string, stage: string, name: string) => patchUndo(path, { stage }, `Now ${name.toLowerCase()}`);

export function toggleCheck(path: string, id: string) {
  const c = readFile(path);
  if (c == null) return;
  const now = strs(splitFrontmatter(c).fm.checks);
  writeFile(path, setFrontmatter(c, { checks: now.includes(id) ? now.filter((x) => x !== id) : [...now, id] }));
}

/** A source for an insight note: `[[Title]]` in `sources:`. */
export function addSource(path: string, title: string) {
  const c = readFile(path);
  const t = title.trim().replace(/^\[\[|\]\]$/g, "");
  if (c == null || !t) return;
  const now = strs(splitFrontmatter(c).fm.sources);
  const link = `[[${t}]]`;
  if (now.includes(link)) return;
  writeFile(path, setFrontmatter(c, { sources: [...now, link] }));
}
export function removeSource(path: string, link: string) {
  const c = readFile(path);
  if (c == null) return;
  writeFile(path, setFrontmatter(c, { sources: strs(splitFrontmatter(c).fm.sources).filter((x) => x !== link) }));
  showToast("Source removed", { label: "Undo", run: () => writeFile(path, c) });
}
/** Open the book: the sources show as links; `checked:` the day. */
export const checkAgainstSources = (path: string) => patchUndo(path, { checked: todayISO() });
export const closeTheBook = (path: string) => patchUndo(path, { checked: undefined });

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, "0")).join("");

// ── essays ──────────────────────────────────────────────────
export function setEssayStage(path: string, stage: EssayStage) {
  const c = readFile(path);
  if (c == null) return;
  writeFile(path, setFrontmatter(c, stagePatch(splitFrontmatter(c).fm, stage, todayISO())));
  const name = ESSAY_STAGES.find((x) => x.id === stage)!.name;
  showToast(stage === "done" ? "Finished. Well done" : `Stage: ${name.toLowerCase()}`, { label: "Undo", run: () => writeFile(path, c) });
}
export const setEssayGoal = (path: string, goal: string) => patchUndo(path, { goal: goal.trim() || undefined });
export const setEssayTarget = (path: string, target: number) => patchUndo(path, { target });

const localStamp = (d = new Date()) => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};

/** The snapshots of an essay, newest first (not those of a locked one this device can't read). */
export function snapshotsOf(fm: Record<string, unknown>): { path: string; stamp: string }[] {
  const id = essayId(fm);
  if (!id) return [];
  const dir = snapDir(id);
  return allRecords().filter((r) => !r.deleted && r.path.startsWith(dir) && !isSealed(r.content)).flatMap((r) => { const stamp = snapStamp(r.path); return stamp ? [{ path: r.path, stamp }] : []; })
    .sort((a, b) => b.stamp.localeCompare(a.stamp));
}

/** Keep a copy of the essay's text as it is now (a locked one has only those from before it was locked). */
export function saveSnapshot(path: string): boolean {
  const c = readFile(path);
  if (c == null) return false;
  const { fm, body } = splitFrontmatter(c);
  if (isPrivate(c)) { showToast("Locked pieces have no snapshots"); return false; }
  let id = essayId(fm);
  if (!id) {
    id = newId();
    writeFile(path, setFrontmatter(c, { id }));
  }
  const at = snapPath(id, localStamp());
  writeFile(at, body);
  showToast("Snapshot kept", { label: "Undo", run: () => removeFile(at) });
  return true;
}

/** Put a snapshot's text back as the essay's body (Undo puts today's back). */
export function restoreSnapshot(path: string, snap: string) {
  const c = readFile(path), text = readFile(snap);
  if (c == null || text == null) return;
  writeFile(path, setBody(c, snapText(text)));
  showToast("Snapshot restored", { label: "Undo", run: () => writeFile(path, c) });
}

export function deleteSnapshot(snap: string) {
  const text = readFile(snap);
  if (text == null) return;
  removeFile(snap);
  showToast("Snapshot deleted", { label: "Undo", run: () => writeFile(snap, text) });
}

/** Rebuild an article from memory: a snapshot first (unless locked), then the outline just written without looking, a
    draft with a heading for each of its sentences, and the old ones under `## Old draft`; `rebuilt:` today. */
export function rebuildArticle(path: string, outline: string[]) {
  const c = readFile(path);
  if (c == null) return;
  if (!isPrivate(c)) saveSnapshot(path);
  const now = readFile(path)!;
  writeFile(path, setFrontmatter(setBody(now, rebuildBody(splitFrontmatter(now).body, outline)), { rebuilt: todayISO(), stage: "revise" }));
  showToast("Now fill each heading from the old draft's best parts, and cut the rest", { label: "Undo", run: () => writeFile(path, now) });
}

/** The sentence workbench's choice: one paragraph of the draft rewritten. */
export function replaceDraftParagraph(path: string, old: string, next: string): boolean {
  const c = readFile(path);
  if (c == null) return false;
  const body = replaceParagraph(splitFrontmatter(c).body, old, next);
  if (body == null) { showToast("That paragraph has changed since; open the workbench again"); return false; }
  writeFile(path, setFrontmatter(setBody(c, body), { versions: todayISO() }));
  showToast("Paragraph rewritten", { label: "Undo", run: () => writeFile(path, c) });
  return true;
}

/** The reverse outline's new order, put into the draft. */
export function reorderParagraphs(path: string, order: number[]): boolean {
  const c = readFile(path);
  if (c == null) return false;
  const body = reorderDraft(splitFrontmatter(c).body, order);
  if (body == null) { showToast("The draft has changed since; check the order again"); return false; }
  writeFile(path, setBody(c, body));
  showToast("The draft is in the new order", { label: "Undo", run: () => writeFile(path, c) });
  return true;
}

// ── drills ──────────────────────────────────────────────────
/** A new drill note for today: `Writing/Drills/2026-12-16 Cut it.md`. */
export function createDrill(kind: DrillKind): string {
  const n = Math.floor(Date.now() / 86400000);
  return createNote({
    title: `${todayISO()} ${drillName(kind)}`,
    folder: DRILLS_DIR,
    fm: { writing: "drill", drill: kind, kernel: kind === "combine" ? n % KERNEL_SETS.length : undefined, inbox: false },
    body: drillBody(kind, n),
  });
}

/** Franklin's imitation: the passage to imitate, kept beside the note so it can be hidden; `from` the page it's in. */
export function setPassage(path: string, text: string, from?: string) {
  const c = readFile(path);
  if (c == null || !text.trim()) return;
  const id = essayId(splitFrontmatter(c).fm) ?? newId();
  writeFile(passagePath(id), text.trim() + "\n");
  writeFile(path, setFrontmatter(c, { id, sources: from ? [`[[${from}]]`] : undefined, hidden: undefined }));
}
export const passageOf = (fm: Record<string, unknown>): string | undefined => { const id = essayId(fm); return id ? readFile(passagePath(id))?.trim() || undefined : undefined; };
/** Put the passage away (or take it out again). */
export const hidePassage = (path: string, hide: boolean) => patchUndo(path, { hidden: hide ? todayISO() : undefined }, hide ? "Hidden. Write it from your notes, tomorrow if you can" : undefined);
/** Compare: the passage goes into the note under `## The original`. */
export function comparePassage(path: string) {
  const c = readFile(path);
  if (c == null) return;
  const { fm, body } = splitFrontmatter(c);
  const text = passageOf(fm);
  if (!text || hasOriginal(body)) return;
  const has = /^##\s+The original\s*$/im.test(body);
  writeFile(path, setBody(c, has ? withSection(body, "The original", text) : `${body.trimEnd()}\n\n## The original\n\n${text}\n`));
}

/** Combining: the next set of short sentences in place of these. */
export function nextKernelSet(path: string) {
  const c = readFile(path);
  if (c == null) return;
  const { fm, body } = splitFrontmatter(c);
  const k = (typeof fm.kernel === "number" ? fm.kernel : 0) + 1;
  writeFile(path, setFrontmatter(setBody(c, withSection(body, "Short sentences", kernelBlock(kernelSet(k)))), { kernel: k % KERNEL_SETS.length }));
  showToast("Another set of sentences", { label: "Undo", run: () => writeFile(path, c) });
}

// ── seeds ───────────────────────────────────────────────────
const linkName = (path: string) => path.split("/").pop()!.replace(/\.md$/i, "");

/** Change a seed's line in its file (found again by its text); the file as it was, or null when it can't. */
function changeSeed(s: Seed, fn: (raw: string) => string): string | null {
  const c = readFile(s.path);
  if (c == null || isSealed(c)) return null;
  const lines = splitFrontmatter(c).body.split("\n");
  const i = findSeedLine(lines, s);
  if (i < 0) { showToast("That seed has changed since; open its page"); return null; }
  lines[i] = fn(lines[i]);
  writeFile(s.path, setBody(c, lines.join("\n")));
  return c;
}

export function dropSeed(s: Seed) {
  const before = changeSeed(s, droppedLine);
  if (before != null) showToast("Seed dropped", { label: "Undo", run: () => writeFile(s.path, before) });
}

/** Grow a seed into an insight note: the note made with the seed quoted and its source in `seeds:`, the seed's line
    pointing to it. From a locked page the note is locked too. Returns the note's path. */
export function growSeed(s: Seed): string | undefined {
  const locked = isLocked(s.path);
  const path = createInsight({ title: seedTitle(s.text), seedFrom: linkName(s.path), seedText: s.text, private: locked });
  const before = changeSeed(s, (raw) => grownLine(raw, linkName(path)));
  showToast(locked ? "A new insight note from the seed, locked like its page" : "A new insight note from the seed", { label: "Undo", run: () => { removeFile(path); if (before != null) writeFile(s.path, before); } });
  return path;
}

/** Write more about a seed in today's entry: a line quoting it, linked to where it was planted. A locked page's isn't
    quoted in an open entry. */
export function seedToToday(s: Seed): string | undefined {
  const day = journalPath(todayISO());
  if (isLocked(s.path) && !isLocked(day)) {
    showToast("That seed is from a locked page, and today's entry isn't locked", {
      label: "Lock it and add", run: () => { void setPrivate(day, true, { quiet: true }).then(() => { if (seedToToday(s)) go(docHref(day)); }); },
    });
    return;
  }
  const c = readFile(day);
  if (c != null && isSealed(c)) { showToast("Today's entry is locked on this device"); return; }
  const body = c == null ? "" : splitFrontmatter(c).body;
  const block = `**More on a seed** from [[${linkName(s.path)}]]: ${s.text}\n\n`;
  const next = body.trim() ? `${body.replace(/\s+$/, "")}\n\n${block}` : block;
  writeFile(day, c == null ? next : setBody(c, next));
  return day;
}

/** The weekly review of seeds is done for today. */
export const seedsReviewed = () => setWritingPrefs({ reviewed: todayISO() });

/** A new essay (`Writing/Essays/`): a mini essay (one claim, ~300 words) or an article (Peterson's process). `from`: the
    piece it grows from (an insight note, a mini essay), linked in `from:`; `sources` its reading list to start with. */
export function createEssay(form: EssayForm, o: { title?: string; from?: string; sources?: string[]; private?: boolean } = {}): string {
  const mini = form === "mini";
  return createNote({
    title: o.title?.trim() || (mini ? "New mini essay" : "New article"),
    folder: ESSAYS_DIR,
    private: o.private,
    fm: {
      writing: "essay", form, stage: "question", target: mini ? 300 : 800,
      from: o.from ? [`[[${o.from}]]`] : undefined, sources: o.sources?.length ? o.sources : undefined, inbox: false,
    },
    body: mini ? "" : "\n\n## Outline\n\n1. \n\n## Draft\n\n",
  });
}

/** An essay grown from another piece: a mini essay from an insight note (`question` its title), an article from a mini
    essay (which joins its reading list, with what the mini essay read and grew from). From a locked piece it's locked. */
export function essayFrom(path: string, form: EssayForm, question?: string): string | undefined {
  const c = readFile(path);
  if (c == null || isSealed(c)) return undefined;
  const { fm } = splitFrontmatter(c);
  const name = linkName(path), locked = isPrivate(c);
  const title = question ?? (form === "article" && !locked ? `${name}, the article` : undefined);
  const next = createEssay(form, { title, from: name, private: locked || undefined,
    sources: form === "article" ? [...new Set([`[[${name}]]`, ...strs(fm.from), ...strs(fm.sources)])] : undefined });
  showToast(form === "article" ? "An article from the mini essay" : "A mini essay from the insight", { label: "Undo", run: () => removeFile(next) });
  return next;
}
