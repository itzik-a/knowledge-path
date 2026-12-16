import { describe, expect, it } from "vitest";
import { RUBRICS, calibration, cleanFeedback, clipPiece, coachPrompt, modesFor, readFeedback, writeFeedback, type FeedbackFile } from "../shared/coach.ts";

describe("the coach", () => {
  it("offers the modes that fit a kind", () => {
    expect(modesFor("journal").map((m) => m.id)).toEqual(["feedback", "dig", "example"]);
    expect(modesFor("insight").map((m) => m.id)).toEqual(["feedback", "reader", "counter", "example"]);
  });
  it("puts the piece, my scores and the passage in the prompt", () => {
    const p = coachPrompt({ kind: "essay", mode: "feedback", title: "Rest", text: "Rest is a skill.", goal: "Convince a sceptic", self: { claim: 3 } });
    expect(p).toContain("<piece>\nRest is a skill.\n</piece>");
    expect(p).toContain("- claim: 3");
    expect(p).toContain("- support: ?");
    expect(p).toContain("Convince a sceptic");
    expect(coachPrompt({ kind: "journal", mode: "example", title: "", text: "a", passage: "the bit" })).toContain("<passage>\nthe bit\n</passage>");
    expect(coachPrompt({ kind: "journal", mode: "dig", title: "", text: "a" })).not.toContain("Score it");
  });
  it("cuts a long piece at a paragraph", () => {
    const long = Array.from({ length: 50 }, (_, i) => `Paragraph ${i} ${"x".repeat(100)}`).join("\n\n");
    const c = clipPiece(long, 1000);
    expect(c.cut).toBe(true);
    expect(c.text.length).toBeLessThanOrEqual(1000);
    expect(c.text.endsWith("x")).toBe(true);
    expect(clipPiece("short").cut).toBe(false);
  });
  it("cleans what comes back", () => {
    const f = cleanFeedback("essay", {
      scores: [{ id: "claim", score: 7, why: "" }, { id: "nope", score: 2, why: "" }, { id: "plain", score: 0.4, why: "" }],
      strength: " good ", priorities: Array.from({ length: 5 }, (_, i) => ({ where: `${i}`, what: "", why: "", ask: "", answer: "accept" as const })),
    });
    expect(f.scores.map((s) => [s.id, s.score])).toEqual([["claim", 4], ["plain", 1]]);
    expect(f.priorities).toHaveLength(3);
    expect(f.priorities[0].answer).toBeUndefined();
    expect(f.strength).toBe("good");
  });
  it("writes the file a round a line and reads it back", () => {
    const f: FeedbackFile = { kind: "essay", title: "Rest", rounds: [{ at: "2026-12-16T10:00", self: { claim: 4 } }, { at: "2026-12-16T11:00" }] };
    const text = writeFeedback(f);
    expect(text.split("\n")).toHaveLength(5);
    expect(readFeedback(text)).toEqual(f);
    expect(readFeedback("nope")).toBeUndefined();
  });
  it("compares my scores with the coach's", () => {
    const out = { scores: RUBRICS.essay.map((c) => ({ id: c.id, score: 2, why: "" })), strength: "", priorities: [] };
    const files: FeedbackFile[] = [{ kind: "essay", title: "", rounds: [
      { at: "a", self: { claim: 4, support: 3, order: 2, plain: 3 }, result: { mode: "feedback", out } },
      { at: "b", result: { mode: "reader", out: { understood: "", lost: [], expected: "" } } },
    ] }];
    const c = calibration(files);
    expect(c.rounds).toBe(1);
    expect(c.gap).toBe(1);
    expect(c.byCriterion.claim).toBe(2);
  });
});
