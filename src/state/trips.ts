/* A trip's changes (PLAN.md §34; shared/trips.ts has the format). Each finds its place by line and key, so a note
   changed since (another device, an edit as text) is never edited in the wrong place; each is one write, and the
   ones that move or remove something offer Undo. */
import { useMemo } from "react";
import type { Doc, Index } from "../../shared/index.ts";
import {
  addBooking, addDay, dayDate, hasGeo, reorderDay, stayOn, addPacking, addPlace, fillDays, movePlace, NEW_TRIP_BODY, parseTrip, placeAt, placeKey, removeBooking, removeDay,
  removeLine, removePlace, renumberDays, setDayTitle, setLeg, setPacked, tripOf, updateBooking, updatePlace,
  alertFor, alertLine, alertsOf, isAlertFor, moveAlerts, type AlertRule, type BookingAlert,
  type BookingFields, type NewPlace, type Place, type PlacePatch, type Trip, type TripInfo,
} from "../../shared/trips.ts";
import { kmText, orderStops, pathKm, type LatLng } from "../../shared/geo.ts";
import { basename, FOLDER, safeName, setBody, setFrontmatter, splitFrontmatter, todayISO, uniquePath } from "../../shared/vault.ts";
import { isSealed } from "../../shared/private.ts";
import { showToast } from "../lib/toast";
import { getPassphrase } from "../lib/passphrase";
import { openSheet } from "../lib/sheets";
import { setPrivate } from "./privacy";
import { readFile, taken, writeFile } from "./store";
import { retitle } from "./actions";

export const tripsOf = (ix: Index) => [...ix.docs.values()].filter((d) => d.kind === "trip");

/** The trip's note read (places, days, bookings, packing). */
export function useTrip(d: Doc): Trip {
  return useMemo(() => parseTrip(d.body), [d.body]);
}

/** Change a trip's body; with a toast, offer Undo (the note as it was). A locked trip this device can't read is left alone. */
function change(path: string, fn: (body: string, info: TripInfo) => string, toast?: string | (() => string)): boolean {
  const before = readFile(path);
  if (before == null || isSealed(before)) return false;
  const { fm, body } = splitFrontmatter(before);
  const next = fn(body, tripOf(fm));
  if (next === body) return false;
  writeFile(path, setBody(before, next));
  if (toast) showToast(typeof toast === "function" ? toast() : toast, { label: "Undo", run: () => writeFile(path, before) });
  return true;
}

export interface TripFields {
  title: string;
  start?: string;
  end?: string;
  cities: string[];
  with: string[];
  status?: TripInfo["status"];
}

const fmOf = (f: Omit<TripFields, "title">) => ({
  status: f.status, start: f.start || undefined, end: f.start ? f.end || f.start : undefined,
  cities: f.cities.length ? f.cities : undefined, with: f.with.length ? f.with : undefined,
});

/** A new trip (Trips/<title>.md) with its sections, and a day for each day from start to end. */
export function createTrip(f: TripFields): string {
  const title = f.title.trim() || "A trip";
  const path = uniquePath(FOLDER.trips, title, taken);
  const fm = { title: safeName(title) !== title ? title : undefined, ...fmOf(f), created: todayISO() };
  writeFile(path, setFrontmatter("", fm) + fillDays(NEW_TRIP_BODY, fm.start, fm.end));
  return path;
}

/** The trip's details: its dates (the days get their new dates, and days are added to fill the trip), cities, who
    with, idea / planned / done, and its name. Returns its path now (a new name renames the file). */
export function setTripDetails(path: string, f: TripFields): string {
  const c = readFile(path);
  if (c == null || isSealed(c)) return path;
  const was = tripOf(splitFrontmatter(c).fm);
  const fm = fmOf(f);
  let next = setFrontmatter(c, fm);
  if (was.start !== fm.start || was.end !== fm.end) {
    const body = splitFrontmatter(next).body;
    next = setBody(next, fillDays(renumberDays(body, fm.start), fm.start, fm.end));
  }
  if (next !== c) writeFile(path, next);
  const title = f.title.trim();
  const now = splitFrontmatter(c).fm.title;
  return title && title !== (typeof now === "string" && now.trim() ? now.trim() : basename(path)) ? retitle(path, title) : path;
}

