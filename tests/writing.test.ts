import { describe, expect, it } from "vitest";
import {
  DRILL_LESSON, LESSONS, WEEKS, countWords, courseWeek, lessonPath, missTwice, pieceOf, plusDays, weekRange, wordsByDay, writingPrefsOf,
  type WritingDoc,
} from "../shared/writing.ts";

const words = (n: number) => Array.from({ length: n }, (_, i) => `w${i}`).join(" ");
const day = (date: string, n: number): WritingDoc => ({ path: `Journal/${date.slice(0, 4)}/${date}.md`, kind: "journal", fm: {}, body: words(n), date });

describe("the course", () => {
  it("has lessons in each of its 14 weeks, with unique ids", () => {
    expect(WEEKS).toHaveLength(14);
    WEEKS.forEach((w, i) => expect(w.n).toBe(i + 1));
    for (const w of WEEKS) expect(LESSONS.filter((l) => l.week === w.n)).toHaveLength(w.n <= 10 ? 2 : 1);
    expect(new Set(LESSONS.map((l) => l.id)).size).toBe(LESSONS.length);
    expect(LESSONS.map((l) => l.n)).toEqual(LESSONS.map((_, i) => i + 1));
    expect(lessonPath(LESSONS[0])).toBe("Writing/Course/01 Writing is thinking.md");
  });
  it("sets no drill before the lesson that teaches it", () => {
    for (const w of WEEKS) for (const d of w.drills) expect(LESSONS.find((l) => l.id === DRILL_LESSON[d])!.week, `${d} in week ${w.n}`).toBeLessThanOrEqual(w.n);
  });
  it("counts weeks from the day it started", () => {
    expect(courseWeek("2026-12-17", "2026-12-16")).toBe(0);
    expect(courseWeek("2026-12-17", "2026-12-17")).toBe(1);
    expect(courseWeek("2026-12-17", "2026-12-23")).toBe(1);
    expect(courseWeek("2026-12-17", "2026-12-24")).toBe(2);
    expect(courseWeek("2026-12-17", plusDays("2026-12-17", 83))).toBe(12);
    expect(courseWeek("2026-12-17", plusDays("2026-12-17", 97))).toBe(14);
    expect(courseWeek("2026-12-17", "2028-01-01")).toBe(15);
    expect(weekRange("2026-12-17", "2026-12-25")).toEqual({ from: "2026-12-24", to: "2026-12-30" });
  });
});

describe("words", () => {
  it("counts words, not link addresses, tags or cards", () => {
    expect(countWords("Hello [[Some note|there]], see [this](https://x.com/a-b) #tag/sub and https://y.org")).toBe(5);
    expect(countWords("It's a well-known fact.\n\n## Cards\nQ::A\nMore::Text\n## After\nTwo words")).toBe(7);
    expect(countWords("```\ncode here\n```\nשלום עולם")).toBe(2);
  });
  it("adds journal days and writing pieces by day; lessons don't count", () => {
    const docs: WritingDoc[] = [
      day("2026-12-17", 120),
      { path: "Writing/Insights/A.md", kind: "note", fm: { writing: "insight" }, body: words(80), created: "2026-12-17" },
      { path: "Writing/Course/01 x.md", kind: "note", fm: { writing: "lesson" }, body: words(500), created: "2026-12-17" },
      { path: "Other.md", kind: "note", fm: {}, body: words(40), created: "2026-12-17" },
    ];
    expect(wordsByDay(docs).get("2026-12-17")).toBe(200);
  });
});

describe("never miss twice", () => {
  const days = new Set(["2026-12-10", "2026-12-11", "2026-12-13", "2026-12-14"]);
  it("knows today's state", () => {
    expect(missTwice(days, "2026-12-14").state).toBe("wrote");
    expect(missTwice(days, "2026-12-15").state).toBe("ok");
    expect(missTwice(days, "2026-12-16").state).toBe("once");
    expect(missTwice(days, "2026-12-17").state).toBe("twice");
  });
  it("one missed day keeps the run, two break it", () => {
    expect(missTwice(days, "2026-12-14").run).toBe(4);
    expect(missTwice(days, "2026-12-15").run).toBe(4);
    expect(missTwice(new Set(["2026-12-10", "2026-12-13"]), "2026-12-13").run).toBe(1);
  });
  it("days before the course aren't misses", () => {
    expect(missTwice(new Set(), "2026-12-17", "2026-12-17").state).toBe("ok");
    expect(missTwice(new Set(), "2026-12-18", "2026-12-17").state).toBe("once");
  });
});

