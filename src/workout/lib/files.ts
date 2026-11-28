/* Training's data in the vault (PLAN.md §11), app data under .hub/workout/, one item a line so a change is a
   one-line diff:

     .hub/workout/library.json       workouts, routines, custom exercises, settings, the routines followed, list orders
     .hub/workout/sessions-YYYY.json saved workouts of that year (by `date`), and the deleted ones (`deleted`: id + when)

   Exercise notes are vault notes (Training/Exercises/, `exercise: <id>`), read and written by src/workout/state/store.ts.
   Two devices' copies of a file merge item by item (`mergeWorkoutFile`, called by the vault sync) with the rules
   of ./merge.ts: per item the copy edited last wins (deletes are soft, so they win the same way), sessions are the
   union minus deleted ones, each list's order from the copy reordered last, settings and `following` from the copy
   changed last. Only type imports from the store, so the sync can use this without loading Training. */
import type { AppState, Session, Tombstone } from "../state/store";
import { merge } from "./merge";

export const WORKOUT_DIR = ".hub/workout/";
export const LIBRARY_PATH = WORKOUT_DIR + "library.json";
export const sessionsPath = (year: string) => `${WORKOUT_DIR}sessions-${year}.json`;
const SESSIONS_RE = /^\.hub\/workout\/sessions-(\d{4})\.json$/;
export const sessionsYear = (path: string) => SESSIONS_RE.exec(path)?.[1];
export const isWorkoutPath = (path: string) => path === LIBRARY_PATH || SESSIONS_RE.test(path);
/** The year file a saved workout goes in. */
export const yearOf = (date: string | undefined) => (/^\d{4}/.test(date ?? "") ? date!.slice(0, 4) : String(new Date().getFullYear()));

/** The parts of the app state kept in library.json. */
export type Library = Omit<AppState, "sessions" | "sessionsDeleted" | "exerciseNotes">;
export interface YearFile { year: string; sessions: Session[]; deleted: Tombstone[] }

/** Objects with sorted keys and no undefined values, so equal data always writes the same text. */
function stable(x: unknown): unknown {
  if (Array.isArray(x)) return x.map(stable);
  if (x && typeof x === "object") {
    const o = x as Record<string, unknown>;
    return Object.fromEntries(Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => [k, stable(o[k])]));
  }
  return x;
}
const line = (x: unknown) => JSON.stringify(stable(x));
const list = (items: unknown[]) => (items.length ? `[\n${items.map((x) => "  " + line(x)).join(",\n")}\n ]` : "[]");

const LIST_KEYS = ["workouts", "routines", "customExercises"] as const;

export function writeLibrary(lib: Library): string {
  const rest = { ...lib } as Record<string, unknown>;
  for (const k of LIST_KEYS) delete rest[k];
  const head = Object.keys(rest).filter((k) => rest[k] !== undefined).sort().map((k) => ` ${JSON.stringify(k)}: ${line(rest[k])}`);
  const lists = LIST_KEYS.map((k) => ` ${JSON.stringify(k)}: ${list(lib[k] ?? [])}`);
  return `{\n${[...head, ...lists].join(",\n")}\n}\n`;
}

const obj = (text: string | undefined): Record<string, unknown> | null => {
  if (!text) return null;
  try { const j = JSON.parse(text) as unknown; return j && typeof j === "object" && !Array.isArray(j) ? j as Record<string, unknown> : null; } catch { return null; }
};
const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") as T[] : []);

/** The library file as it is (not normalized: the store fills in defaults). Missing or broken: null. */
export function parseLibrary(text: string | undefined): Partial<Library> | null {
  const j = obj(text);
  if (!j) return null;
  return { ...j, workouts: arr(j.workouts), routines: arr(j.routines), customExercises: arr(j.customExercises) } as Partial<Library>;
}

export function writeYear(f: YearFile): string {
  const sessions = [...f.sessions].sort((a, b) => a.startedAt - b.startedAt || a.id.localeCompare(b.id));
  const deleted = [...f.deleted].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  return `{\n "year": ${JSON.stringify(f.year)},\n "sessions": ${list(sessions)},\n "deleted": ${list(deleted)}\n}\n`;
}

export function parseYear(text: string | undefined, year: string): YearFile {
  const j = obj(text);
  return {
    year,
    sessions: arr<Session>(j?.sessions).filter((s) => typeof s.id === "string"),
    deleted: arr<Tombstone>(j?.deleted).filter((t) => typeof t.id === "string").map((t) => ({ ...t, at: typeof t.at === "number" ? t.at : 0 })),
  };
}

/** Just enough of an app state for ./merge.ts; the parts a file doesn't hold stay empty. */
function asState(p: Partial<AppState>): AppState {
  return {
    v: 1, customExercises: [], exerciseNotes: {}, workouts: [], routines: [], following: [], sessions: [], sessionsDeleted: [],
    settings: {} as AppState["settings"], updatedAt: 0, ...p,
  };
}

export function mergeLibrary(mine: string, theirs: string): string | null {
  const m = parseLibrary(mine), t = parseLibrary(theirs);
  if (!m || !t) return null;
  const out = merge(asState(m), asState(t)) as Partial<AppState>;
  delete out.sessions; delete out.sessionsDeleted; delete out.exerciseNotes;
  // a file without settings (written before they were set) mustn't gain an empty object
  if (!m.settings && !t.settings) delete out.settings;
  return writeLibrary(out as Library);
}

export function mergeYear(year: string, mine: string, theirs: string): string {
  const m = parseYear(mine, year), t = parseYear(theirs, year);
  const out = merge(asState({ sessions: m.sessions, sessionsDeleted: m.deleted }), asState({ sessions: t.sessions, sessionsDeleted: t.deleted }));
  // merge keeps the newest 1000 deletions overall; within one year that's plenty
  const dates = new Map([...m.deleted, ...t.deleted].filter((x) => x.date).map((x) => [x.id, x.date]));
  return writeYear({ year, sessions: out.sessions, deleted: out.sessionsDeleted.map((x) => (dates.has(x.id) ? { ...x, date: dates.get(x.id) } : x)) });
}

/** The vault sync's merge for Training's files (src/lib/vaultsync.ts). Null: not one of them, or unreadable. */
export function mergeWorkoutFile(path: string, _base: string, mine: string, theirs: string): string | null {
  if (path === LIBRARY_PATH) return mergeLibrary(mine, theirs);
  const y = sessionsYear(path);
  return y ? mergeYear(y, mine, theirs) : null;
}