// ── Places ────────────────────────────────────────────────────

const where = (day: number | null) => (day == null ? "Places" : `Day ${day}`);

/** Add a place to Places (`day` null) or a day; `leg`: the way from it to the next stop. One write, with Undo. */
export function addTripPlace(path: string, p: NewPlace, day: number | null = null, leg = ""): boolean {
  const ok = change(path, (b) => {
    const out = addPlace(b, p, day);
    if (out === b || !leg.trim()) return out;
    const t = parseTrip(out);
    const added = (day == null ? t.places : t.days.find((x) => x.n === day)?.places ?? []).find((x) => x.key === placeKey(p.name));
    return added ? setLeg(out, added.line, leg, added.key) : out;
  }, `Added ${p.name} to ${where(day)}`);
  if (!ok) showToast(`${p.name} is already in ${where(day)}`);
  return ok;
}

/** A place's sheet saved: its fields, the leg from it and the day it's on, in one write (Undo when it moved). */
export function saveTripPlace(path: string, p: Place, patch: PlacePatch, leg: string, day: number | null) {
  const name = patch.name ?? p.name;
  change(path, (b) => {
    let out = updatePlace(b, p.line, patch, p.key);
    const key = placeKey(name);
    let q = placeAt(out, p.line, key);
    if (!q) return out;
    if ((q.leg?.text ?? "") !== leg.trim()) { out = setLeg(out, q.line, leg, key); q = placeAt(out, q.line, key); }
    if (q && q.day !== day) out = movePlace(out, q.line, day, undefined, key);
    return out;
  }, p.day !== day ? `Moved ${name} to ${where(day)}` : undefined);
}

export const editTripPlace = (path: string, p: Place, patch: PlacePatch) => change(path, (b) => updatePlace(b, p.line, patch, p.key));

export const tickTripPlace = (path: string, p: Place) => change(path, (b) => updatePlace(b, p.line, { done: !p.done }, p.key));

export function moveTripPlace(path: string, p: Place, day: number | null, index?: number, quiet = false) {
  const same = p.day === day;
  change(path, (b) => movePlace(b, p.line, day, index, p.key), quiet || same ? undefined : `Moved ${p.name} to ${where(day)}`);
}

export const removeTripPlace = (path: string, p: Place) => change(path, (b) => removePlace(b, p.line, p.key), `Removed ${p.name}`);

export const setTripLeg = (path: string, p: Place, text: string) => change(path, (b) => setLeg(b, p.line, text, p.key));

/** Several legs at once (Claude's), with Undo; from the bottom up, so a leg added doesn't move the stops above. */
export function setTripLegs(path: string, legs: { p: Place; text: string }[]): boolean {
  const sorted = [...legs].sort((a, b) => b.p.line - a.p.line);
  return change(path, (b) => sorted.reduce((acc, x) => setLeg(acc, x.p.line, x.text, x.p.key), b),
    legs.length === 1 ? "Leg saved" : `${legs.length} legs saved`);
}

/** The stops a day can be ordered by (located), and where it starts (the stay that night). */
export function dayRoute(t: Trip, info: TripInfo, n: number) {
  const day = t.days.find((d) => d.n === n);
  const start = stayOn(t, dayDate(info.start, n));
  const stops = (day?.places ?? []).map((p) => ({ at: hasGeo(p) ? { lat: p.lat, lng: p.lng } : undefined, fixed: !!p.time }));
  return { day, start, stops, movable: stops.filter((s) => s.at && !s.fixed).length };
}

