import { describe, expect, it } from "vitest";
import { textDir } from "../src/lib/dir.ts";

describe("textDir", () => {
  it("goes by the first strong letter, skipping digits and marks", () => {
    expect(textDir("100 גרם אפונה")).toBe("rtl");
    expect(textDir("1/2 tsp salt, then מלח")).toBe("ltr");
    expect(textDir("“בזיליקום”")).toBe("rtl");
    expect(textDir("12 · 3")).toBeUndefined();
    expect(textDir(undefined)).toBeUndefined();
  });
});
