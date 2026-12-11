import { describe, expect, it } from "vitest";
import { looksMistyped, swapLayout } from "../shared/layout.ts";

describe("swapLayout", () => {
  it("turns English keys into the Hebrew on them", () => {
    expect(swapLayout("akuo")).toBe("שלום");
    expect(swapLayout("SKUO")).toBe("דלום");
    expect(swapLayout("nh,")).toBe("מית");
    expect(swapLayout(",usv")).toBe("תודה");
    expect(swapLayout("cuer yuc")).toBe("בוקר טוב");
  });
  it("turns Hebrew letters back into the English keys", () => {
    expect(swapLayout("יקךךם")).toBe("hello");
    expect(swapLayout("ןמנםס")).toBe("inbox");
    expect(swapLayout("ש,")).toBe("a'");
  });
  it("leaves mixed text, numbers and nothing to swap alone", () => {
    expect(swapLayout("shalom שלום")).toBeNull();
    expect(swapLayout("123")).toBeNull();
    expect(swapLayout("")).toBeNull();
  });
});

describe("looksMistyped", () => {
  it("sees a final letter inside a Hebrew word", () => {
    expect(looksMistyped("יקךךם")).toBe(true);
    expect(looksMistyped("שלום")).toBe(false);
    expect(looksMistyped("מים חיים")).toBe(false);
  });
  it("sees Hebrew letters' keys inside an English word", () => {
    expect(looksMistyped("nh,uk")).toBe(true);
    expect(looksMistyped("gcbgvs")).toBe(true);
    expect(looksMistyped("hello")).toBe(false);
    expect(looksMistyped("plato")).toBe(false);
    expect(looksMistyped("e.g. this")).toBe(false);
    expect(looksMistyped(",usv")).toBe(false);
  });
  it("leaves domains, file names and dotted names alone (. and ; are final letters' keys)", () => {
    for (const s of ["github.com", "node.js", "file.txt", "Mr.Smith", "a;b", "i.e.", "u.s.", "end."]) expect(looksMistyped(s)).toBe(false);
  });
});