/** Order a day's stops the shortest way from the stay; stops with a time (or no location) keep their places. */
export function orderTripDay(path: string, n: number) {
  let msg = "";
  const done = change(path, (b, info) => {
    const t = parseTrip(b);
    const { day, start, stops } = dayRoute(t, info, n);
    if (!day) return b;
    const order = orderStops(stops, start);
    const km = (o: number[]) => pathKm(o.map((i) => stops[i].at).filter((x): x is LatLng => !!x), start);
    if (order.every((i, k) => i === k) || km(order) >= km(order.map((_, k) => k)) - 0.05) { msg = `Day ${n} is already the shortest way round`; return b; }
    msg = `Day ${n} ordered: ${kmText(km(order.map((_, k) => k)))} → ${kmText(km(order))}${start ? " from the stay" : ""}`;
    return reorderDay(b, n, order.map((i) => day.places[i].key));
  }, () => msg);
  if (!done && msg) showToast(msg);
}

// ── Days ──────────────────────────────────────────────────────

export const addTripDay = (path: string) => change(path, (b, t) => addDay(b, t.start));
export const removeTripDay = (path: string, n: number) => change(path, (b, t) => removeDay(b, n, t.start), `Removed day ${n}: its places are back in Places`);
export const nameTripDay = (path: string, n: number, title: string) => change(path, (b, t) => setDayTitle(b, n, title, t.start));

// ── Packing ───────────────────────────────────────────────────

export const addTripPacking = (path: string, items: string[]) => change(path, (b) => addPacking(b, items));
export const packTripItem = (path: string, line: number, done: boolean) => change(path, (b) => setPacked(b, line, done));
export const removeTripLine = (path: string, line: number, what: string) => change(path, (b) => removeLine(b, line), `Removed ${what}`);

// ── Bookings ──────────────────────────────────────────────────

/** Change a trip's body and its booking reminders (`alerts:` in the frontmatter) in one write. */
function changeWithAlerts(path: string, fn: (body: string, alerts: BookingAlert[]) => { body: string; alerts: BookingAlert[] }, toast?: string): boolean {
  const before = readFile(path);
  if (before == null || isSealed(before)) return false;
  const { fm, body } = splitFrontmatter(before);
  const was = alertsOf(fm);
  const r = fn(body, was);
  const lines = r.alerts.map(alertLine).sort();
  const same = lines.join("\n") === was.map(alertLine).sort().join("\n");
  if (r.body === body && same) return false;
  let next = setBody(before, r.body);
  if (!same) next = setFrontmatter(next, { alerts: lines.length ? lines : undefined });
  writeFile(path, next);
  if (toast) showToast(toast, { label: "Undo", run: () => writeFile(path, before) });
  return true;
}

/** A booking's reminder as the sheet sets it: none, or a rule (`at` for a time I chose). */
export type AlertPick = { rule: AlertRule; at?: string } | null;
const withPick = (alerts: BookingAlert[], b: BookingFields, pick: AlertPick | undefined) => {
  if (pick === undefined) return alerts;
  const rest = alerts.filter((a) => !isAlertFor(a, b));
  const a = pick && alertFor(b, pick.rule, pick.at);
  return a ? [...rest, a] : rest;
};

export const addTripBooking = (path: string, b: BookingFields, pick?: AlertPick) =>
  changeWithAlerts(path, (x, al) => ({ body: addBooking(x, b), alerts: withPick(al, b, pick) }), "Booking added");

/** Edit a booking: its reminders follow a new date or time by their rule; `pick` (when given) sets its reminder. */
export function editTripBooking(path: string, line: number, b: BookingFields, pick?: AlertPick) {
  return changeWithAlerts(path, (x, al) => {
    const was = parseTrip(x).bookings.find((k) => k.line === line);
    if (!was) return { body: x, alerts: al };
    return { body: updateBooking(x, line, b), alerts: withPick(moveAlerts(al, was, b), b, pick) };
  });
}

export function removeTripBooking(path: string, line: number) {
  return changeWithAlerts(path, (x, al) => {
    const was = parseTrip(x).bookings.find((k) => k.line === line);
    return was ? { body: removeBooking(x, line), alerts: moveAlerts(al, was) } : { body: x, alerts: al };
  }, "Booking removed");
}

/** Lock the trip (booking references are why); asks for a passphrase first on a device without one. */
export function lockTrip(path: string) {
  if (!getPassphrase()) openSheet({ kind: "private", then: path });
  else void setPrivate(path, true);
}
