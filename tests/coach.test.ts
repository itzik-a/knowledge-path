import { describe, expect, it } from "vitest";
import { RUBRICS, calibration, checkEarlier, cleanFeedback, clipPiece, coachPrompt, feedbackAt, modesFor, nextDrill, pickOf, readFeedback, roundStamp, toFix, writeFeedback, type FeedbackFile } from "../shared/coach.ts";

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
  describe("from feedback to a rewrite", () => {
    const pr = (what: string, o = {}) => ({ where: "a few words", what, why: "", ask: "Which day?", ...o });
    const round = (at: string, scores: Record<string, number>, priorities: ReturnType<typeof pr>[]) => ({ at, result: { mode: "feedback" as const, out: { scores: Object.entries(scores).map(([id, score]) => ({ id, score, why: "" })), strength: "", priorities } } });
    const file: FeedbackFile = { kind: "essay", title: "Rest", rounds: [
      round("2026-12-16T10:00", { claim: 3, support: 2, order: 3, plain: 4 }, [pr("Thin example", { answer: "accept", fixed: "2026-12-17" }), pr("Too long", { answer: "decline" })]),
      round("2026-12-18T10:00", { claim: 4, support: 3, order: 2, plain: 2 }, [pr("Order", { answer: "accept" }), pr("Not answered")]),
    ] };
    it("lists what I took on, the newest first, until the coach sees it fixed", () => {
      expect(toFix(file).map((t) => t.p.what)).toEqual(["Order", "Thin example"]);
      const { file: next, earlier } = checkEarlier(file, toFix(file), [{ n: 1, fixed: true, why: " Yes. " }, { n: 2, fixed: false, why: "Only the words changed." }, { n: 9, fixed: true, why: "" }], "2026-12-20T10:00");
      expect(toFix(next).map((t) => [t.p.what, t.p.fixed, t.p.check?.why])).toEqual([["Thin example", undefined, "Only the words changed."]]);
      expect(earlier).toEqual([{ what: "Order", fixed: true, why: "Yes." }, { what: "Thin example", fixed: false, why: "Only the words changed." }]);
      expect(toFix(file)).toHaveLength(2); // the file it was given isn't changed
      expect(readFeedback(writeFeedback(next))).toEqual(JSON.parse(JSON.stringify(next)));
      expect(toFix(undefined)).toEqual([]);
    });
    it("tells two rounds in the same minute apart (PLAN.md §62)", () => {
      const now = new Date(2026, 11, 16, 10, 0, 7);
      expect(roundStamp(undefined, now)).toBe("2026-12-16T10:00:07");
      expect(roundStamp({ ...file, rounds: [{ at: "2026-12-16T10:00:07" }, { at: "2026-12-16T10:00:08" }] }, now)).toBe("2026-12-16T10:00:09");
      // rounds from before, to the minute: the feedback is found past the reader's round
      const old: FeedbackFile = { ...file, rounds: [{ at: "2026-12-16T10:00", result: { mode: "reader", out: { understood: "", lost: [], expected: "" } } }, file.rounds[0]] };
      expect(feedbackAt(old, "2026-12-16T10:00")?.priorities[0].what).toBe("Thin example");
      expect(checkEarlier(old, toFix(old), [{ n: 1, fixed: true, why: "Yes." }], "2026-12-20T10:00:00").earlier).toHaveLength(1);
      expect(feedbackAt(old, "2026-12-16T10:01")).toBeUndefined();
    });
    it("tells the next round what I took on", () => {
      const ask = (earlier?: ReturnType<typeof pr>[]) => coachPrompt({ kind: "essay", mode: "feedback", title: "", text: "t", earlier });
      expect(ask(toFix(file).map((t) => t.p as ReturnType<typeof pr>))).toContain('<earlier>\n1. "a few words": Order (asked: Which day?)\n2. ');
      expect(ask([])).not.toContain("<earlier>");
    });
    it("picks the drill for the weakest criterion of the latest feedback", () => {
      expect(nextDrill([file])).toEqual({ drill: "franklin", criterion: "Order", score: 2, title: "Rest", at: "2026-12-18T10:00" });
      expect(pickOf("essay", "", round("x", { claim: 4, support: 4, order: 4, plain: 4 }, []))).toBeUndefined();
      expect(nextDrill([])).toBeUndefined();
    });
  });
});
