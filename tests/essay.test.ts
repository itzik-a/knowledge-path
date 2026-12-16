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
