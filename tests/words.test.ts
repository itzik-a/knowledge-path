import { describe, expect, it } from "vitest";
import {
  byLanguage, claudeBack, wordsPrompt, langOf, lookupWorthy, plainText, readWiktionary, senseBack, wordCardLine, wordFront, wordQuery, wordsTitle,
} from "../shared/words.ts";

// trimmed from Wiktionary's real answers (2026-12-11)
const KOTA = {
  pl: [{ partOfSpeech: "Noun", language: "Polish", definitions: [{ definition: "<span class=\"form-of-definition use-with-mention\"><span class=\"inflection-of-conjoined\"><a rel=\"mw:WikiLink\" href=\"/wiki/Appendix:Glossary#genitive_case\" title=\"Appendix:Glossary\">genitive</a><span class=\"inflection-of-sep\">/</span><a rel=\"mw:WikiLink\" href=\"/wiki/Appendix:Glossary#accusative_case\" title=\"Appendix:Glossary\">accusative</a></span> <a rel=\"mw:WikiLink\" href=\"/wiki/Appendix:Glossary#singular_number\" title=\"Appendix:Glossary\">singular</a> of <span class=\"form-of-definition-link\"><i class=\"Latn mention\" lang=\"pl\"><a rel=\"mw:WikiLink\" href=\"/wiki/kot#Polish\" title=\"kot\">kot</a></i></span></span>" }] }],
};
const GATO = {
  en: [{ partOfSpeech: "Noun", language: "English", definitions: [{ definition: "<span class=\"usage-label-sense\"></span> <a href=\"/wiki/cat\" title=\"cat\">cat</a>, <a href=\"/wiki/kitty\">kitty</a>" }] }],
  other: [{ partOfSpeech: "Noun", language: "Haitian Creole", definitions: [{ definition: "<a href=\"/wiki/cake\">cake</a>", parsedExamples: [{ example: "Map manje yon <b>gato</b>.", translation: "I am eating a <b>cake</b>." }] }] }],
  pt: [
    { partOfSpeech: "Noun", language: "Portuguese", definitions: [{ definition: "<a href=\"/wiki/cat\">cat</a> (<a href=\"/wiki/domestic_cat\">domestic cat</a>: <span class=\"biota\"><a><i>Felis silvestris catus</i></a></span>)" }] },
    { partOfSpeech: "Adjective", language: "Portuguese", definitions: [{ definition: "<span class=\"usage-label-sense\"></span> physically attractive", parsedExamples: [{ example: "Ela é muito <b>gata</b>.", translation: "She is very <b>beautiful</b>." }] }] },
  ],
  es: [{ partOfSpeech: "Noun", language: "Spanish", definitions: [{ definition: "<a href=\"/wiki/cat\">cat</a> <span class=\"mention-gloss-paren\">(</span><span class=\"mention-gloss\">unspecified gender</span><span class=\"mention-gloss-paren\">)</span>\n\n<span class=\"mw-empty-elt\"><link rel=\"mw:PageProp/Category\" href=\"./Category:es:Cats\"></span>" }] }],
};
const NEKO = {
  ja: [{ partOfSpeech: "Noun", language: "Japanese", definitions: [{
    definition: "<style data-mw-deduplicate=\"x\">.mw-parser-output .defdate{font-size:smaller}</style> a <a href=\"/wiki/cat\">cat</a>",
    parsedExamples: [{ example: "<span lang=\"ja\"><b><ruby>猫<rp>(</rp><rt>ねこ</rt><rp>)</rp></ruby></b>が二匹いる。</span>", translation: "There are two cats." }],
  }] }],
};

describe("wordQuery", () => {
  it("reads the verbs", () => {
    expect(wordQuery("def kot")).toEqual({ word: "kot" });
    expect(wordQuery("define serendipity")).toEqual({ word: "serendipity" });
    expect(wordQuery("tr kot")).toEqual({ word: "kot", tr: true });
    expect(wordQuery("translate γάτα")).toEqual({ word: "γάτα", tr: true });
  });
  it("takes a language after the word", () => {
    expect(wordQuery("def gato pt")).toEqual({ word: "gato", lang: "pt" });
    expect(wordQuery("def kot in polish")).toEqual({ word: "kot", lang: "pl" });
    expect(wordQuery("tr cat to greek")).toEqual({ word: "cat", to: "el", tr: true });
    expect(wordQuery("tr cat into Japanese")).toEqual({ word: "cat", to: "ja", tr: true });
    // after "tr", a bare language is where to translate to
    expect(wordQuery("tr cat pl")).toEqual({ word: "cat", to: "pl", tr: true });
  });
  it("keeps phrases and leaves other words alone", () => {
    expect(wordQuery("def come in")).toEqual({ word: "come in" });
    expect(wordQuery("def good morning")).toEqual({ word: "good morning" });
    expect(wordQuery("def “saudade”?")).toEqual({ word: "saudade" });
  });
  it("is nothing for other text", () => {
    expect(wordQuery("kot")).toBeNull();
    expect(wordQuery("def")).toBeNull();
    expect(wordQuery("defeat the boss")).toBeNull();
    expect(wordQuery("buy milk")).toBeNull();
  });
});

