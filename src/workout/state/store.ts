/* Training's app state: one object, as in Workout Path, read from and written to the vault (src/workout/lib/files.ts:
   .hub/workout/library.json and sessions-YYYY.json; exercise notes are notes in Training/Exercises/ with
   `exercise: <id>`). Every change goes through src/workout/state/actions.ts → update(fn), which writes only the files
   that changed; the vault sync takes it from there. New fields must be optional in normalize() so older copies load. */
import { useSyncExternalStore } from "react";
import { HOME_EQUIPMENT, type Equipment, type Exercise, type Mode } from "../data/catalog";
import { allRecords, getIndex, getSnapshot, readFile, subscribe as subscribeVault, taken, writeFiles } from "../../state/store";
import { setBody, setFrontmatter, safeName, todayISO } from "../../../shared/vault.ts";
import type { Doc } from "../../../shared/index.ts";
import { LIBRARY_PATH, parseLibrary, parseYear, sessionsPath, sessionsYear, writeLibrary, writeYear, yearOf, type Library } from "../lib/files";
import { exerciseNoteBody, NOTES_FOLDER, parseExerciseNote } from "../lib/notes";
import { getExercise } from "../lib/workout";
import { topicLink } from "../../state/actions";
import { merge } from "../lib/merge";

export interface Item {
  id: string;
  exerciseId: string;
  variationId?: string;
  sets: number;
  reps?: number;
  seconds?: number;
  minutes?: number;
  kg?: number;
  perSide?: boolean;
  /** this item only: timed (seconds) instead of the exercise's reps, e.g. 20 s of burpees */
  mode?: Mode;
  /** rest after each set, seconds */
  rest: number;
  /** hold / timed items: each set is `repeats` holds (≥ 2) with `repeatRest` seconds between, e.g. 6 × 10 s on / 5 s off */
  repeats?: number;
  repeatRest?: number;
  /** a suggestion the user said "Not now" to (its key), so it stays hidden */
  skipSuggest?: string;
}

export interface Block {
  id: string;
  kind: "straight" | "superset" | "circuit";
  rounds: number;
  /** rest between rounds, seconds */
  restBetween: number;
  items: Item[];
}

export interface Workout {
  id: string;
  name: string;
  blocks: Block[];
  updatedAt: number;
  /** Set instead of removing, so history keeps the name and the delete syncs. */
  deletedAt?: number;
}

export interface Routine {
  id: string;
  name: string;
  kind: "weekly" | "rotation";
  /** weekly: workout id per weekday, 0 = Monday … 6 = Sunday; null = rest day */
  days?: (string | null)[];
  /** rotation: workout ids in order (a workout can appear more than once) */
  order?: string[];
  /** rotation: index in `order` of the next workout */
  pos?: number;
  /** rotation: weekdays it's trained on (0 = Monday), so it can go on the Garmin calendar */
  trainDays?: number[];
  /** rotation on the Garmin calendar: on `date` the workout was `order[pos]` (set on each send) */
  garminFrom?: { date: string; pos: number };
  updatedAt: number;
  /** Set instead of removing, like workouts. */
  deletedAt?: number;
}

export interface SetLog {
  itemId: string;
  exerciseId: string;
  variationId?: string;
  set: number;
  side?: "left" | "right";
  reps?: number;
  seconds?: number;
  minutes?: number;
  kg?: number;
  skipped?: boolean;
  /** set when the item overrode the exercise's mode (timed reps), so history reads the right field */
  mode?: Mode;
  /** interval holds: which hold of the set (1-based); each hold is its own log */
  rep?: number;
}

export interface Session {
  id: string;
  workoutId: string;
  /** name at the time, so history reads right after a rename or delete */
  workoutName?: string;
  /** YYYY-MM-DD */
  date: string;
  startedAt: number;
  endedAt?: number;
  sets: SetLog[];
  note?: string;
  rpe?: number;
  /** set when the note / RPE is edited or the session is restored, so sync keeps the newer copy */
  updatedAt?: number;
}

