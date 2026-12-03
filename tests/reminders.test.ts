// Local times are Israel's (summer time starts on the Friday before the last Sunday of March, at 02:00).
process.env.TZ = "Asia/Jerusalem";

import { describe, expect, it } from "vitest";
import { habitOf, type LogEntry } from "../shared/habits.ts";
import { AHEAD_DAYS, cardPrefs, cardReminders, daysFrom, fastReminders, habitReminders, localTime, refPrefix, remindersFor, timerReminders, type HabitIn, type ReminderInput } from "../shared/reminders.ts";

const at = (s: string) => new Date(s).getTime(); // "2026-12-03T10:00" is local
const href = (p: string) => `#doc/${p}`;
const log = (...days: string[]): LogEntry[] => days.map((date, line) => ({ date, line }));
const habit = (fm: Record<string, unknown>, ...days: string[]): HabitIn => ({ path: "Habits/Meditate.md", title: "Meditate", habit: habitOf(fm), log: log(...days) });

describe("local times", () => {
  it("keeps 20:30 at 20:30 across the change to summer time", () => {
    const a = localTime("2027-03-25", "20:30"), b = localTime("2027-03-26", "20:30");
    expect(b - a).toBe(23 * 3600_000);
    expect(new Date(b).getHours()).toBe(20);
    expect(new Date(b).getMinutes()).toBe(30);
  });
  it("lists local days, also across the change", () => {
    expect(daysFrom(at("2027-03-25T23:30"), 3)).toEqual(["2027-03-25", "2027-03-26", "2027-03-27"]);
    expect(daysFrom(at("2026-12-31T12:00"), 2)).toEqual(["2026-12-31", "2027-01-01"]);
  });
  it("reads the remind time", () => {
    expect(habitOf({ remind: "20:30" }).remind).toBe("20:30");
    expect(habitOf({ remind: "8:05" }).remind).toBe("08:05");
    expect(habitOf({ remind: "25:00" }).remind).toBeUndefined();
    expect(habitOf({ remind: 1230 }).remind).toBeUndefined();
  });
});

describe("habit reminders", () => {
  const now = at("2026-12-03T10:00");
  it("a daily habit: every day ahead not logged, at its time", () => {
    const r = habitReminders([habit({ remind: "20:30" })], now, href);
    expect(r).toHaveLength(AHEAD_DAYS);
    expect(new Date(r[0].at).toString()).toMatch(/Dec 03 2026 20:30/);
    expect(r[0]).toMatchObject({ kind: "habits", title: "Meditate", body: "Not done yet today", open: "#doc/Habits/Meditate.md", ref: "h|Habits/Meditate.md|2026-12-03" });
  });
  it("not on a day already logged, nor once the time has passed", () => {
    expect(habitReminders([habit({ remind: "20:30" }, "2026-12-03")], now, href)[0].ref).toBe("h|Habits/Meditate.md|2026-12-04");
    expect(habitReminders([habit({ remind: "08:00" })], now, href)[0].ref).toBe("h|Habits/Meditate.md|2026-12-04");
  });
  it("an N-a-week habit: not for the rest of a week that reached N", () => {
    // Thursday 3 Dec; the week (Mon 30 Nov) already has 3
    const r = habitReminders([habit({ remind: "20:30", goal: "3/week", icon: "🏃" }, "2026-11-30", "2026-12-01", "2026-12-02")], now, href);
    expect(r[0].ref).toBe("h|Habits/Meditate.md|2026-12-07");
    expect(r[0].title).toBe("🏃 Meditate");
    expect(r[0].body).toBe("Not done yet today · 0 of 3 this week");
    const short = habitReminders([habit({ remind: "20:30", goal: "3/week" }, "2026-11-30")], now, href);
    expect(short[0]).toMatchObject({ ref: "h|Habits/Meditate.md|2026-12-03", body: "Not done yet today · 1 of 3 this week" });
  });
  it("never for whenever, archived or a habit without a time", () => {
    expect(habitReminders([habit({ remind: "20:30", goal: "whenever" }), habit({ remind: "20:30", archived: true }), habit({})], now, href)).toEqual([]);
  });
});

