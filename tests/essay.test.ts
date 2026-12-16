import { describe, expect, it } from "vitest";
import { diffCounts, draftOf, draftWords, essayId, essayStageOf, reverseOutline, snapPath, snapStamp, stagePatch, wordDiff } from "../shared/essay.ts";

describe("essays", () => {
  it("reads the stage and stamps drafted / finished", () => {
    expect(essayStageOf({})).toBe("question");
    expect(stagePatch({}, "draft", "2026-12-16")).toEqual({ stage: "draft", finished: undefined });
    expect(stagePatch({}, "revise", "2026-12-16")).toEqual({ stage: "revise", drafted: "2026-12-16", finished: undefined });
    expect(stagePatch({ drafted: "2026-12-01" }, "done", "2026-12-16")).toEqual({ stage: "done", finished: "2026-12-16" });
    expect(stagePatch({ drafted: "2026-12-01", finished: "2026-12-10" }, "done", "2026-12-16").finished).toBe("2026-12-10");
  });
  it("finds the draft", () => {
    expect(draftOf("## Outline\n\n1. a\n\n## Draft\n\nThe text here.\n\n## Old draft\n\nold")).toBe("The text here.");
    expect(draftOf("Para one.\n\n## Old draft\n\nold words")).toBe("Para one.");
    expect(draftWords("One two three.")).toBe(3);
  });
  it("makes a reverse outline", () => {
    const o = reverseOutline("# Title\n\nFirst point. More on it.\n\n- a list item? Yes\n\n---\n\nNo full stop here");
    expect(o.map((x) => x.first)).toEqual(["First point.", "a list item?", "No full stop here"]);
    expect(o[0].words).toBe(5);
  });
  it("compares word by word", () => {
    const d = wordDiff("The cat sat on the mat.", "The black cat sat on a mat.");
    expect(d.map((p) => p.kind + ":" + p.text).join("|")).toContain("add:black ");
    expect(diffCounts(d)).toEqual({ added: 2, removed: 1 });
    expect(wordDiff("same", "same")).toEqual([{ kind: "same", text: "same" }]);
  });
  it("names snapshots", () => {
    const p = snapPath("ab12cd34", "2026-12-16T14:30:05");
    expect(p).toBe(".hub/writing/drafts/ab12cd34/2026-12-16T14-30-05.md");
    expect(snapStamp(p)).toBe("2026-12-16T14:30:05");
    expect(essayId({ id: "ab12cd34" })).toBe("ab12cd34");
    expect(essayId({ id: "../x" })).toBeUndefined();
  });
});

describe("articles", async () => {
  const { draftParagraphs, outlineItems, rebuildBody, replaceParagraph, restedDays, splitSentences } = await import("../shared/essay.ts");
  const body = "Why rest?\n\n## Outline\n\n1. Rest is work.\n2. \n3. It can be learnt.\n\n## Draft\n\nFirst para. Second sentence!\n\nAnother “Quoted” one. 3 ways.\n";
  it("reads the outline and paragraphs", () => {
    expect(outlineItems(body)).toEqual(["Rest is work.", "It can be learnt."]);
    expect(draftParagraphs(body)).toEqual(["First para. Second sentence!", "Another “Quoted” one. 3 ways."]);
    expect(splitSentences("One. Two? “Three.” 4 four. e.g. lower")).toEqual(["One.", "Two?", "“Three.”", "4 four. e.g. lower"]);
  });
  it("replaces a paragraph and counts rest", () => {
    expect(replaceParagraph(body, "First para. Second sentence!", "New.")).toContain("## Draft\n\nNew.\n\nAnother");
    expect(replaceParagraph(body, "gone", "x")).toBeNull();
    expect(restedDays({ drafted: "2026-12-10" }, "2026-12-16")).toBe(6);
    expect(restedDays({}, "2026-12-16")).toBeUndefined();
  });
  it("rebuilds from memory", () => {
    const r = rebuildBody(body);
    expect(r.startsWith("Why rest?\n\n## Outline\n\n1. \n\n## Draft\n\n")).toBe(true);
    expect(r).toContain("## Old draft\n\n### Old outline\n\n1. Rest is work.");
    expect(r).toContain("First para. Second sentence!");
    expect(rebuildBody(r).match(/## Old draft/g)).toHaveLength(1);
  });
});