describe("langOf and lookupWorthy", () => {
  it("names languages by code or name", () => {
    expect(langOf("PL")?.code).toBe("pl");
    expect(langOf("greek")?.code).toBe("el");
    expect(langOf("in")).toBeUndefined();
  });
  it("offers a look-up for one or two words of letters", () => {
    expect(lookupWorthy("kot")).toBe(true);
    expect(lookupWorthy("γάτα")).toBe(true);
    expect(lookupWorthy("كتاب")).toBe(true);
    expect(lookupWorthy("guten Tag")).toBe(true);
    expect(lookupWorthy("three words here")).toBe(false);
    expect(lookupWorthy("2 eggs")).toBe(false);
    expect(lookupWorthy("https://x.com")).toBe(false);
  });
});

describe("readWiktionary", () => {
  it("reads a form of another word", () => {
    const [e] = readWiktionary(KOTA);
    expect(e).toMatchObject({ code: "pl", lang: "Polish", pos: "Noun" });
    expect(e.senses[0]).toMatchObject({ text: "genitive/accusative singular of kot", of: "kot" });
  });
  it("cleans the HTML and keeps examples", () => {
    const es = readWiktionary(GATO);
    const pt = es.filter((e) => e.code === "pt");
    expect(pt[0].senses[0].text).toBe("cat (domestic cat: Felis silvestris catus)");
    expect(pt[1].senses[0]).toEqual({ text: "physically attractive", of: undefined, example: { text: "Ela é muito gata.", translation: "She is very beautiful." } });
    expect(es.find((e) => e.code === "es")!.senses[0].text).toBe("cat (unspecified gender)");
    expect(es.find((e) => e.lang === "Haitian Creole")!.code).toBe("Haitian Creole");
  });
  it("drops styles and ruby readings", () => {
    const [e] = readWiktionary(NEKO);
    expect(e.senses[0].text).toBe("a cat");
    expect(e.senses[0].example).toEqual({ text: "猫が二匹いる。", translation: "There are two cats." });
  });
  it("is nothing for junk", () => {
    expect(readWiktionary(null)).toEqual([]);
    expect(readWiktionary({ title: "Not found." })).toEqual([]);
  });
  it("decodes entities", () => {
    expect(plainText("a &amp; b&nbsp;&#233;&#x3b1;")).toBe("a & b éα");
  });
});

describe("byLanguage", () => {
  it("puts my languages first in my order, the asked one before all", () => {
    const es = readWiktionary(GATO);
    expect(byLanguage(es, ["pt", "es", "en"]).map((g) => g.code)).toEqual(["pt", "es", "en", "Haitian Creole"]);
    expect(byLanguage(es, ["pt", "es", "en"], "es").map((g) => g.code)).toEqual(["es", "pt", "en", "Haitian Creole"]);
    const pt = byLanguage(es, ["pt"])[0];
    expect(pt.entries.length).toBe(2);
    expect(pt.mine).toBe(true);
  });
});

describe("cards", () => {
  it("makes the line", () => {
    expect(wordCardLine(wordFront("kot", "pl", "Noun"), "cat")).toBe("kot (Polish, noun)::cat");
    expect(wordCardLine("a::b\nc", "x  ::  y")).toBe("a:b c::x : y");
  });
  it("adds a short example", () => {
    expect(senseBack({ text: "physically attractive", example: { text: "Ela é muito gata.", translation: "She is very beautiful." } }))
      .toBe("physically attractive — Ela é muito gata. (She is very beautiful.)");
    expect(senseBack({ text: "cat", example: { text: "x".repeat(150) } })).toBe("cat");
  });
  it("writes Claude's word", () => {
    expect(claudeBack({ word: "kot", lang: "pl", pos: "noun", gender: "m.", forms: "pl. koty", meaning: "cat", example: "Kot śpi.", exampleTranslation: "The cat is sleeping." }))
      .toBe("cat · m., pl. koty — Kot śpi. (The cat is sleeping.)");
    expect(claudeBack({ word: "be", lang: "en", pos: "verb", meaning: "exist" })).toBe("exist");
  });
  it("asks Claude for the target language's word, whatever Wiktionary has", () => {
    const p = wordsPrompt({ word: "house", to: "es" });
    expect(p).toContain("into Spanish");
    expect(p).toContain('its language "es"');
    expect(wordsPrompt({ word: "house", to: "pl" })).toContain("into Polish");
    expect(wordsPrompt({ word: "kot", lang: "pl" })).toBe("Look up “kot” (Polish). Give one entry per part of speech or clearly different meaning (at most 3).");
  });
  it("names the note", () => {
    expect(wordsTitle("el")).toBe("Greek words");
  });
});