describe("fast reminders", () => {
  const fast = (fm: Record<string, unknown>) => ({ path: "Habits/Fast.md", title: "Fast", habit: habitOf({ timer: true, unit: "h", target: 16, icon: "🍽", ...fm }), log: [] });
  it("at the length chosen, and halfway", () => {
    const r = fastReminders([fast({ started: "2026-12-03T08:00", length: 18 })], at("2026-12-03T10:00"), href);
    expect(r.map((x) => [x.kind, new Date(x.at).toString().slice(4, 21)])).toEqual([["fasts", "Dec 04 2026 02:00"], ["halfway", "Dec 03 2026 17:00"]]);
    expect(r[0]).toMatchObject({ title: "🍽 Fast: 18 h reached", urgent: true, ref: "f|Habits/Fast.md" });
    expect(r[1].body).toBe("9 h done, 9 h to go.");
  });
  it("the habit's target without a length; none open-ended, none once passed", () => {
    expect(fastReminders([fast({ started: "2026-12-03T08:00" })], at("2026-12-03T10:00"), href)[0].at).toBe(at("2026-12-04T00:00"));
    expect(fastReminders([fast({ started: "2026-12-03T08:00", length: 0 })], at("2026-12-03T10:00"), href)).toEqual([]);
    expect(fastReminders([fast({ started: "2026-12-03T08:00" })], at("2026-12-03T17:00"), href).map((x) => x.kind)).toEqual(["fasts"]);
    expect(fastReminders([fast({})], at("2026-12-03T10:00"), href)).toEqual([]);
  });
});

describe("flashcard reminders", () => {
  const now = at("2026-12-03T10:00");
  it("each day at the time, counting what will be due by then", () => {
    const dues = [0, at("2026-12-03T12:00"), at("2026-12-04T08:00"), at("2026-12-20T08:00")];
    const r = cardReminders(dues, { at: "09:00", min: 1 }, now);
    // today's 09:00 has passed
    expect(r[0]).toMatchObject({ ref: "c|2026-12-04", body: "3 cards to review", badge: 1, open: "#review" });
    expect(r).toHaveLength(AHEAD_DAYS - 1);
    expect(r.at(-1)!.badge).toBe(1); // a 1, not the count (the 20th is beyond two weeks)
  });
  it("only when at least the minimum are due", () => {
    expect(cardReminders([0], { at: "09:00", min: 2 }, now)).toEqual([]);
    expect(cardReminders([], { at: "09:00", min: 1 }, now)).toEqual([]);
    expect(cardReminders([0], { at: "18:00", min: 1 }, now)[0]).toMatchObject({ ref: "c|2026-12-03", body: "1 card to review" });
  });
  it("reads the settings, falling back to 09:00 and 1", () => {
    expect(cardPrefs(undefined)).toEqual({ at: "09:00", min: 1 });
    expect(cardPrefs({ cardsAt: "7:30", cardsMin: 10 })).toEqual({ at: "07:30", min: 10 });
    expect(cardPrefs({ cardsAt: "nope", cardsMin: 0 })).toEqual({ at: "09:00", min: 1 });
  });
});

describe("timer reminders", () => {
  const now = at("2026-12-03T10:00");
  it("cook timers and a session, urgent", () => {
    const r = timerReminders([{ id: "a1", label: "Simmer · 15 min", path: "Recipes/Soup.md", ends: now + 900_000 }, { id: "old", label: "x", path: "y", ends: now - 1 }],
      { path: "Habits/Meditate.md", title: "Meditate", started: now - 60_000, ends: now + 1_200_000, minutes: 20 }, now, href);
    expect(r.map((x) => x.ref)).toEqual(["t|cook|a1", `t|sit|${now - 60_000}`]);
    expect(r.every((x) => x.urgent && x.kind === "timers")).toBe(true);
    expect(refPrefix(r[0].ref)).toBe("t");
  });
});

describe("remindersFor", () => {
  const now = at("2026-12-03T10:00");
  const input: ReminderInput = {
    now, href, cards: { at: "09:00", min: 1 }, cardDue: [0],
    habits: [habit({ remind: "20:30" }), { path: "Habits/Fast.md", title: "Fast", habit: habitOf({ timer: true, unit: "h", target: 16, started: "2026-12-03T08:00" }), log: [] }],
    timers: [{ id: "a1", label: "Simmer", path: "Recipes/Soup.md", ends: now + 60_000 }],
  };
  it("gives a device the kinds it chose, timers only to this device, sorted by time", () => {
    const all = remindersFor(input, ["fasts", "halfway", "habits", "cards", "timers", "badge"], true);
    expect(all[0].ref).toBe("t|cook|a1");
    expect(all.map((r) => r.at)).toEqual([...all.map((r) => r.at)].sort((a, b) => a - b));
    const kinds = (rs: { kind: string }[]) => [...new Set(rs.map((r) => r.kind))].sort();
    expect(kinds(all)).toEqual(["cards", "fasts", "habits", "halfway", "timers"]);
    expect(kinds(remindersFor(input, ["fasts", "timers"], false))).toEqual(["fasts"]);
    expect(remindersFor(input, ["cards"], true).every((r) => r.badge === undefined)).toBe(true);
    expect(remindersFor(input, ["cards", "badge"], true)[0].badge).toBe(1);
  });
});