/** A deleted session; `at` lets a later restore (Undo) win over the delete when syncing. */
export interface Tombstone { id: string; at: number; /** the saved workout's day, so the deletion goes in that year's file */ date?: string }

export interface Settings {
  /** default rest between sets, seconds */
  restDefault: number;
  beeps: boolean;
  theme: "system" | "light" | "dark";
  equipment: Equipment[];
}

/** My own notes and links on any exercise (built-in or custom), keyed by exercise id. */
export interface ExerciseNote {
  note?: string;
  links?: { url: string; label?: string }[];
  updatedAt: number;
}

export interface AppState {
  v: 1;
  customExercises: Exercise[];
  exerciseNotes: Record<string, ExerciseNote>;
  workouts: Workout[];
  routines: Routine[];
  /** routines that show on Today (shown in the routines list's order) */
  following: string[];
  /** before several routines could be followed: the one followed (read by normalize() only) */
  activeRoutine?: string;
  sessions: Session[];
  /** deleted sessions, so a delete sticks after sync */
  sessionsDeleted: Tombstone[];
  settings: Settings;
  /** when the workouts list was last reordered by hand (merge takes the list order from the newer one) */
  workoutsOrderedAt?: number;
  /** same for the routines list */
  routinesOrderedAt?: number;
  /** when Workout Path's data was last brought in (#train/settings), on any device */
  importedAt?: number;
  /** when the hub took over from Workout Path (it writes the watch's files from then on) */
  switchedAt?: number;
  updatedAt: number;
}

export const todayStr = () => new Date().toLocaleDateString("en-CA");

export function defaults(): AppState {
  return {
    v: 1,
    customExercises: [],
    exerciseNotes: {},
    workouts: [],
    routines: [],
    following: [],
    sessions: [],
    sessionsDeleted: [],
    settings: { restDefault: 60, beeps: true, theme: "system", equipment: [...HOME_EQUIPMENT] },
    updatedAt: 0,
  };
}

const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

export function normalize(s: unknown): AppState {
  const d = defaults();
  if (!s || typeof s !== "object") return d;
  const x = s as Partial<AppState>;
  return {
    v: 1,
    customExercises: arr(x.customExercises),
    exerciseNotes: x.exerciseNotes && typeof x.exerciseNotes === "object" ? x.exerciseNotes : {},
    workouts: arr(x.workouts),
    routines: arr(x.routines),
    following: Array.isArray(x.following) ? x.following.filter((id): id is string => typeof id === "string") : x.activeRoutine ? [x.activeRoutine] : [],
    sessions: arr(x.sessions),
    sessionsDeleted: arr<Tombstone | string>(x.sessionsDeleted).map((t) => (typeof t === "string" ? { id: t, at: 0 } : t)),
    settings: { ...d.settings, ...(x.settings || {}) },
    ...(typeof x.workoutsOrderedAt === "number" ? { workoutsOrderedAt: x.workoutsOrderedAt } : {}),
    ...(typeof x.routinesOrderedAt === "number" ? { routinesOrderedAt: x.routinesOrderedAt } : {}),
    ...(typeof x.importedAt === "number" ? { importedAt: x.importedAt } : {}),
    ...(typeof x.switchedAt === "number" ? { switchedAt: x.switchedAt } : {}),
    updatedAt: x.updatedAt || 0,
  };
}

// ── reading the vault ─────────────────────────────────────────


interface Cache {
  version: number;
  lib: string | undefined;
  years: Map<string, string>;
  notes: Doc[];
  /** where each exercise's note is (id → path) */
  notePaths: Map<string, string>;
  state: AppState;
}
let cache: Cache | null = null;

