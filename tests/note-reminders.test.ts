// Reminders on notes (PLAN.md §20): reading `remind:` / `repeat:`, the repeats (month ends, leap years, summer time),
// the times in the next 14 days, and what a page with one looks like in the index.
process.env.TZ = "Asia/Jerusalem";

import { describe, expect, it } from "vitest";
import { parseDoc } from "../shared/index.ts";
import { nextRemind, noteReminders, occurrence, rang, remindersFor, remindOf, remindTimes, type NoteRemind, type ReminderInput } from "../shared/reminders.ts";
import { setFrontmatter, withUpdated } from "../shared/vault.ts";

const at = (s: string) => new Date(s).getTime(); // "2026-12-03T10:00" is local
const local = (ms: number) => { const d = new Date(ms); const p = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const href = (p: string) => `#doc/${p}`;

describe("reading a reminder", () => {
  it("a time, with or without a repeat", () => {
    expect(remindOf("note", { remind: "2026-12-08T09:00" })).toEqual({ at: "2026-12-08T09:00" });
    expect(remindOf("note", { remind: "2026-12-08 9:30", repeat: "Weekly" })).toEqual({ at: "2026-12-08T09:30", repeat: "weekly" });
    expect(remindOf("resource", { remind: "2026-12-08T09:00", repeat: "every other day" })).toEqual({ at: "2026-12-08T09:00" });
  });
  it("a date alone is 09:00; a Date from a YAML reader is taken too", () => {
    expect(remindOf("note", { remind: "2026-12-08" })).toEqual({ at: "2026-12-08T09:00" });
    expect(remindOf("note", { remind: new Date(2026, 11, 8, 18, 15) })).toEqual({ at: "2026-12-08T18:15" });
  });
  it("none on a habit (its remind is a time of day), the app's files, or nonsense", () => {
    expect(remindOf("habit", { remind: "2026-12-08T09:00" })).toBeUndefined();
    expect(remindOf("hub", { remind: "2026-12-08T09:00" })).toBeUndefined();
    expect(remindOf("note", { remind: "20:30" })).toBeUndefined();
    expect(remindOf("note", { remind: "2026-02-30T09:00" })).toBeUndefined();
    expect(remindOf("note", {})).toBeUndefined();
  });
  it("is in the index", () => {
    const d = parseDoc("Notes/Call the bank.md", "---\nremind: 2026-12-08T09:00\nrepeat: monthly\n---\nAbout the loan.\n");
    expect(d.remind).toEqual({ at: "2026-12-08T09:00", repeat: "monthly" });
    expect(parseDoc("Habits/Read.md", "---\ngoal: daily\nremind: \"20:30\"\n---\n").remind).toBeUndefined();
  });
});

describe("repeats", () => {
  it("daily and weekly keep the time of day across the change to summer time", () => {
    const daily: NoteRemind = { at: "2027-03-24T08:00", repeat: "daily" };
    expect([0, 1, 2, 3].map((n) => local(occurrence(daily, n)))).toEqual(["2027-03-24T08:00", "2027-03-25T08:00", "2027-03-26T08:00", "2027-03-27T08:00"]);
    expect(occurrence(daily, 2) - occurrence(daily, 1)).toBe(23 * 3600_000);
    expect(local(occurrence({ at: "2027-03-19T08:00", repeat: "weekly" }, 1))).toBe("2027-03-26T08:00");
  });
  it("monthly on the 31st: the last day of a shorter month, back to the 31st after", () => {
    const r: NoteRemind = { at: "2027-01-31T10:00", repeat: "monthly" };
    expect([0, 1, 2, 3, 11, 12].map((n) => local(occurrence(r, n)))).toEqual(["2027-01-31T10:00", "2027-02-28T10:00", "2027-03-31T10:00", "2027-04-30T10:00", "2027-12-31T10:00", "2028-01-31T10:00"]);
    expect(local(occurrence({ at: "2028-01-30T10:00", repeat: "monthly" }, 1))).toBe("2028-02-29T10:00");
  });
  it("yearly on 29 February: the 28th in other years", () => {
    const r: NoteRemind = { at: "2028-02-29T09:00", repeat: "yearly" };
    expect([0, 1, 4].map((n) => local(occurrence(r, n)))).toEqual(["2028-02-29T09:00", "2029-02-28T09:00", "2032-02-29T09:00"]);
  });
  it("the times in a window, starting long after the first", () => {
    const r: NoteRemind = { at: "2020-01-15T09:00", repeat: "weekly" };
    expect(remindTimes(r, at("2026-12-03T12:00"), at("2026-12-20T00:00")).map(local)).toEqual(["2026-12-09T09:00", "2026-12-16T09:00"]);
    expect(remindTimes({ at: "2019-05-31T09:00", repeat: "monthly" }, at("2026-11-30T12:00"), at("2027-01-01T00:00")).map(local)).toEqual(["2026-12-31T09:00"]);
    expect(remindTimes({ at: "2010-12-04T07:00", repeat: "yearly" }, at("2026-12-03T12:00"), at("2026-12-17T12:00")).map(local)).toEqual(["2026-12-04T07:00"]);
    expect(remindTimes({ at: "2026-12-01T08:00", repeat: "daily" }, at("2026-12-03T08:00"), at("2026-12-05T08:00")).map(local)).toEqual(["2026-12-04T08:00", "2026-12-05T08:00"]);
  });
  it("the next time; a one-time one that passed has rung", () => {
    const now = at("2026-12-03T12:00");
    expect(local(nextRemind({ at: "2026-12-01T09:00", repeat: "weekly" }, now)!)).toBe("2026-12-08T09:00");
    expect(local(nextRemind({ at: "2026-12-05T09:00" }, now)!)).toBe("2026-12-05T09:00");
    expect(nextRemind({ at: "2026-12-01T09:00" }, now)).toBeUndefined();
    expect(rang({ at: "2026-12-01T09:00" }, now)).toBe(true);
    expect(rang({ at: "2026-12-01T09:00", repeat: "daily" }, now)).toBe(false);
    expect(rang({ at: "2026-12-05T09:00" }, now)).toBe(false);
  });
});

describe("note reminders in the schedule", () => {
  const now = at("2026-12-03T12:00");
  const notes = [
    { path: "Notes/Call the bank.md", title: "Call the bank", body: "About the loan.", remind: { at: "2026-12-05T09:00" } },
    { path: "Notes/Water the plants.md", title: "Water the plants", remind: { at: "2026-11-01T18:00", repeat: "weekly" as const } },
    { path: "Notes/Passed.md", title: "Passed", remind: { at: "2026-12-01T09:00" } },
  ];
  it("each time in the next 14 days, opening the note", () => {
    const rs = noteReminders(notes, now, href);
    expect(rs.filter((r) => r.title === "Call the bank")).toEqual([{ ref: "n|Notes/Call the bank.md|2026-12-05T09:00", kind: "notes", at: at("2026-12-05T09:00"), title: "Call the bank", body: "About the loan.", open: "#doc/Notes/Call the bank.md", ttl: 12 * 3600 }]);
    expect(rs.filter((r) => r.title === "Water the plants").map((r) => local(r.at))).toEqual(["2026-12-06T18:00", "2026-12-13T18:00"]);
    expect(rs.some((r) => r.title === "Passed")).toBe(false);
  });
  it("only for a device with the kind on", () => {
    const input: ReminderInput = { now, habits: [], notes, cardDue: [], cards: { at: "09:00", min: 1 }, href };
    expect(remindersFor(input, ["notes"], false).length).toBe(3);
    expect(remindersFor(input, ["habits", "cards"], false).length).toBe(0);
  });
});

describe("in the file", () => {
  it("setting or clearing a reminder isn't an update", () => {
    const before = "---\ncreated: 2026-12-01\nupdated: 2026-12-02T10:00\n---\nText\n";
    const after = setFrontmatter(before, { remind: "2026-12-08T09:00", repeat: "weekly" });
    expect(after).toContain("remind: 2026-12-08T09:00\nrepeat: weekly");
    expect(withUpdated("Notes/A.md", before, after, "2026-12-03T12:00")).toBe(after);
    expect(withUpdated("Notes/A.md", after, setFrontmatter(after, { remind: undefined, repeat: undefined }), "2026-12-03T12:00")).not.toContain("2026-12-03T12:00");
  });
});

describe("the picker", async () => {
  const { quickPicks, remindFrom, repeatText } = await import("../src/components/NoteRemind.tsx");
  it("quick picks from the time of day", () => {
    expect(quickPicks(new Date(2026, 11, 3, 10, 20))).toEqual([ // a Thursday morning
      { label: "Later today (13:00)", at: "2026-12-03T13:00" },
      { label: "This evening (19:00)", at: "2026-12-03T19:00" },
      { label: "Tomorrow morning (09:00)", at: "2026-12-04T09:00" },
      { label: "Next Monday (09:00)", at: "2026-12-07T09:00" },
    ]);
    expect(quickPicks(new Date(2026, 11, 7, 20, 0)).map((p) => p.at)).toEqual(["2026-12-08T09:00", "2026-12-14T09:00"]); // a Monday evening
  });
  it("a one-time reminder must be ahead; a repeating one may start in the past", () => {
    const now = at("2026-12-03T12:00");
    expect(remindFrom({ date: "2026-12-03", time: "11:00", repeat: "" }, now)).toMatch(/passed/);
    expect(remindFrom({ date: "2026-12-03", time: "11:00", repeat: "weekly" }, now)).toEqual({ at: "2026-12-03T11:00", repeat: "weekly" });
    expect(remindFrom({ date: "2026-12-03", time: "13:00", repeat: "" }, now)).toEqual({ at: "2026-12-03T13:00" });
    expect(remindFrom({ date: "", time: "13:00", repeat: "" }, now)).toMatch(/Choose/);
  });
  it("says how it repeats", () => {
    expect(repeatText({ at: "2026-12-07T09:00", repeat: "weekly" })).toBe("every Monday");
    expect(repeatText({ at: "2026-12-22T09:00", repeat: "monthly" })).toBe("every month on the 22nd");
    expect(repeatText({ at: "2026-12-11T09:00", repeat: "monthly" })).toBe("every month on the 11th");
    expect(repeatText({ at: "2027-02-14T09:00", repeat: "yearly" })).toBe("every year on 14 February");
  });
});
