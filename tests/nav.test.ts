import { describe, expect, it } from "vitest";
import { cleanTabs, DEFAULT_TABS, DESTS, destOf, MAX_TABS } from "../src/lib/nav";
import type { Route, View } from "../src/lib/route";

const r = (view: View, sub?: string): Route => ({ view, sub, params: new URLSearchParams() });

describe("destOf", () => {
  it("gives the most specific place", () => {
    expect(destOf(r("habits"))).toBe("habits");
    expect(destOf(r("inbox", "feed"))).toBe("inbox");
    expect(destOf(r("notes", "graph"))).toBe("graph");
    expect(destOf(r("notes", "journal"))).toBe("notes");
    expect(destOf(r("tag", "dev"))).toBe("notes");
    expect(destOf(r("train", "history"))).toBe("train");
    expect(destOf(r("capture"))).toBe("home");
    expect(destOf(r("more"))).toBe("more");
  });
  it("files a page under the place its kind belongs to", () => {
    expect(destOf(r("doc", "Resources/A link.md"))).toBe("library");
    expect(destOf(r("doc", "Paths/Stoics.md"))).toBe("paths");
    expect(destOf(r("doc", "People/Seneca.md"))).toBe("people");
    expect(destOf(r("doc", "Habits/Read.md"))).toBe("habits");
    expect(destOf(r("doc", "Recipes/Shakshuka.md"))).toBe("recipes");
    expect(destOf(r("doc", "Writing/Essays/On time.md"))).toBe("writing");
    expect(destOf(r("doc", "Journal/2026/2026-12-16.md"))).toBe("notes");
    expect(destOf(r("doc", "Some note.md"))).toBe("notes");
  });
  it("names only places in the list", () => {
    const ids = new Set<string>(DESTS.map((d) => d.id));
    for (const v of ["home", "ask", "reminders", "topics", "library", "notes", "inbox", "paths", "people", "habits", "recipes", "trips", "shopping", "review", "writing", "train", "finance", "tag", "capture"] as View[])
      expect(ids.has(destOf(r(v)))).toBe(true);
  });
});

describe("cleanTabs", () => {
  it("keeps a good choice", () => expect(cleanTabs(["home", "train", "habits"])).toEqual(["home", "train", "habits"]));
  it("drops unknown ids and repeats, and keeps at most MAX_TABS", () => {
    expect(cleanTabs(["home", "nope", "home", "notes"])).toEqual(["home", "notes"]);
    expect(cleanTabs(["home", "books", "library"])).toEqual(["home", "library"]); // a tab chosen before the Books page went
    expect(cleanTabs(["home", "topics", "library", "notes", "paths"])).toHaveLength(MAX_TABS);
  });
  it("falls back to the usual four", () => {
    expect(cleanTabs(null)).toEqual(DEFAULT_TABS);
    expect(cleanTabs([])).toEqual(DEFAULT_TABS);
    expect(cleanTabs("home")).toEqual(DEFAULT_TABS);
  });
});

describe("a question in the address", () => {
  it("is asked only after a press here, once, and only that question", async () => {
    const { askHref, askNow, wasPressed } = await import("../src/lib/route.ts");
    const q = "what's 50% of a & b?";
    expect(wasPressed(q)).toBe(false); // a link from anywhere
    askNow(askHref(q, "Philosophy"));
    expect(wasPressed("another question")).toBe(false);
    expect([wasPressed(q), wasPressed(q)]).toEqual([true, false]);
    askNow(askHref());
    expect(wasPressed("")).toBe(false);
  });
});
