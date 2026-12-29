/* App settings for every device, synced as app data in `.hub/settings.json` (one key a line, so two devices' changes merge).
   Only values that differ from the default are written. Keys: `accent` (src/state/appearance.ts), `sinkChecked`
   (false: ticked tasks stay where they are), `home` ({ order, hidden }: Home's cards, src/views/Home.tsx) and
   `habitOrder` (the habits' paths in my order; none = by name) and
   `claudeModels` ({ explain?, recipe?, ... }: the model each Claude feature uses, src/lib/claude.ts) and
   `sketchPaper` ({ kind, gap }: the paper a new sketch starts on; none = plain) and `sketchColors` (pinned ink
   colours in the drawing sheet, "#rrggbb", at most 6) and `reminders` ({ cardsAt: "09:00", cardsMin: 1 }: when
   flashcard reminders come and how many cards are worth one, PLAN.md §17) and `webSearch` (the launcher's default web search
   engine, shared/launch.ts ENGINES; none = Google, PLAN.md §26) and `lastBackup` (when a backup was last made, on any
   device, in ms; src/state/backup.ts). */
import { ENGINES, engineById } from "../../shared/launch.ts";
import { useSyncExternalStore } from "react";
import { showToast } from "../lib/toast";
import type { Doc, Index } from "../../shared/index.ts";
import { toPaper, type Paper } from "../../shared/sketch.ts";
import { readFile, subscribe, writeFile } from "./store";

export const SETTINGS_PATH = ".hub/settings.json";

export function readSettings(): Record<string, unknown> {
  try { const j = JSON.parse(readFile(SETTINGS_PATH) ?? "{}") as unknown; return j && typeof j === "object" && !Array.isArray(j) ? j as Record<string, unknown> : {}; } catch { return {}; }
}

/** Set (or with undefined, remove) one key, keeping the rest. */
export function writeSetting(key: string, value: unknown) {
  const s = readSettings();
  if (value === undefined) delete s[key]; else s[key] = value;
  writeFile(SETTINGS_PATH, JSON.stringify(s, null, 2) + "\n");
}

/** Change one key with an Undo toast that puts its old value back. */
export function changeSetting(key: string, value: unknown, toast: string) {
  const before = readSettings()[key];
  writeSetting(key, value);
  showToast(toast, { label: "Undo", run: () => writeSetting(key, before) });
}

let raw: string | undefined | null = null;
let parsed: Record<string, unknown> = {};
function snapshot() {
  const r = readFile(SETTINGS_PATH);
  if (r !== raw) { raw = r; parsed = readSettings(); }
  return parsed;
}
export const useSettings = () => useSyncExternalStore(subscribe, snapshot);

// ticked tasks sink (Apple Notes style); on unless turned off
export const sinkCheckedOn = (s = readSettings()) => s.sinkChecked !== false;
export const useSinkChecked = () => sinkCheckedOn(useSettings());
export const setSinkChecked = (on: boolean) =>
  changeSetting("sinkChecked", on ? undefined : false, on ? "Ticked items move to the bottom" : "Ticked items stay in place");

// the paper a new sketch starts on
export function sketchPaperOf(s = readSettings()): Paper | undefined {
  const v = s.sketchPaper as { kind?: unknown; gap?: unknown } | undefined;
  return v && typeof v === "object" ? toPaper(v.kind, v.gap) : undefined;
}
export const setSketchPaper = (p: Paper | undefined, name: string) =>
  changeSetting("sketchPaper", p ? { kind: p.kind, gap: p.gap } : undefined, `New sketches start on ${name}`);

// pinned ink colours in the drawing sheet
export const MAX_PINNED_COLORS = 6;
export function sketchColorsOf(s = readSettings()): string[] {
  const v = s.sketchColors;
  return Array.isArray(v) ? [...new Set(v.filter((c): c is string => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c)).map((c) => c.toLowerCase()))].slice(0, MAX_PINNED_COLORS) : [];
}
export function pinSketchColor(c: string) {
  const list = sketchColorsOf().filter((x) => x !== c.toLowerCase());
  changeSetting("sketchColors", [...list, c.toLowerCase()].slice(-MAX_PINNED_COLORS), "Pinned the colour on every device");
}
export function unpinSketchColor(c: string) {
  const list = sketchColorsOf().filter((x) => x !== c.toLowerCase());
  changeSetting("sketchColors", list.length ? list : undefined, "Unpinned the colour");
}

// my order of the habits (#habits → Reorder), also on Home
const habitOrderOf = (s = readSettings()) => (Array.isArray(s.habitOrder) ? s.habitOrder.filter((x): x is string => typeof x === "string") : []);
const byName = (a: Doc, b: Doc) => a.title.localeCompare(b.title);

/** Every habit, archived ones too, in my order; by name until there is one, and ones added since go last. */
export function habitsOf(ix: Index): Doc[] {
  const at = new Map(habitOrderOf().map((p, i) => [p, i]));
  const place = (d: Doc) => at.get(d.path) ?? at.size;
  return [...ix.docs.values()].filter((d) => d.kind === "habit").sort((a, b) => place(a) - place(b) || byName(a, b));
}
/** A new order for the habits listed (from dragging on #habits); the others, archived, keep their places. No toast:
    dragging again undoes it. */
