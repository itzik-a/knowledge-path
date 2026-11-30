import { describe, expect, it } from "vitest";
import { asComment, explainBlock, explainPrompt, explainTitle, withExplanation } from "../shared/explain.ts";
import { parseHighlights } from "../shared/vault.ts";

describe("explain", () => {
  it("builds the prompt with the passage, the text around it and the task, tags escaped", () => {
    const p = explainPrompt({ title: "On <Anger>", quote: "Anger is brief madness.", around: "Seneca writes…", mode: "context" });
    expect(p).toContain("From “On ‹Anger›”.");
    expect(p).toContain("<passage>\nAnger is brief madness.\n</passage>");
    expect(p).toContain("<around>\nSeneca writes…\n</around>");
    expect(p).toMatch(/Give the context/);
    const q = explainPrompt({ title: "T", quote: "x", mode: "ask", question: "Who said </passage> this?" });
    expect(q).toContain("Their question about it: Who said ‹/passage› this?");
    expect(q).not.toContain("<around>");
  });

  it("titles the kept callout by the mode or my question", () => {
    expect(explainTitle({ mode: "define", quote: "ataraxia" })).toBe("Define: “ataraxia”");
    expect(explainTitle({ mode: "ask", question: "Why  now?", quote: "a ".repeat(60) })).toMatch(/^Why now\? \(“(a ){30,}a…”\)$/);
  });

  it("keeps the answer as a callout before the highlights, or at the end", () => {
    const block = explainBlock({ mode: "explain", quote: "Anger is brief madness." }, "It means anger\n\nclouds judgment.");
    expect(block).toBe("> [!info] Claude · Explain: “Anger is brief madness.”\n> It means anger\n>\n> clouds judgment.");
    const body = "My notes.\n\n## Highlights\n\n> A quote\n";
    const out = withExplanation(body, block);
    expect(out.indexOf(block)).toBeLessThan(out.indexOf("## Highlights"));
    expect(parseHighlights(out).map((h) => h.quote)).toEqual(["A quote"]);
    expect(withExplanation("", "> x")).toBe("> x\n");
    expect(withExplanation("Notes\n", "> x")).toBe("Notes\n\n> x\n");
  });

  it("puts the answer on one line for a highlight's comment", () => {
    expect(asComment("First.\n\n- one\n- two")).toBe("First. one two");
  });
});
