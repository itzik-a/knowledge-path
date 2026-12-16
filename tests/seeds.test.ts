import { describe, expect, it } from "vitest";
import { allSeeds, droppedLine, findSeedLine, grownLine, isOpenSeed, seedOfLine, seedTitle, seedsBetween, seedsIn } from "../shared/seeds.ts";

const doc = (path: string, body: string, extra: Record<string, unknown> = {}) => ({ path, kind: "journal", fm: {}, body, ...extra });

describe("seeds", () => {
  it("reads a seed line, its trigger, arrow and dropped state", () => {
    expect(seedOfLine("- #seed/contradiction Rest made me *more* tired")).toMatchObject({ text: "Rest made me *more* tired", trigger: "contradiction", dropped: false });
    expect(seedOfLine("Quiet mornings matter #seed")).toMatchObject({ text: "Quiet mornings matter", trigger: undefined });
    expect(seedOfLine("- #seed Walks fix moods → [[Walking resets attention]]")).toMatchObject({ text: "Walks fix moods", grown: "Walking resets attention" });
    expect(seedOfLine("- #seed/dropped nothing here")?.dropped).toBe(true);
    expect(seedOfLine("- #seedling is not a seed")).toBeNull();
    expect(seedOfLine("a `#seed` in code")).toBeNull();
  });
  it("finds seeds in files, not in lessons or code blocks", () => {
    const body = "Morning.\n\n- #seed/curiosity Why do I procrastinate on easy things?\n\n```\n#seed no\n```\n- #seed another";
    const s = seedsIn(doc("Journal/2026/2026-12-14.md", body, { date: "2026-12-14" }));
    expect(s.map((x) => [x.line, x.trigger, x.date])).toEqual([[2, "curiosity", "2026-12-14"], [7, undefined, "2026-12-14"]]);
    expect(seedsIn({ path: "Writing/Course/07 Seeds.md", kind: "note", fm: { writing: "lesson" }, body: "- #seed x" })).toEqual([]);
  });
  it("sorts newest first and counts a week's", () => {
    const seeds = allSeeds([doc("a.md", "- #seed a", { date: "2026-12-01" }), doc("b.md", "- #seed b\n- #seed/dropped c", { date: "2026-12-10" })]);
    expect(seeds.map((s) => s.text)).toEqual(["b", "c", "a"]);
    expect(seeds.filter(isOpenSeed).map((s) => s.text)).toEqual(["b", "a"]);
    expect(seedsBetween(seeds, "2026-12-08", "2026-12-14")).toBe(2);
  });
  it("changes a seed's line", () => {
    expect(droppedLine("- #seed/curiosity x #seed")).toBe("- #seed/dropped x #seed");
    expect(grownLine("- #seed x  ", "X is true")).toBe("- #seed x → [[X is true]]");
    expect(grownLine("- #seed x → [[Old]]", "New")).toBe("- #seed x → [[New]]");
    expect(findSeedLine(["a", "- #seed x", "b"], { line: 0, raw: "- #seed x" })).toBe(1);
    expect(findSeedLine(["a"], { line: 0, raw: "gone" })).toBe(-1);
  });
  it("makes a title from a seed", () => {
    expect(seedTitle("rest made me more tired. Odd.")).toBe("Rest made me more tired");
    expect(seedTitle("what is #1: a/b?")).toBe("What is 1 a b");
    expect(seedTitle("")).toBe("New insight");
  });
});
