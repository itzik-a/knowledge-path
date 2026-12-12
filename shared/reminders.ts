/* The reminders coming up (PLAN.md §17), worked out on the device from the vault and this device's timers; the
   push Worker only sends them. DOM- and Node-free (tests in tests/reminders.test.ts). Times are local: a day and a
   time of day become a moment with the device's own time zone, so 20:30 stays 20:30 across the change to summer time.

   Each reminder has a `ref`, a plain identity (kind, what, which day) that src/state/reminders.ts turns into the
   Worker's id with a keyed hash, so the Worker never sees a habit's name. The ref's first part ("h", "f", "fh",
   "c", "n", "t") stays readable in the id, so a device can tell timer reminders (only ever its own) from the rest.

   Reminders on notes (PLAN.md §20): `remind: 2026-12-08T09:00` and an optional `repeat:` on any page but a habit. */
import { fmtHours, parseClock, parseStamp, stampOf, stampTime, timerAim, weekOf, type Habit, type LogEntry } from "./habits.ts";
import { todayISO } from "./vault.ts";

/** How far ahead reminders are set (decided 2026-12-03: two weeks, so a device left closed keeps reminding). */
export const AHEAD_DAYS = 14;

export type ReminderKind = "fasts" | "halfway" | "habits" | "cards" | "notes" | "timers" | "badge";

export interface Reminder {
  /** plain identity, hashed into the Worker's id */
  ref: string;
  kind: ReminderKind;
  /** when, ms since 1970 */
  at: number;
  title: string;
  body?: string;
  /** the route a tap opens */
  open: string;
  /** the number for the app's icon */
  badge?: number;
  /** a timer: delivered at once even when the phone saves battery */
  urgent?: boolean;
  /** seconds the push service (and the Worker) may still deliver it late */
  ttl: number;
}

/** Flashcard reminders: once a day at `at`, when at least `min` cards are due (one choice for every device). */
export interface CardPrefs { at: string; min: number }
export const DEFAULT_CARD_PREFS: CardPrefs = { at: "09:00", min: 1 };

/** `reminders` in .hub/settings.json: { cardsAt: "09:00", cardsMin: 1 }; anything missing or wrong is the default. */
export function cardPrefs(v: unknown): CardPrefs {
  const o = v && typeof v === "object" ? v as Record<string, unknown> : {};
  const min = typeof o.cardsMin === "number" && Number.isInteger(o.cardsMin) && o.cardsMin >= 1 && o.cardsMin <= 999 ? o.cardsMin : DEFAULT_CARD_PREFS.min;
  return { at: parseClock(o.cardsAt) ?? DEFAULT_CARD_PREFS.at, min };
}

export interface HabitIn { path: string; title: string; habit: Habit; log: LogEntry[] }
export interface CookTimerIn { id: string; label: string; path: string; ends: number }
export interface SitIn { path: string; title: string; started: number; ends: number; minutes: number }

/** A page with a reminder: `title` and `body` as the notification shows them (the same on every device). */
/** `id` keeps apart reminders of one page that aren't its own `remind:` (a trip's bookings); else the path. */
export interface NoteIn { path: string; id?: string; title: string; body?: string; remind: NoteRemind }

export interface ReminderInput {
  now: number;
  habits: HabitIn[];
  /** pages with `remind:` (none given: none) */
  notes?: NoteIn[];
  /** each flashcard's due time (ms; 0 for a card never reviewed, which is always due) */
  cardDue: number[];
  cards: CardPrefs;
  /** this device's running cook timers and session: only for its own reminders */
  timers?: CookTimerIn[];
  sit?: SitIn;
  /** a vault path's route ("#doc/…") */
  href: (path: string) => string;
}

/** A local day ("2026-12-03") at a time of day ("20:30"), as ms. In the hour skipped by summer time, the next valid time. */
export function localTime(day: string, clock: string): number {
  const [y, m, d] = day.split("-").map(Number);
  const [hh, mm] = clock.split(":").map(Number);
  return new Date(y, m - 1, d, hh, mm).getTime();
}

/** The local days from today, `n` of them. */
export function daysFrom(now: number, n: number): string[] {
  const t = new Date(now);
  return Array.from({ length: n }, (_, i) => todayISO(new Date(t.getFullYear(), t.getMonth(), t.getDate() + i)));
}

const iconed = (h: Habit, title: string) => (h.icon ? `${h.icon} ${title}` : title);

/** A habit with a `remind:` time, on each day ahead it's still due: a daily one when the day isn't logged; an N-a-week one
    when that week hasn't reached N and the day isn't logged; never a "whenever" or archived habit. */
