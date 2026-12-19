// The word drawer's pure parts (shared/translate.ts).
import { describe, expect, it } from "vitest";
import { inContextPrompt, oneWord, readTranslation, sentenceOf, translateError, translateTarget } from "../shared/translate.ts";

describe("oneWord", () => {
  it("takes one word, without the punctuation around it", () => {
    expect(oneWord("walls,")).toBe("walls");
    expect(oneWord(" “Häuser” ")).toBe("Häuser");
    expect(oneWord("don't")).toBe("don't");
    expect(oneWord("well-known")).toBe("well-known");
    expect(oneWord("הַבַּיִת")).toBe("הַבַּיִת");
    expect(oneWord("צה״ל")).toBe("צה״ל");
  });
  it("refuses more than a word, or none", () => {
    expect(oneWord("two words")).toBeNull();
    expect(oneWord("1984")).toBeNull();
    expect(oneWord("...")).toBeNull();
    expect(oneWord("a".repeat(41))).toBeNull();
  });
});

describe("sentenceOf", () => {
  const p = "The path climbs. Walking slowly is a skill, he said! Then quiet.";
  it("finds the sentence the word is in", () => {
    expect(sentenceOf(p, "skill")).toBe("Walking slowly is a skill, he said!");
    expect(sentenceOf(p, "path")).toBe("The path climbs.");
    expect(sentenceOf(p, "quiet")).toBe("Then quiet.");
  });
  it("falls back to the text, cut to the limit", () => {
    expect(sentenceOf("no ends here at all", "ends")).toBe("no ends here at all");
    expect(sentenceOf("x".repeat(50), "missing", 10)).toHaveLength(10);
  });
});

describe("translation", () => {
  it("goes into Hebrew, or into English for a Hebrew word", () => {
    expect(translateTarget("walls", "he")).toBe("he");
    expect(translateTarget("חומה", "he")).toBe("en");
    expect(translateTarget("Haus", "en")).toBe("en");
  });
  it("reads Google's answer", () => {
    expect(readTranslation({ data: { translations: [{ translatedText: "חומות &amp; &#39;גדרות&#39;", detectedSourceLanguage: "en" }] } }))
      .toEqual({ text: "חומות & 'גדרות'", from: "en" });
    expect(readTranslation({})).toBeNull();
  });
  it("says what to do about Google's errors", () => {
    expect(translateError(403, { error: { message: "Cloud Translation API has not been used in project 123 before or it is disabled." } })).toMatch(/Turn on the Cloud Translation API/);
    expect(translateError(403, { error: { message: "Requests to this API translate.googleapis.com method are blocked." } })).toMatch(/API restrictions/);
    expect(translateError(400, { error: { message: "API key not valid. Please pass a valid API key." } })).toMatch(/isn't valid/);
    expect(translateError(403, { error: { message: "Requests from referer https://x are blocked." } })).toMatch(/website/);
    expect(translateError(500, null)).toBe("Google answered 500.");
  });
  it("puts the sentence in a tag for Claude", () => {
    expect(inContextPrompt("walls", "Two walls.", "A Book")).toBe("From “A Book”.\nSentence: <sentence>Two walls.</sentence>\nWord: “walls”");
  });
});
