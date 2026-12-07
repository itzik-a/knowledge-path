import { describe, expect, it } from "vitest";
import {
  appendParagraph, byFrecency, countUse, engineById, matchScore, parseWeb, shoppingItems, titleAndBody, verbOf, webUrl, type Recent,
} from "../shared/launch.ts";

describe("matchScore", () => {
  it("ranks a title that starts with what's typed first", () => {
    expect(matchScore("shop", "Shopping list")).toBe(3);
    expect(matchScore("study p", "Study paths")).toBe(3);
  });
  it("matches words of the title in any order", () => {
    expect(matchScore("list shop", "Shopping list")).toBe(2);
    expect(matchScore("journal", "Today's journal")).toBe(2);
  });
  it("falls back to the keywords", () => {
    expect(matchScore("groceries", "Shopping list", "groceries buy")).toBe(1);
    expect(matchScore("xyz", "Shopping list", "groceries")).toBe(0);
    expect(matchScore("", "Home")).toBe(0);
  });
  it("ignores case and Hebrew vowel marks", () => {
    expect(matchScore("HOME", "Home")).toBe(3);
    expect(matchScore("שָׁלוֹם", "שלום עולם")).toBe(3);
  });
});

describe("web search", () => {
  it("reads a site's keyword", () => {
    const w = parseWeb("yt lofi  beats");
    expect(w?.engine.id).toBe("youtube");
    expect(w?.terms).toBe("lofi  beats");
    expect(parseWeb("W Plato")?.engine.id).toBe("wikipedia");
  });
  it("needs words after the keyword, and a known keyword", () => {
    expect(parseWeb("yt")).toBeNull();
    expect(parseWeb("yt ")).toBeNull();
    expect(parseWeb("plato republic")).toBeNull();
  });
  it("encodes the words", () => {
    expect(webUrl(engineById("google"), "a&b c")).toBe("https://www.google.com/search?q=a%26b%20c");
  });
  it("defaults to Google and allows only general engines as the default", () => {
    expect(engineById(undefined).id).toBe("google");
    expect(engineById("ddg").id).toBe("ddg");
    expect(engineById("youtube").id).toBe("google");
  });
});

describe("verbOf", () => {
  it("takes the word before the text", () => {
    expect(verbOf("buy milk, eggs")).toEqual({ verb: "shop", arg: "milk, eggs" });
    expect(verbOf("j had a good day")).toEqual({ verb: "journal", arg: "had a good day" });
    expect(verbOf("Note Ideas for the trip")).toEqual({ verb: "note", arg: "Ideas for the trip" });
  });
  it("prefers the longest words", () => {
    expect(verbOf("remind me to call mom")).toEqual({ verb: "reminder", arg: "call mom" });
    expect(verbOf("new person Rudolf Steiner")).toEqual({ verb: "person", arg: "Rudolf Steiner" });
  });
  it("needs text after the word, and a whole word", () => {
    expect(verbOf("buy")).toBeNull();
    expect(verbOf("buyer's guide")).toBeNull();
    expect(verbOf("journalism")).toBeNull();
  });
});

describe("text", () => {
  it("splits shopping items on commas, lines and a last and", () => {
    expect(shoppingItems("milk, 2 eggs and bread")).toEqual(["milk", "2 eggs", "bread"]);
    expect(shoppingItems("חלב\nביצים; לחם")).toEqual(["חלב", "ביצים", "לחם"]);
    expect(shoppingItems(" , ")).toEqual([]);
  });
  it("adds a paragraph at the end", () => {
    expect(appendParagraph("", "Hello")).toBe("Hello\n");
    expect(appendParagraph("Morning.\n\n\n", "Evening.")).toBe("Morning.\n\nEvening.\n");
    expect(appendParagraph("x", "  ")).toBe("x");
  });
  it("makes a title from the first line", () => {
    expect(titleAndBody("Trip ideas\nLisbon\nPorto")).toEqual({ title: "Trip ideas", body: "Lisbon\nPorto" });
    expect(titleAndBody("# Heading")).toEqual({ title: "Heading", body: "" });
    const long = "word ".repeat(30).trim();
    const t = titleAndBody(long);
    expect(t.title.endsWith("…")).toBe(true);
    expect(t.title.length).toBeLessThanOrEqual(61);
    expect(t.body).toBe(long);
  });
});

describe("recents", () => {
  it("counts uses and keeps the latest first", () => {
    let l: Recent[] = [];
    l = countUse(l, "a", 1000);
    l = countUse(l, "b", 2000);
    l = countUse(l, "a", 3000);
    expect(l.map((r) => [r.id, r.n])).toEqual([["a", 2], ["b", 1]]);
  });
  it("lets often-used rows outrank one used once lately, which wins over old ones", () => {
    const now = 100 * 864e5;
    const week = 7 * 864e5;
    const l: Recent[] = [
      { id: "old", n: 3, at: now - 8 * week },
      { id: "often", n: 12, at: now - week },
      { id: "once", n: 1, at: now - 60e3 },
    ];
    expect(byFrecency(l, now).map((r) => r.id)).toEqual(["often", "once", "old"]);
  });
});