export function setHabitOrder(paths: string[], ix: Index) {
  const all = habitsOf(ix);
  const next = [...paths];
  const order = all.map((d) => (paths.includes(d.path) ? next.shift()! : d.path));
  const plain = order.join("\n") === [...all].sort(byName).map((d) => d.path).join("\n");
  writeSetting("habitOrder", plain ? undefined : order);
}
/** A renamed habit keeps its place. */
export function moveHabitInOrder(from: string, to: string) {
  const order = habitOrderOf();
  if (from !== to && order.includes(from)) writeSetting("habitOrder", order.map((p) => (p === from ? to : p)));
}

// Home's cards
export const HOME_CARDS: HomeCardInfo[] = [
  { id: "pinned", name: "Pinned" },
  { id: "recentNotes", name: "Recent notes" },
  { id: "reminders", name: "Reminders" },
  { id: "feed", name: "Feed to review" },
  { id: "habits", name: "Habits" },
  { id: "train", name: "Training" },
  { id: "finance", name: "Finance" },
  { id: "recipes", name: "Recipes" },
  { id: "trips", name: "Trips" },
  { id: "journal", name: "Today's journal entry" },
  { id: "writing", name: "Writing" },
  { id: "reading", name: "Reading" },
  { id: "now", name: "In progress" },
  { id: "next", name: "Up next" },
  { id: "cards", name: "Flashcards" },
  { id: "highlight", name: "From your highlights" },
  { id: "recent", name: "Recently saved" },
];
export type HomeCardInfo = { id: string; name: string };
export type HomeLayout = { order: string[]; hidden: string[] };

/** Every card Home can show: the fixed ones, and after Habits one per habit with its own card (`card: true`), in the habits' order,
   id `habit:<path>` (renaming the habit puts its card back in that default place). */
export function homeCards(ix: Index): HomeCardInfo[] {
  const own = habitsOf(ix).filter((d) => d.habit?.card && !d.habit.archived)
    .map((d) => ({ id: `habit:${d.path}`, name: d.title }));
  const at = HOME_CARDS.findIndex((c) => c.id === "habits") + 1;
  return [...HOME_CARDS.slice(0, at), ...own, ...HOME_CARDS.slice(at)];
}

/** The saved order (unknown ids dropped, cards added since slotted in at their default place) and the hidden ones. */
export function homeLayout(s: Record<string, unknown>, cards: HomeCardInfo[] = HOME_CARDS): HomeLayout {
  const all = cards.map((c) => c.id);
  const h = (s.home && typeof s.home === "object" ? s.home : {}) as { order?: unknown; hidden?: unknown };
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && all.includes(x)) : []);
  const order = [...new Set(strs(h.order))];
  for (const id of all) if (!order.includes(id)) {
    // after the card that comes before it by default, else first
    const prev = all.slice(0, all.indexOf(id)).reverse().find((p) => order.includes(p));
    order.splice(prev ? order.indexOf(prev) + 1 : 0, 0, id);
  }
  return { order, hidden: strs(h.hidden) };
}
export const useHomeLayout = (cards: HomeCardInfo[]) => homeLayout(useSettings(), cards);

/** Write the layout (only what differs from the default); with a toast, offer Undo. */
function writeHome(l: HomeLayout, cards: HomeCardInfo[], toast?: string) {
  const plain = l.order.join() === cards.map((c) => c.id).join();
  const v = plain && !l.hidden.length ? undefined : { ...(plain ? {} : { order: l.order }), ...(l.hidden.length ? { hidden: l.hidden } : {}) };
  if (toast) changeSetting("home", v, toast); else writeSetting("home", v);
}
export function setHomeCardShown(id: string, shown: boolean, cards: HomeCardInfo[]) {
  const l = homeLayout(readSettings(), cards);
  const hidden = shown ? l.hidden.filter((x) => x !== id) : [...new Set([...l.hidden, id])];
  writeHome({ ...l, hidden }, cards, `${cards.find((c) => c.id === id)?.name}: ${shown ? "shown" : "hidden"} on Home`);
}
/** A new order (from dragging in Vault & settings → Home); no toast: dragging again undoes it. */
export function setHomeOrder(order: string[], cards: HomeCardInfo[]) {
  const l = homeLayout(readSettings(), cards);
  writeHome({ ...l, order: homeLayout({ home: { order } }, cards).order }, cards);
}
export function resetHome(cards: HomeCardInfo[]) { writeHome({ order: cards.map((c) => c.id), hidden: [] }, cards, "Home cards back to the default"); }

// the launcher's and ⌘K's web search (PLAN.md §26): the default engine, Google unless changed
export const webSearchOf = (s = readSettings()) => engineById(typeof s.webSearch === "string" ? s.webSearch : undefined);
export const useWebSearch = () => webSearchOf(useSettings());
export const setWebSearch = (id: string) => changeSetting("webSearch", id === ENGINES[0].id ? undefined : id, `Web search: ${engineById(id).name}`);
