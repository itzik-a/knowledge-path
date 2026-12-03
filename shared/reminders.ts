/* The reminders coming up (PLAN.md §17), worked out on the device from the vault and this device's timers; the
   push Worker only sends them. DOM- and Node-free (tests in tests/reminders.test.ts). Times are local: a day and a
   time of day become a moment with the device's own time zone, so 20:30 stays 20:30 across the change to summer time.

   Each reminder has a `ref`, a plain identity (kind, what, which day) that src/state/reminders.ts turns into the
   Worker's id with a keyed hash, so the Worker never sees a habit's name. The ref's first part ("h", "f", "fh",
   "c", "t") stays readable in the id, so a device can tell timer reminders (only ever its own) from the rest. */
import { fmtHours, parseClock, stampTime, timerAim, weekOf, type Habit, type LogEntry } from "./habits.ts";
import { todayISO } from "./vault.ts";

/** How far ahead reminders are set (decided 2026-12-03: two weeks, so a device left closed keeps reminding). */
export const AHEAD_DAYS = 14;

export type ReminderKind = "fasts" | "halfway" | "habits" | "cards" | "timers" | "badge";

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

export interface ReminderInput {
  now: number;
  habits: HabitIn[];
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
    out.push({ ref: `c|${day}`, kind: "cards", at, title: "Flashcards", body: `${n} card${n === 1 ? "" : "s"} to review`, open: "#review", badge: n, ttl: 6 * 3600 });
  }
  return out;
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
  if (self && k.has("timers")) out.push(...timerReminders(input.timers ?? [], input.sit, now, input.href));
  return out.sort((a, b) => a.at - b.at || a.ref.localeCompare(b.ref));
}

/** The visible start of an id (before the hash): "t" for timers. */
export const refPrefix = (ref: string) => ref.slice(0, ref.indexOf("|"));
/** What changes a reminder's text, time or behaviour: hashed (with the app's key) so an unchanged one isn't sent again. */
export const contentOf = (r: Reminder, device: string) => JSON.stringify([device, r.at, r.title, r.body ?? "", r.open, r.badge ?? null, !!r.urgent, r.ttl]);