export function habitReminders(hs: HabitIn[], now: number, href: ReminderInput["href"]): Reminder[] {
  const out: Reminder[] = [];
  const days = daysFrom(now, AHEAD_DAYS);
  for (const { path, title, habit: h, log } of hs) {
    if (!h.remind || h.archived || h.goal.per === "any") continue;
    const logged = new Set(log.map((e) => e.date));
    const perWeek = new Map<string, number>();
    for (const d of logged) perWeek.set(weekOf(d), (perWeek.get(weekOf(d)) ?? 0) + 1);
    for (const day of days) {
      if (logged.has(day)) continue;
      const done = perWeek.get(weekOf(day)) ?? 0;
      if (h.goal.per === "week" && done >= h.goal.times) continue;
      const at = localTime(day, h.remind);
      if (at <= now) continue;
      out.push({
        ref: `h|${path}|${day}`, kind: "habits", at, title: iconed(h, title),
        body: h.goal.per === "week" ? `Not done yet today · ${done} of ${h.goal.times} this week` : "Not done yet today",
        open: href(path), ttl: 2 * 3600,
      });
    }
  }
  return out;
}

/** A running fast (a timed habit with a length): when it reaches it, and halfway. */
export function fastReminders(hs: HabitIn[], now: number, href: ReminderInput["href"]): Reminder[] {
  const out: Reminder[] = [];
  for (const { path, title, habit: h } of hs) {
    if (!h.timer || !h.started) continue;
    const aim = timerAim(h);
    if (!aim) continue; // open-ended
    const start = stampTime(h.started).getTime();
    const end = start + aim * 3600_000, half = start + aim * 1800_000;
    if (end > now) out.push({ ref: `f|${path}`, kind: "fasts", at: end, title: iconed(h, `${title}: ${fmtHours(aim)} reached`), body: "Tap to end it and log the hours.", open: href(path), urgent: true, ttl: 6 * 3600 });
    if (half > now) out.push({ ref: `fh|${path}`, kind: "halfway", at: half, title: iconed(h, `${title}: halfway`), body: `${fmtHours(aim / 2)} done, ${fmtHours(aim / 2)} to go.`, open: href(path), ttl: 2 * 3600 });
  }
  return out;
}

/** Flashcards: on each day ahead at the chosen time, how many cards will be due by then (as their schedules stand now),
    when that's at least the minimum. The count also goes on the app's icon. */
export function cardReminders(cardDue: number[], prefs: CardPrefs, now: number): Reminder[] {
  const out: Reminder[] = [];
  for (const day of daysFrom(now, AHEAD_DAYS)) {
    const at = localTime(day, prefs.at);
    if (at <= now) continue;
    const n = cardDue.filter((d) => d <= at).length;
    if (n < prefs.min || n === 0) continue;
    out.push({ ref: `c|${day}`, kind: "cards", at, title: "Flashcards", body: `${n} card${n === 1 ? "" : "s"} to review`, open: "#review", badge: 1, ttl: 6 * 3600 }); // the icon says "something to review", not how many
  }
  return out;
}

// ── Reminders on notes ────────────────────────────────────────

export type Repeat = "daily" | "weekly" | "monthly" | "yearly";
export const REPEATS: Repeat[] = ["daily", "weekly", "monthly", "yearly"];
/** A page's reminder: the first time ("2026-12-08T09:00", local) and how it repeats. */
export interface NoteRemind { at: string; repeat?: Repeat }

/** `remind:` / `repeat:` from a page's frontmatter. Not on a habit (its `remind:` is a time of day) nor the app's own
    files. A date alone means 09:00 that day. */
export function remindOf(kind: string, fm: Record<string, unknown>): NoteRemind | undefined {
  if (kind === "habit" || kind === "hub") return undefined;
  const v = typeof fm.remind === "string" && /^\d{4}-\d{2}-\d{2}$/.test(fm.remind.trim()) ? `${fm.remind.trim()}T09:00` : fm.remind;
  const at = parseStamp(v);
  if (!at) return undefined;
  const r = typeof fm.repeat === "string" ? fm.repeat.trim().toLowerCase() : "";
  return (REPEATS as string[]).includes(r) ? { at, repeat: r as Repeat } : { at };
}

/** The `n`th time (0 = the first): a month or year without the day uses its last day (31 → 30 April, 29 Feb → 28). */
export function occurrence(r: NoteRemind, n: number): number {
  const t = stampTime(r.at);
  const y = t.getFullYear(), m = t.getMonth(), d = t.getDate(), hh = t.getHours(), mm = t.getMinutes();
  const clamp = (yy: number, mo: number) => new Date(yy, mo, Math.min(d, new Date(yy, mo + 1, 0).getDate()), hh, mm).getTime();
  switch (r.repeat) {
    case "daily": return new Date(y, m, d + n, hh, mm).getTime();
    case "weekly": return new Date(y, m, d + 7 * n, hh, mm).getTime();
    case "monthly": return clamp(y + Math.floor((m + n) / 12), (m + n) % 12);
    case "yearly": return clamp(y + n, m);
    default: return t.getTime();
  }
}

