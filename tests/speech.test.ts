import { describe, expect, it } from "vitest";
import { speechChunks, speechLang, speechText } from "../shared/speech.ts";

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
