/* Where I am in each EPUB (PLAN.md §45): `.hub/books/places.json` (shared/epubs.ts), synced, one book a line,
   merged by the latest. Only moving in a book changes it: until 2026-12-25 opening one did too, so a device that hadn't
   heard yet how far another had got sent it back. A page turn changes it here at once (so reopening finds it) and writes the file at most every
   few seconds and on closing, so turning pages doesn't send a sync each time. Closing also moves the book page's
   `progress:` (whole per cent) and its status to In progress when it was Saved or Up next. */
import { PLACES_PATH, readPlaces, writePlaces, type Place } from "../../shared/epubs.ts";
import { patchResource } from "./actions";
import { getIndex, readFile, writeFile } from "./store";

const pending = new Map<string, Place>();
let timer = 0;
const WRITE_MS = 5000;

/** Where I was in this book (this device's latest, else the synced one). */
export function placeOf(epub: string): Place | undefined {
  return pending.get(epub) ?? readPlaces(readFile(PLACES_PATH))[epub];
}

/** A new place, moved to at `at` (a new text size a while after still has the time of the move): kept now, written soon. */
export function setPlace(epub: string, p: Omit<Place, "at">, at: number) {
  pending.set(epub, { ...p, at });
  clearTimeout(timer);
  timer = window.setTimeout(flushPlaces, WRITE_MS);
}

export function flushPlaces() {
  clearTimeout(timer);
  if (!pending.size) return;
  const all = readPlaces(readFile(PLACES_PATH));
  for (const [k, p] of pending) if (!all[k] || p.at >= all[k].at) all[k] = p;
  pending.clear();
  const text = writePlaces(all);
  if (text !== readFile(PLACES_PATH)) writeFile(PLACES_PATH, text);
}

/** On closing a book: the place written, and the page's progress and status moved along. */
export function closeBook(page: string, epub: string) {
  const p = pending.get(epub) ?? placeOf(epub);
  flushPlaces();
  const d = getIndex().docs.get(page);
  if (!d?.resource || p?.progress == null) return;
  const pct = Math.round(p.progress * 100);
  const patch: Record<string, unknown> = {};
  if (pct > 0 && d.fm.progress !== pct) patch.progress = pct;
  if (pct > 0 && (d.resource.status === "saved" || d.resource.status === "next")) patch.status = "in-progress";
  if (Object.keys(patch).length) patchResource(page, patch);
}
