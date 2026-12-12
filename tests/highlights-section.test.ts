import { describe, expect, it } from "vitest";
import { joinHighlights, splitHighlights } from "../src/lib/highlightsSection";

describe("a saved link's notes without their Highlights", () => {
  it("splits the section off and puts it back at the end", () => {
    const body = "What I think.\n\n## Highlights\n\n> A quote\n\n> Another\n";
    const { rest, section } = splitHighlights(body);
    expect(rest).toBe("What I think.");
    expect(section).toBe("## Highlights\n\n> A quote\n\n> Another");
    expect(joinHighlights("What I think, now longer.", section)).toBe("What I think, now longer.\n\n## Highlights\n\n> A quote\n\n> Another\n");
    expect(joinHighlights("", section)).toBe("## Highlights\n\n> A quote\n\n> Another\n");
  });
  it("keeps what comes after the section in the rest", () => {
    const { rest, section } = splitHighlights("Top\n\n## Highlights\n\n> Q\n\n## Later\n\nMore");
    expect(rest).toBe("Top\n\n## Later\n\nMore");
    expect(section).toBe("## Highlights\n\n> Q");
  });
  it("leaves a body without one alone", () => {
    expect(splitHighlights("Just notes")).toEqual({ rest: "Just notes", section: "" });
    expect(joinHighlights("Just notes", "")).toBe("Just notes");
  });
});