it("reads the writing settings and pieces", () => {
  expect(writingPrefsOf({ writing: { started: "2026-12-17", thirdPerson: true, name: " Itzik ", reflect: false } }))
    .toEqual({ started: "2026-12-17", thirdPerson: true, name: "Itzik", reflect: false });
  expect(writingPrefsOf({ writing: { started: "soon" } }).started).toBeUndefined();
  expect(pieceOf({ writing: "insight" })).toBe("insight");
  expect(pieceOf({ writing: "poem" })).toBeUndefined();
});

describe("the lessons' text", async () => {
  const { readFileSync, readdirSync } = await import("node:fs");
  const { parsePageCards } = await import("../shared/cards.ts");
  const { extractLinks, extractTags } = await import("../shared/vault.ts");
  const dir = new URL("../src/writing/lessons/", import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith(".md"));
  it("has a file for every lesson, with flashcards and no live links or tags", () => {
    for (const l of LESSONS) {
      const name = `${String(l.n).padStart(2, "0")}-${l.id}.md`;
      expect(files, name).toContain(name);
      const text = readFileSync(new URL(name, dir), "utf8");
      expect(parsePageCards(text).length, name).toBeGreaterThanOrEqual(3);
      expect(text.startsWith("---"), name).toBe(false);
      expect(extractLinks(text), name).toEqual([]);
      expect(extractTags(text, {}), name).toEqual([]);
    }
    expect(files).toHaveLength(LESSONS.length);
  });
  it("knows every version of a lesson, so a copy I haven't changed gets the new text", async () => {
    const { cardKey } = await import("../shared/cards.ts");
    const hashes = JSON.parse(readFileSync(new URL("hashes.json", dir), "utf8")) as Record<string, string[]>;
    for (const l of LESSONS) {
      const now = cardKey(readFileSync(new URL(`${String(l.n).padStart(2, "0")}-${l.id}.md`, dir), "utf8"));
      expect(hashes[l.id].at(-1), `${l.id} changed: add "${now}" at the end of its list in hashes.json`).toBe(now);
    }
  });
  it("says the right number of words in its examples", () => {
    const text = (f: string) => readFileSync(new URL(f, dir), "utf8");
    const [, before, after] = /\*Before:\* "(.+?)"\s+\*After:\* "(.+?)"/s.exec(text("03-plain-words.md"))!;
    expect([countWords(before), countWords(after)]).toEqual([28, 10]);
    expect(countWords(/\*Summary:\* "(.+?)"\n/s.exec(text("08-summary.md"))![1])).toBe(74);
  });
});

describe("insight notes", async () => {
  const { insightChecks, sectionText, stageOf } = await import("../shared/writing.ts");
  it("reads a section's text", () => {
    const body = "Intro\n\n## What I understand now\n\nA lot.\n\n## Still unclear\n";
    expect(sectionText(body, "What I understand now")).toBe("A lot.");
    expect(sectionText(body, "Still unclear")).toBe("");
    expect(sectionText(body, "Missing")).toBe("");
  });
  it("checks an insight note", () => {
    const long = Array.from({ length: 120 }, () => "word").join(" ");
    const ok = (t: string, fm: Record<string, unknown>, b: string, l: number) => Object.fromEntries(insightChecks(t, fm, b, l).map((c) => [c.id, c.ok]));
    expect(ok("New insight", {}, "", 0)).toEqual({ claim: false, one: false, memory: false, example: false, body: false, links: false, understand: false, unclear: false });
    expect(ok("Rest is a skill you practise", { checks: ["one", "example"] }, `${long}\n\n## What I understand now\n\nx\n\n## Still unclear\n\ny`, 2))
      .toEqual({ claim: true, one: true, memory: false, example: true, body: true, links: true, understand: true, unclear: true });
    expect(stageOf({ stage: "budding" })).toBe("budding");
    expect(stageOf({ stage: "x" })).toBe("seedling");
  });
});

describe("progress", async () => {
  const { wordsByWeek, courseWindow } = await import("../shared/writing.ts");
  it("adds up words by course week", () => {
    const w = new Map([["2026-12-01", 100], ["2026-12-07", 50], ["2026-12-08", 30]]);
    const weeks = wordsByWeek(w, "2026-12-01", "2026-12-09", 2);
    expect(weeks).toEqual([{ from: "2026-12-01", to: "2026-12-07", words: 150 }, { from: "2026-12-08", to: "2026-12-14", words: 30 }]);
  });
  it("finds runs and double misses in the course's days", () => {
    const wrote = new Set(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-06"]);
    const win = courseWindow(wrote, "2026-12-01", "2026-12-09");
    expect(win.days).toHaveLength(98);
    expect(win.wrote).toBe(4);
    expect(win.longest).toBe(3);
    expect(win.twice).toBe(2);
    expect(win.days[9].future).toBe(true);
  });
});
