import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COMMON_FOODS } from "../shared/food-names";
import { addNutrients, foodFromRow, NUTRIENT_KEYS, scaleNutrients, type FoodFile } from "../shared/nutrients";

const file = JSON.parse(readFileSync(new URL("../public/foods/foods-v1.json", import.meta.url), "utf8")) as FoodFile;
const byId = new Map(file.foods.map((r) => [r[0], r]));

describe("the food list (USDA SR Legacy)", () => {
  it("is in the app's nutrient order", () => {
    expect(file.v).toBe(1);
    expect(file.nutrients).toEqual(NUTRIENT_KEYS);
    expect(file.foods.length).toBeGreaterThan(7000);
  });
  it("reads a food: per 100 g, unknowns left out, portions", () => {
    const egg = foodFromRow(file, byId.get(171287)!);
    expect(egg).toMatchObject({ id: "fdc:171287", name: "Egg, whole, raw, fresh", category: "Dairy and Egg Products" });
    expect(egg.per100).toMatchObject({ kcal: 143, protein: 12.6, choline: 294, b12: 0.89 });
    expect(egg.portions[0]).toEqual({ amount: 1, label: "large", grams: 50 });
    const tofu = foodFromRow(file, byId.get(172475)!);
    expect(tofu.per100.calcium).toBe(683);
    expect("vitA" in tofu.per100).toBe(false); // not measured, not zero
  });
  it("vitamin D from the IU figure where there's no µg one", () => {
    // every food with a vitamin D value has it in µg: no IU-sized numbers
    const i = file.nutrients.indexOf("vitD");
    const max = Math.max(...file.foods.map((r) => r[3][i] ?? 0));
    expect(max).toBeLessThan(1000);
  });
  it("scales and adds", () => {
    const egg = foodFromRow(file, byId.get(171287)!).per100;
    const two = scaleNutrients(egg, 100); // 2 large eggs
    expect(two.protein).toBeCloseTo(12.6);
    const sum = addNutrients([scaleNutrients(egg, 50), { protein: 10, vitA: 5 }]);
    expect(sum.protein).toBeCloseTo(16.3);
    expect(sum.vitA).toBeCloseTo(85);
    expect(addNutrients([{}, {}]).protein).toBeUndefined();
  });
});

describe("common foods (English and Hebrew names)", () => {
  it("every one is in the list", () => {
    expect(COMMON_FOODS.filter((c) => !byId.has(c.fdc)).map((c) => c.en)).toEqual([]);
  });
  it("no food twice, no name meaning two foods", () => {
    const ids = COMMON_FOODS.map((c) => c.fdc);
    expect(ids.length - new Set(ids).size).toBe(0);
    const seen = new Map<string, string>();
    const clashes: string[] = [];
    for (const c of COMMON_FOODS) for (const n of [c.en, c.he, ...(c.also ?? [])]) {
      const k = n.toLowerCase();
      if (seen.has(k) && seen.get(k) !== c.en) clashes.push(`${n}: ${seen.get(k)} / ${c.en}`);
      seen.set(k, c.en);
    }
    expect(clashes).toEqual([]);
  });
  it("Hebrew names are Hebrew", () => {
    expect(COMMON_FOODS.filter((c) => !/[֐-׿]/.test(c.he)).map((c) => c.en)).toEqual([]);
  });
});
