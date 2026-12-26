import { describe, expect, it } from "vitest";
import { KERNEL_SETS, drillBody, drillMeasure, hasOriginal, kernelSet, passageFit, longWords, withSection } from "../shared/drills.ts";
import { DRILLS } from "../shared/writing.ts";
import { extractLinks } from "../shared/vault.ts";

describe("drills", () => {
  it("has a template for every drill, without live links", () => {
    for (const d of DRILLS) {
      const b = drillBody(d.id);
      expect(b.length).toBeGreaterThan(10);
      expect(extractLinks(b)).toEqual([]);
      expect(drillMeasure(d.id, b).ok).toBe(false);
    }
  });
  it("picks kernel sets in a cycle", () => {
    expect(kernelSet(0)).toBe(KERNEL_SETS[0]);
    expect(kernelSet(KERNEL_SETS.length + 1)).toBe(KERNEL_SETS[1]);
    expect(kernelSet(-1)).toBe(KERNEL_SETS[KERNEL_SETS.length - 1]);
  });
  it("measures a cut", () => {
    const before = Array.from({ length: 30 }, () => "word").join(" ");
    expect(drillMeasure("cut", `## Before\n\n${before}\n\n## After\n\n${before.slice(0, 5 * 21)}`)).toEqual({ text: "30 → 21 words: 30% cut", ok: false });
    expect(drillMeasure("cut", `## Before\n\n${before}\n\n## After\n\n${before.slice(0, 5 * 20 - 1)}`).ok).toBe(true);
  });
  it("measures the others", () => {
    const w = (n: number) => Array.from({ length: n }, () => "w").join(" ");
    expect(drillMeasure("summary", `## Summary\n\n${w(95)}`)).toEqual({ text: "95 of 100 words", ok: true });
    expect(drillMeasure("combine", "## Combined\n\n1. a\n2. b\n3. \n").text).toBe("2 of 3 ways");
    expect(drillMeasure("versions", "## Versions\n\n1. a\n2. b\n3. c\n\n## Kept\n\nb").ok).toBe(true);
    expect(drillMeasure("franklin", drillBody("franklin")).text).toBe("Notes first, then write from them");
    expect(longWords("A characteristically misunderstood word, characteristically.")).toEqual(["characteristically", "misunderstood"]);
  });
});

it("Franklin: the original counts once it's back in the note", () => {
  const b = drillBody("franklin");
  expect(hasOriginal(b)).toBe(false);
  expect(hasOriginal(b.replace("It comes here when you compare.", "Paste it here only after."))).toBe(false);
  const mine = withSection(b, "From my notes", "My own words here.");
  expect(drillMeasure("franklin", mine)).toEqual({ text: "4 words from memory; now compare it with the original", ok: false });
  const both = withSection(mine, "The original", "Their words.");
  expect(hasOriginal(both)).toBe(true);
  expect(drillMeasure("franklin", both).ok).toBe(true);
  expect([passageFit(150), passageFit(60), passageFit(400)]).toEqual([0, 40, 150]);
});

it("replaces a section", () => {
  expect(withSection("## A\n\nold\n\n## B\n\nb", "A", "new")).toBe("## A\n\nnew\n\n## B\n\nb");
  expect(withSection("## A\nold", "A", "new")).toBe("## A\n\nnew\n");
  expect(withSection("x", "A", "new")).toBe("x");
});

describe("a placeholder left above my own words", () => {
  it("isn't counted", () => {
    expect(drillMeasure("cut", "## Before\n\nPaste a paragraph you wrote.\n\nOne two three four.\n\n## After\n\nOne two.\n").text).toBe("4 → 2 words: 50% cut");
  });
});