/** Exercise notes: any note with `exercise: <id>` (the first one found per id). */
function noteDocs(): Doc[] {
  const out: Doc[] = [];
  for (const d of getIndex().docs.values()) if (typeof d.fm.exercise === "string" && d.kind === "note") out.push(d);
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

function yearFiles(): Map<string, string> {
  const m = new Map<string, string>();
  for (const r of allRecords()) { const y = !r.deleted && sessionsYear(r.path); if (y) m.set(y, r.content); }
  return m;
}

const sameMap = (a: Map<string, string>, b: Map<string, string>) => a.size === b.size && [...a].every(([k, v]) => b.get(k) === v);
const sameList = <T,>(a: T[], b: T[]) => a.length === b.length && a.every((x, i) => x === b[i]);

export function getState(): AppState {
  const version = getSnapshot().version;
  if (cache && cache.version === version) return cache.state;
  const lib = readFile(LIBRARY_PATH), years = yearFiles(), notes = noteDocs();
  if (cache && cache.lib === lib && sameMap(cache.years, years) && sameList(cache.notes, notes)) { cache.version = version; return cache.state; }
  const sessions: Session[] = [], sessionsDeleted: Tombstone[] = [];
  for (const [y, text] of [...years].sort()) { const f = parseYear(text, y); sessions.push(...f.sessions); sessionsDeleted.push(...f.deleted.map((t) => ({ ...t, date: t.date ?? `${y}-01-01` }))); }
  const exerciseNotes: AppState["exerciseNotes"] = {};
  const notePaths = new Map<string, string>();
  for (const d of notes) {
    const id = d.fm.exercise as string;
    if (notePaths.has(id)) continue;
    notePaths.set(id, d.path);
    const p = parseExerciseNote(d.body);
    exerciseNotes[id] = { ...(p.note ? { note: p.note } : {}), ...(p.links.length ? { links: p.links } : {}), updatedAt: d.mtime };
  }
  const state = normalize({ ...(parseLibrary(lib) ?? {}), sessions: sessions.sort((a, b) => a.startedAt - b.startedAt), sessionsDeleted, exerciseNotes });
  cache = { version, lib, years, notes, notePaths, state };
  return state;
}

/** Called after every change to the vault (local or synced). */
export const subscribe = subscribeVault;

export function useAppState() {
  return useSyncExternalStore(subscribe, getState);
}

/** Is there anything yet (an imported or started library, or saved workouts)? */
export const hasTraining = () => readFile(LIBRARY_PATH) != null || yearFiles().size > 0;

// ── writing ───────────────────────────────────────────────────

const libraryOf = (s: AppState): Library => {
  const { sessions: _s, sessionsDeleted: _d, exerciseNotes: _n, ...lib } = s;
  return lib;
};

/** The Exercise topic (Longevity → Exercise), if the vault has one. */
function exerciseTopic(): string | undefined {
  const ix = getIndex();
  const named = [...ix.topics.values()].filter((t) => t.name.toLowerCase() === "exercise");
  return (named.find((t) => t.parent?.toLowerCase() === "longevity") ?? named[0])?.id;
}

function newNotePath(name: string): string {
  const base = safeName(name) || "Exercise";
  for (let n = 1; ; n++) {
    const p = `${NOTES_FOLDER}/${base}${n > 1 ? ` ${n}` : ""}.md`;
    if (!taken(p)) return p;
  }
}

function newNoteFile(id: string, s: AppState, body: string) {
  const name = getExercise(id, s.customExercises)?.name ?? id;
  const topic = exerciseTopic();
  const fm = setFrontmatter("", { exercise: id, topics: topic ? [topicLink(topic)] : undefined, inbox: topic ? undefined : false, created: todayISO() });
  return { path: newNotePath(name), content: fm + body };
}

/** Where an exercise's note is, if it has one. */
export function exerciseNotePath(id: string): string | undefined {
  getState();
  return cache?.notePaths.get(id);
}

/** The exercise's note, made (empty, under the Exercise topic) if it has none yet. */
export function ensureExerciseNote(id: string): string {
  const have = exerciseNotePath(id);
  if (have) return have;
  const f = newNoteFile(id, getState(), "");
  writeFiles([f]);
  return f.path;
}

/** Bring in Workout Path's data (its gist, read in #train/settings): merged with what's here by Workout Path's own
    rules, so it can be done again to catch up until the switch-over; nothing here is lost. The routines followed are
    both sides' together; the first time, the settings are Workout Path's. Deletion records are kept only for
    workouts either side has. */
export function importWorkoutPath(wp: AppState): AppState {
  const before = getState();
  const next = merge(before, wp);
  // whatever changed last, the routines followed on either side stay followed, and the first import takes
  // Workout Path's settings (what's here is new, or only tried out)
  const live = new Set(next.routines.filter((r) => !r.deletedAt).map((r) => r.id));
  next.following = [...new Set([...wp.following, ...before.following])].filter((id) => live.has(id));
  if (!before.importedAt) next.settings = structuredClone(wp.settings);
  const ids = new Set([...before.sessions, ...wp.sessions].map((x) => x.id));
  next.sessionsDeleted = next.sessionsDeleted.filter((t) => ids.has(t.id));
  next.importedAt = Date.now();
  write(before, next, false);
  localListeners.forEach((l) => l());
  return next;
}

/** Write what differs between two states; `stamp` sets the library's updatedAt when the library changed. */
function write(before: AppState, next: AppState, stamp: boolean) {
  const changes: { path: string; content: string }[] = [];
  // library.json
  const lib = libraryOf(next);
  if (writeLibrary(lib) !== writeLibrary(libraryOf(before)) || readFile(LIBRARY_PATH) == null && JSON.stringify(lib) !== JSON.stringify(libraryOf(defaults()))) {
    if (stamp) next.updatedAt = lib.updatedAt = Date.now();
    const text = writeLibrary(lib);
    if (text !== readFile(LIBRARY_PATH)) changes.push({ path: LIBRARY_PATH, content: text });
  }
  // sessions by year (a deletion goes in the year of the workout it removed)
  const was = new Map(before.sessions.map((x) => [x.id, x.date]));
  const years = new Map<string, { sessions: Session[]; deleted: Tombstone[] }>();
  const yearFile = (y: string) => { let f = years.get(y); if (!f) years.set(y, (f = { sessions: [], deleted: [] })); return f; };
  for (const x of next.sessions) yearFile(yearOf(x.date)).sessions.push(x);
  for (const t of next.sessionsDeleted) {
    const date = t.date ?? was.get(t.id);
    yearFile(yearOf(date)).deleted.push(date ? { ...t, date } : t);
  }
  for (const y of yearFiles().keys()) yearFile(y);
  for (const [y, f] of years) {
    const path = sessionsPath(y), now = readFile(path);
    if (now == null && !f.sessions.length && !f.deleted.length) continue;
    const text = writeYear({ year: y, ...f });
    if (text !== now) changes.push({ path, content: text });
  }
  // exercise notes
  const paths = cache?.notePaths ?? new Map<string, string>();
  for (const [id, n] of Object.entries(next.exerciseNotes)) {
    const old = before.exerciseNotes[id];
    if (old && JSON.stringify({ ...old, updatedAt: 0 }) === JSON.stringify({ ...n, updatedAt: 0 })) continue;
    const body = exerciseNoteBody(n.note, n.links);
    const path = paths.get(id);
    if (path) { const cur = readFile(path); if (cur != null) changes.push({ path, content: setBody(cur, body) }); continue; }
    if (!body) continue;
    changes.push(newNoteFile(id, next, body));
  }
  if (changes.length) writeFiles(changes);
}

const localListeners = new Set<() => void>();

/** Called after changes made on this device (not after the sync brings others'). */
export function onLocalChange(l: () => void) {
  localListeners.add(l);
  return () => { localListeners.delete(l); };
}

/** Apply a local change: copy, mutate, write the files that changed, notify. */
export function update(fn: (draft: AppState) => void) {
  const before = getState();
  const next = structuredClone(before);
  fn(next);
  write(before, next, true);
  localListeners.forEach((l) => l());
}

/** Replace the state wholesale (an import): written as given, `updatedAt` kept. */
export function replaceState(s: unknown, _opts: { local?: boolean } = {}) {
  write(getState(), normalize(s), false);
  localListeners.forEach((l) => l());
}
