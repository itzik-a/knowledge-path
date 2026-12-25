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
  const { draftParagraphs, outlineItems, outlineLines, rebuildBody, reorderDraft, replaceParagraph, unclearQuestions, restedDays, splitSentences } = await import("../shared/essay.ts");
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
  it("rebuilds with the outline written from memory: a heading per sentence", () => {
    const r = rebuildBody(body, outlineLines("1. Rest is learnt.\n- So practise it\n\n"));
    expect(outlineItems(r)).toEqual(["Rest is learnt.", "So practise it"]);
    expect(r).toContain("## Draft\n\n### Rest is learnt.\n\n\n### So practise it\n");
    expect(draftWords(r)).toBe(0);
    expect(r).toContain("## Old draft\n\n### Old outline\n\n1. Rest is work.");
  });
  it("puts the draft in a new order, headings with their paragraphs", () => {
    const b = "Intro.\n\n## Outline\n\n1. x\n\n## Draft\n\nOne.\n\n### Two's\n\nTwo.\n\nThree.\n\n## Old draft\n\nOne.\n";
    expect(reorderDraft(b, [2, 1, 0])).toBe("Intro.\n\n## Outline\n\n1. x\n\n## Draft\n\nThree.\n\n### Two's\n\nTwo.\n\nOne.\n\n## Old draft\n\nOne.\n");
    expect(draftParagraphs(reorderDraft("A.\n\nB.\n", [1, 0])!)).toEqual(["B.", "A."]);
    expect(reorderDraft(b, [0, 1])).toBeNull();
    expect(reorderDraft(b, [0, 0, 1])).toBeNull();
  });
  it("finds an insight's open questions", () => {
    expect(unclearQuestions("x\n\n## Still unclear\n\n- Is it true of [[Naps|naps]]?\n- What about *children*?\n")).toEqual(["Is it true of naps?", "What about children?"]);
    expect(unclearQuestions("## Still unclear\n\nIs it a skill? Can it be taught?")).toEqual(["Is it a skill?", "Can it be taught?"]);
    expect(unclearQuestions("## Still unclear\n")).toEqual([]);
  });
});