/** A safe place to start counting: an occurrence index at or before the first one after `after`. */
function firstIndex(r: NoteRemind, after: number): number {
  const t = stampTime(r.at), a = new Date(after);
  const span = after - t.getTime();
  if (span <= 0) return 0;
  switch (r.repeat) {
    case "daily": return Math.max(0, Math.floor(span / 86_400_000) - 1);
    case "weekly": return Math.max(0, Math.floor(span / 604_800_000) - 1);
    case "monthly": return Math.max(0, (a.getFullYear() - t.getFullYear()) * 12 + a.getMonth() - t.getMonth() - 1);
    case "yearly": return Math.max(0, a.getFullYear() - t.getFullYear() - 1);
    default: return 0;
  }
}

/** Its times after `after` up to `until` (both ms). */
export function remindTimes(r: NoteRemind, after: number, until: number): number[] {
  if (!r.repeat) { const at = occurrence(r, 0); return at > after && at <= until ? [at] : []; }
  const out: number[] = [];
  for (let n = firstIndex(r, after), i = 0; i < 2000; n++, i++) {
    const at = occurrence(r, n);
    if (at > until) break;
    if (at > after) out.push(at);
  }
  return out;
}

/** The next time after `now`; none for a one-time reminder that has passed. */
export function nextRemind(r: NoteRemind, now: number): number | undefined {
  if (!r.repeat) { const at = occurrence(r, 0); return at > now ? at : undefined; }
  return remindTimes(r, now, now + 400 * 86_400_000)[0];
}

/** A one-time reminder whose time has passed: it rang, and waits on the page to be cleared. */
export const rang = (r: NoteRemind, now: number) => !r.repeat && occurrence(r, 0) <= now;

/** Each time in the next 14 days, for every page with a reminder. */
export function noteReminders(notes: NoteIn[], now: number, href: ReminderInput["href"]): Reminder[] {
  const until = now + AHEAD_DAYS * 86_400_000;
  return notes.flatMap((n) => remindTimes(n.remind, now, until).map((at) => ({
    ref: `n|${n.id ?? n.path}|${stampOf(new Date(at))}`, kind: "notes" as const, at, title: n.title,
    ...(n.body ? { body: n.body } : {}), open: href(n.path), ttl: 12 * 3600,
  })));
}

/** This device's cook timers and session ending (pushed only to this device). */
export function timerReminders(timers: CookTimerIn[], sit: SitIn | undefined, now: number, href: ReminderInput["href"]): Reminder[] {
  const out: Reminder[] = timers.filter((t) => t.ends > now).map((t) => ({
    ref: `t|cook|${t.id}`, kind: "timers", at: t.ends, title: `⏲ ${t.label}`, body: "Time's up.", open: href(t.path), urgent: true, ttl: 1800,
  }));
  if (sit && sit.ends > now) out.push({ ref: `t|sit|${sit.started}`, kind: "timers", at: sit.ends, title: `🔔 ${sit.title}: ${sit.minutes} min`, body: "The session is over; its minutes are logged when you open the app.", open: href(sit.path), urgent: true, ttl: 1800 });
  return out;
}

/** Every reminder a device wants: its kinds, and timers only when it's this device. Sorted by time. */
export function remindersFor(input: ReminderInput, kinds: Iterable<string>, self: boolean): Reminder[] {
  const k = new Set(kinds);
  const { now } = input;
  const out: Reminder[] = [];
  if (k.has("habits")) out.push(...habitReminders(input.habits, now, input.href));
  if (k.has("fasts") || k.has("halfway")) out.push(...fastReminders(input.habits, now, input.href).filter((r) => k.has(r.kind)));
  if (k.has("cards")) {
    const cards = cardReminders(input.cardDue, input.cards, now);
    out.push(...(k.has("badge") ? cards : cards.map(({ badge: _, ...r }) => r)));
  }
  if (k.has("notes")) out.push(...noteReminders(input.notes ?? [], now, input.href));
  if (self && k.has("timers")) out.push(...timerReminders(input.timers ?? [], input.sit, now, input.href));
  return out.sort((a, b) => a.at - b.at || a.ref.localeCompare(b.ref));
}

/** The visible start of an id (before the hash): "t" for timers. */
export const refPrefix = (ref: string) => ref.slice(0, ref.indexOf("|"));
/** What changes a reminder's text, time or behaviour: hashed (with the app's key) so an unchanged one isn't sent again. */
export const contentOf = (r: Reminder, device: string) => JSON.stringify([device, r.at, r.title, r.body ?? "", r.open, r.badge ?? null, !!r.urgent, r.ttl]);
