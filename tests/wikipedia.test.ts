// Wikipedia in the word drawer (shared/wikipedia.ts, PLAN.md §47): the request, the answer read, which wikis.
import { describe, expect, it } from "vitest";
import { looksLikeName, readWikiSummary, wikiLang, wikipediaApi, wikipediaPage, wikisFor } from "../shared/wikipedia.ts";

describe("Wikipedia's summary", () => {
  it("asks the word's wiki for the word only", () => {
    expect(wikipediaApi("en", "stone wall")).toBe("https://en.wikipedia.org/api/rest_v1/page/summary/stone_wall?redirect=true");
    expect(wikipediaApi("iw", "שלום")).toBe(`https://he.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent("שלום")}?redirect=true`);
    expect(wikipediaPage("pt-PT", "Lisboa")).toBe("https://pt.wikipedia.org/wiki/Lisboa");
    expect(wikiLang(undefined)).toBe("en");
    expect(wikiLang("zh-CN")).toBe("zh");
    expect(wikiLang("x/../evil")).toBe("en");
  });

  it("reads an article, a disambiguation page, and nothing", () => {
    const s = readWikiSummary({
      type: "standard", title: "Cairn", description: "Human-made pile of stones", extract: "A cairn is a  human-made\npile of stones.",
      lang: "en", dir: "ltr", content_urls: { desktop: { page: "https://en.wikipedia.org/wiki/Cairn" } }, thumbnail: { source: "https://upload.wikimedia.org/x.jpg" },
    }, "en");
    expect(s).toMatchObject({ title: "Cairn", description: "Human-made pile of stones", several: false, url: "https://en.wikipedia.org/wiki/Cairn", thumb: "https://upload.wikimedia.org/x.jpg", rtl: false });
    expect(s?.extract).toBe("A cairn is a human-made pile of stones.");
    expect(readWikiSummary({ type: "disambiguation", title: "Ran", extract: "" }, "en")).toMatchObject({ several: true, url: "https://en.wikipedia.org/wiki/Ran" });
    expect(readWikiSummary({ type: "standard", title: "X", extract: "Text", thumbnail: { source: "https://evil.example/x.jpg" }, content_urls: { desktop: { page: "javascript:alert(1)" } } }, "en"))
      .toMatchObject({ thumb: undefined, url: "https://en.wikipedia.org/wiki/X" });
    expect(readWikiSummary({ type: "mainpage", title: "Main Page", extract: "x" }, "en")).toBeNull();
    expect(readWikiSummary({ type: "standard", title: "Empty", extract: "" }, "en")).toBeNull();
    expect(readWikiSummary(null, "en")).toBeNull();
    expect(readWikiSummary({ type: "standard", title: "שלום", extract: "ברכה", dir: "rtl", lang: "he" }, "he")?.rtl).toBe(true);
  });

  it("asks English too for a word in Latin letters", () => {
    expect(wikisFor("Lisboa", "pt")).toEqual(["pt", "en"]);
    expect(wikisFor("שלום", "he")).toEqual(["he"]);
    expect(wikisFor("walls", "en")).toEqual(["en"]);
  });

  it("knows a name by its capital", () => {
    expect(looksLikeName("Verus")).toBe(true);
    expect(looksLikeName("skill")).toBe(false);
    expect(looksLikeName("NASA")).toBe(false);
    expect(looksLikeName("שלום")).toBe(false);
  });
});
