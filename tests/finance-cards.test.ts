// Finance's card order (src/finance/components/FinCards.tsx, `orderOf`): a saved order kept as cards come and go.
import { describe, expect, it } from "vitest";
import { orderOf } from "../src/finance/components/FinCards";

describe("card order", () => {
  const ids = ["a", "b", "c", "d"];
  it("is the default with nothing saved", () => {
    expect(orderOf(undefined, ids)).toEqual(ids);
    expect(orderOf([], ids)).toEqual(ids);
  });
  it("follows the saved order", () => {
    expect(orderOf(["d", "c", "b", "a"], ids)).toEqual(["d", "c", "b", "a"]);
  });
  it("drops saved cards that are gone", () => {
    expect(orderOf(["x", "c", "a", "b", "d"], ids)).toEqual(["c", "a", "b", "d"]);
  });
  it("puts a new card after the one it follows by default", () => {
    expect(orderOf(["c", "a", "d"], ids)).toEqual(["c", "a", "b", "d"]);
    expect(orderOf(["d", "c"], ["a", "c", "d"])).toEqual(["a", "d", "c"]);
  });
});
