import { describe, expect, it } from "vitest";
import { bodyBlocks, speechChunks, speechLang, speechText } from "../shared/speech.ts";

describe("speechLang", () => {
  it("reads Hebrew paragraphs as Hebrew and the rest as English", () => {
    expect(speechLang("The Stoics on control")).toBe("en");
    expect(speechLang("הסטואה ושליטה עצמית")).toBe("he");
    expect(speechLang("מה אמר Epictetus על שליטה")).toBe("he");
    expect(speechLang("Epictetus wrote about control (שליטה)")).toBe("en");
    expect(speechLang("1, 2, 3")).toBe("en");
  });
});

describe("speechText", () => {
  it("drops paragraph numbers, footnote marks and Markdown leftovers", () => {
    expect(speechText("[12] The spiritual world[^3] is **near**.")).toBe("The spiritual world is near.");
    expect(speechText("  ## A   heading  ")).toBe("A heading");
    expect(speechText("[3.1] Text")).toBe("Text");
  });
});

describe("speechChunks", () => {
  it("keeps a short paragraph whole", () => {
    expect(speechChunks("One sentence. Two.")).toEqual(["One sentence. Two."]);
    expect(speechChunks("   ")).toEqual([]);
  });
  it("packs sentences into pieces no longer than the limit", () => {
    const s = "This is a sentence that is fairly long. ".repeat(12).trim();
    const parts = speechChunks(s, 100);
    expect(parts.length).toBeGreaterThan(4);
    for (const p of parts) expect(p.length).toBeLessThanOrEqual(100);
    expect(parts.join(" ")).toBe(s);
  });
  it("splits a very long sentence at commas, then spaces", () => {
    const s = Array.from({ length: 30 }, (_, i) => `clause number ${i}`).join(", ") + ".";
    const parts = speechChunks(s, 80);
    for (const p of parts) expect(p.length).toBeLessThanOrEqual(81);
    expect(parts.join(" ").replace(/\s+/g, " ")).toBe(s);
    const words = "word ".repeat(100).trim();
    for (const p of speechChunks(words, 50)) expect(p.length).toBeLessThanOrEqual(50);
  });
  it("splits Hebrew at its sentence ends", () => {
    const s = "זה משפט ראשון. ".repeat(20).trim();
    const parts = speechChunks(s, 60);
    expect(parts.every((p) => p.length <= 60 && p.endsWith("."))).toBe(true);
  });
});

describe("bodyBlocks", () => {
  it("reads a note's text as paragraphs with their lines", () => {
    const body = [
      "# The Stoics",                       // 0
      "",                                   // 1
      "First line of a paragraph",          // 2
      "that goes on with [[Seneca|him]].",  // 3
      "",                                   // 4
      "- [ ] Read [Meditations](https://x.org) ==now==", // 5
      "  - a sub item #stoicism",           // 6
      "```js",                              // 7
      "const x = 1;",                       // 8
      "```",                                // 9
      "> [!tip] A callout title",           // 10
      "| Thing | Why |",                     // 11
      "| --- | --- |",                      // 12
      "| Sleep | rests ^p1 |",              // 13
      "%% a comment %%",                    // 14
      "What is virtue::Knowledge",          // 15
      "![[Sketch 2026.svg]]",               // 16
      "---",                                // 17
      "שלום עולם",                           // 18
    ].join("\n");
    expect(bodyBlocks(body).map((b) => [b.text, b.lines])).toEqual([
      ["The Stoics", [0, 0]],
      ["First line of a paragraph that goes on with him.", [2, 3]],
      ["Read Meditations now", [5, 5]],
      ["a sub item stoicism", [6, 6]],
      ["A callout title", [10, 10]],
      ["Thing, Why", [11, 11]],
      ["Sleep, rests", [13, 13]],
      ["What is virtue. Knowledge", [15, 15]],
      ["שלום עולם", [18, 18]],
    ]);
    expect(bodyBlocks(body).at(-1)!.lang).toBe("he");
  });
  it("leaves out a Highlights section when asked", () => {
    const body = "My notes\n\n## Highlights\n\n> A quote\n\n## After\n\nMore";
    expect(bodyBlocks(body, { skipHighlights: true }).map((b) => b.text)).toEqual(["My notes", "After", "More"]);
    expect(bodyBlocks(body).map((b) => b.text)).toEqual(["My notes", "Highlights", "A quote", "After", "More"]);
  });
});
