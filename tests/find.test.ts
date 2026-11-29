import { describe, expect, it } from "vitest";
import { fallbackTerms, matchSpans } from "../src/lib/find";

describe("find on page", () => {
  it("finds every match, case-insensitive, as [start, end)", () => {
    expect(matchSpans("Steiner wrote; steiner spoke. STEINER.", "steiner")).toEqual([[0, 7], [15, 22], [30, 37]]);
  });
  it("matches spaces in the query against any white space, line breaks too", () => {
    const t = "the higher\nworlds and higher   worlds";
    expect(matchSpans(t, "higher worlds").map(([a, b]) => t.slice(a, b))).toEqual(["higher\nworlds", "higher   worlds"]);
  });
  it("takes the query literally (no regex)", () => {
    expect(matchSpans("a.b axb (c) [d]", "a.b")).toEqual([[0, 3]]);
    expect(matchSpans("a.b axb (c) [d]", "(c)")).toEqual([[8, 11]]);
  });
  it("finds Hebrew, and nothing for an empty query", () => {
    expect(matchSpans("שלום עולם, עולם", "עולם")).toEqual([[5, 9], [11, 15]]);
    expect(matchSpans("anything", "   ")).toEqual([]);
  });
  it("stops at the limit", () => {
    expect(matchSpans("aaaa", "a", 2)).toHaveLength(2);
  });
  it("falls back to the query's words, longest first", () => {
    expect(fallbackTerms("Steiner, knowledge of higher worlds")).toEqual(["knowledge", "Steiner", "higher", "worlds", "of"]);
    expect(fallbackTerms("a")).toEqual([]);
  });
});
