import { describe, expect, it } from "vitest";
import { coursePosition, ownWords, weekProgress } from "../shared/course.ts";
import { outlineRange, readingRange, draftWords, splitSentences } from "../shared/essay.ts";
import { allSeeds } from "../shared/seeds.ts";
import { LESSONS, plusDays, targetOf, writingPrefsOf, type WritingDoc } from "../shared/writing.ts";

const START = "2026-12-17";
const words = (n: number) => Array.from({ length: n }, (_, i) => `w${i}`).join(" ");
const day = (date: string, body: string): WritingDoc => ({ path: `Journal/${date.slice(0, 4)}/${date}.md`, kind: "journal", fm: {}, body, date });
const piece = (fm: Record<string, unknown>, body: string, created: string): WritingDoc => ({ path: `Writing/${JSON.stringify(fm)}${created}.md`, kind: "note", fm, body, created });
const lesson = (id: string): WritingDoc => piece({ writing: "lesson", lesson: id, done: START }, "", START);
const read = (weeks: number) => LESSONS.filter((l) => l.week <= weeks).map((l) => lesson(l.id));
const at = (week: number, from: string) => ({ started: START, week, weekFrom: from });

describe("the week I'm on", () => {
  it("lasts until I go on", () => {
    expect(coursePosition(at(3, "2027-01-02"), [], "2027-02-20")).toEqual({ week: 3, from: "2027-01-02" });
  });
  it("without a week kept, follows the calendar but waits at a lesson not read", () => {
    const p = { started: START };
    expect(coursePosition(p, [], "2026-12-16").week).toBe(0);
    expect(coursePosition(p, [], plusDays(START, 20))).toEqual({ week: 1, from: START });
    expect(coursePosition(p, read(2), plusDays(START, 20))).toEqual({ week: 3, from: plusDays(START, 14) });
    expect(coursePosition(p, read(2), plusDays(START, 8)).week).toBe(2);
    expect(coursePosition(p, read(14), plusDays(START, 200)).week).toBe(15);
  });
  it("reads it from the settings only with both parts", () => {
    expect(writingPrefsOf({ writing: { started: START, week: 4, weekFrom: "2027-01-07" } })).toMatchObject({ week: 4, weekFrom: "2027-01-07" });
    expect(writingPrefsOf({ writing: { started: START, week: 4 } }).week).toBeUndefined();
  });
});

describe("what counts", () => {
  const go = (docs: WritingDoc[], week: number, today = "2027-01-20", from = "2027-01-10") => weekProgress(docs, coursePosition(at(week, from), docs, today), today, allSeeds(docs), START);
  it("keeps lessons passed over, and says when the week is done", () => {
    const p = go([lesson("why-write"), ...["2027-01-10", "2027-01-11", "2027-01-12", "2027-01-13", "2027-01-15", "2027-01-19"].map((d) => day(d, words(60))), day("2027-01-16", words(10)), day("2027-01-09", words(90))], 2);
    expect(p.missed.map((l) => l.id)).toEqual(["freewrite"]);
    expect(p.goals[0].made).toBe(6);
    expect(p.ready).toBe(false);
    expect(go([...read(2), ...["2027-01-10", "2027-01-11", "2027-01-12", "2027-01-13", "2027-01-15", "2027-01-19"].map((d) => day(d, words(60)))], 2).ready).toBe(true);
  });
  it("an insight note counts once there's something of mine in it", () => {
    const blank = "> A seed of quite a few words that isn't my note yet\n\n\n\n## What I understand now\n\n## Still unclear\n";
    expect(ownWords(blank)).toBe(0);
    const p = go([piece({ writing: "insight" }, blank, "2027-01-11"), piece({ writing: "insight" }, words(60), "2027-01-12"), piece({ writing: "insight" }, words(60), "2027-01-01")], 5);
    expect(p.goals[0].made).toBe(1);
  });
  it("an empty seed or a drill just started doesn't", () => {
    const p = go([day("2027-01-12", "- #seed/curiosity \n- #seed Rest is a skill"), piece({ writing: "drill", drill: "summary" }, "## Summary\n\n", "2027-01-12")], 4);
    expect(p.goals[0].made).toBe(1);
    expect(p.drills).toEqual([{ id: "summary", done: false }]);
    expect(go([piece({ writing: "drill", drill: "summary" }, `## Summary\n\n${words(95)}`, "2027-01-12")], 4).drills[0].done).toBe(true);
  });
  it("the article goes outline, draft, rebuild, done; a blank one counts for none", () => {
    const art = (fm: Record<string, unknown>, body: string) => piece({ writing: "essay", form: "article", ...fm }, body, "2027-01-02");
    const blank = art({}, "\n\n## Outline\n\n1. \n\n## Draft\n\n");
    for (const w of [11, 12, 13, 14]) expect(go([blank], w).goals[0].made).toBe(0);
    const outline = `## Outline\n\n${Array.from({ length: 8 }, (_, i) => `${i + 1}. A claim.`).join("\n")}\n\n## Draft\n\n`;
    expect(go([art({}, outline)], 11).goals[0].made).toBe(1);
    expect(go([art({}, outline + words(700))], 12).goals[0].made).toBe(0);
    expect(go([art({}, outline + words(800))], 12).goals[0].made).toBe(1);
    expect(go([art({ rebuilt: "2027-01-12" }, "")], 13).goals[0].made).toBe(1);
    expect(go([art({ stage: "done" }, words(700))], 14).goals[0].made).toBe(1);
    // one from before the course isn't this course's
    expect(go([{ ...art({ stage: "done" }, words(700)), created: "2026-10-01" }], 14).goals[0].made).toBe(0);
  });
  it("after the course the week asks for both an insight and a mini essay, and rolls on", () => {
    const p = go([piece({ writing: "insight" }, words(60), "2027-01-19")], 15);
    expect([p.from, p.to]).toEqual(["2027-01-17", "2027-01-23"]);
    expect(p.goals.map((g) => [g.product.kind, g.made])).toEqual([["insight", 1], ["mini", 0]]);
    expect(p.ready).toBe(false);
  });
});

describe("an article's sizes", () => {
  it("go with its target", () => {
    expect(targetOf({ form: "article" })).toBe(800);
    expect(targetOf({ form: "article", target: 1500 })).toBe(1500);
    expect(outlineRange(800)).toEqual([8, 10]);
    expect(outlineRange(1200)).toEqual([10, 15]);
    expect(outlineRange(3000)).toEqual([10, 15]);
    expect(readingRange(800)).toEqual([4, 8]);
  });
  it("don't count the draft's headings", () => expect(draftWords("## Draft\n\n### A claim as heading\n\nOne two.")).toBe(2));
  it("split Hebrew sentences too", () => expect(splitSentences("הלכתי לים. היה חם! חזרתי הביתה.")).toHaveLength(3));
});
