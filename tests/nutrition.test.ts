import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  addItems, amountStep, averageDays, dayResult, lineWithAmount, emptyFoods, foodDayDate, foodDayPath, foodKey, gramsOf, mealForHour, meBody, mergeFoods,
  parseDay, parseFoods, parseMe, parseSupplement, readLine, recipePerServing, resolveName, serializeFoods, setItem, splitEntry, type Ctx,
} from "../shared/nutrition";
import { foodFromRow, type Food, type FoodFile } from "../shared/nutrients";
import { kindOf } from "../shared/vault";
import { buildIndex, parseDoc, type Doc } from "../shared/index";

const file = JSON.parse(readFileSync(new URL("../public/foods/foods-v1.json", import.meta.url), "utf8")) as FoodFile;
const db = new Map<string, Food>(file.foods.map((r) => { const f = foodFromRow(file, r); return [f.id, f]; }));
const ctx = (extra: Partial<Ctx> = {}): Ctx => ({ foods: emptyFoods(), food: (id) => db.get(id), ...extra });
const foodRead = (t: string) => { const r = readLine(t); if (r.kind !== "food") throw new Error("not food"); return r; };

describe("the food log's files", () => {
  it("paths and kind", () => {
    expect(foodDayPath("2026-11-29")).toBe("Nutrition/2026/2026-11-29.md");
    expect(foodDayDate("Nutrition/2026/2026-11-29.md")).toBe("2026-11-29");
    expect(kindOf("Nutrition/2026/2026-11-29.md")).toBe("food");
    expect(kindOf("Nutrition/Me.md")).toBe("food");
    expect(kindOf("Nutrition/Ideas.md")).toBe("note");
  });
  it("a food day links and tags nothing elsewhere (it's locked)", () => {
    const files: Record<string, string> = {
      "Recipes/Shake.md": "## Ingredients\n- 1 banana\n",
      "Nutrition/2026/2026-11-29.md": "---\nprivate: true\n---\n- 1 serving [[Shake]] #treat\n",
    };
    const ix = buildIndex(new Map(Object.entries(files).map(([p, c]) => [p, parseDoc(p, c)] as [string, Doc])));
    expect(ix.backlinks.get("Recipes/Shake.md")).toBeUndefined();
    expect(ix.tags.get("treat")).toBeUndefined();
    expect(ix.docs.get("Nutrition/2026/2026-11-29.md")?.kind).toBe("food");
    expect(mealForHour(8)).toBe("Breakfast");
    expect(mealForHour(13)).toBe("Lunch");
    expect(mealForHour(19)).toBe("Dinner");
    expect(mealForHour(23)).toBe("Snacks");
  });
});

describe("a day", () => {
  const body = "## Breakfast\n- 100 g tofu\n- 2 eggs\n\nfelt good\n\n## Lunch\n- 1 serving [[Shakshuka]]\n";
  it("reads meals, lines and the rest", () => {
    const d = parseDay(body);
    expect(d.meals.map((m) => [m.title, m.items.map((i) => i.text)])).toEqual([["Breakfast", ["100 g tofu", "2 eggs"]], ["Lunch", ["1 serving [[Shakshuka]]"]]]);
    expect(d.notes).toBe("felt good");
    expect(parseDay("- 1 apple\n## ארוחת ערב\n- 200 גרם עוף").meals.map((m) => m.title)).toEqual(["", "ארוחת ערב"]);
  });
  it("adds under a meal, making the heading in the usual order", () => {
    expect(addItems("", "Lunch", ["1 pita"])).toBe("## Lunch\n- 1 pita\n");
    expect(addItems(body, "Breakfast", ["1 banana"])).toContain("- 2 eggs\n- 1 banana\n");
    const withDinner = addItems("## Breakfast\n- 1 apple\n\n## Dinner\n- 1 pita\n", "Lunch", ["1 salad"]);
    expect(withDinner).toBe("## Breakfast\n- 1 apple\n\n## Lunch\n- 1 salad\n\n## Dinner\n- 1 pita\n");
    expect(addItems("## Lunch\n- x\n", "Snacks", ["30 g almonds"])).toBe("## Lunch\n- x\n\n## Snacks\n- 30 g almonds\n");
    expect(addItems("## Lunch\n- x\n", "Late night", ["tea"])).toBe("## Lunch\n- x\n\n## Late night\n- tea\n");
  });
  it("changes and removes a line", () => {
    expect(setItem(body, 2, "3 eggs")).toContain("- 3 eggs");
    expect(setItem(body, 2, null)).not.toContain("2 eggs");
    expect(setItem(body, 0, "x")).toBe(body); // a heading isn't a line
  });
  it("splits typed text into lines", () => {
    expect(splitEntry("100 g tofu, 2 eggs\n1,5 cups rice; tea")).toEqual(["100 g tofu", "2 eggs", "1,5 cups rice", "tea"]);
  });
});

describe("a line", () => {
  it("amounts, units, pieces and sizes", () => {
    expect(readLine("100 g tofu")).toEqual({ kind: "food", amount: 100, unit: "g", piece: undefined, name: "tofu" });
    expect(foodRead("2 large eggs")).toMatchObject({ amount: 2, piece: "large", name: "eggs" });
    expect(foodRead("1 slice whole wheat bread")).toMatchObject({ piece: "slice", name: "whole wheat bread" });
    expect(foodRead("שתי ביצים")).toMatchObject({ amount: 2, name: "ביצים" });
    expect(foodRead("200 גרם חזה עוף")).toMatchObject({ amount: 200, unit: "g", name: "חזה עוף" });
    expect(foodRead("ביצה גדולה")).toMatchObject({ amount: 1, piece: "large", name: "ביצה" });
    expect(foodRead("2-3 dates")).toMatchObject({ amount: 2.5, name: "dates" });
    expect(foodRead("banana")).toMatchObject({ amount: 1, name: "banana" });
    expect(readLine("½ [[Shakshuka]]")).toEqual({ kind: "recipe", servings: 0.5, target: "Shakshuka" });
    expect(readLine("2 servings of [[Green Shake|shake]]")).toEqual({ kind: "recipe", servings: 2, target: "Green Shake" });
  });
  it("weighs: grams, volumes through the food's cup, counts through its portions", () => {
    const egg = db.get("fdc:171287")!;
    expect(gramsOf(foodRead("2 eggs"), egg)).toEqual({ grams: 100, how: "1 large = 50 g" });
    expect(gramsOf(foodRead("1 jumbo egg"), egg)?.grams).toBe(50); // "jumbo" isn't a piece word: the default
    expect(gramsOf(foodRead("1 banana"), db.get("fdc:173944")!)?.grams).toBe(118); // medium
    expect(gramsOf(foodRead("1 orange"), db.get("fdc:169097")!)?.grams).toBe(131); // "fruit"
    expect(gramsOf(foodRead("1 pita"), db.get("fdc:172816")!)?.grams).toBe(60);
    expect(gramsOf(foodRead("2 garlic cloves"), db.get("fdc:169230")!)?.grams).toBe(6);
    expect(gramsOf(foodRead("1 handful kale"), db.get("fdc:168421")!)).toEqual({ grams: 30, how: "1 handful ≈ 30 g" });
    expect(gramsOf(foodRead("2 large eggs"), egg)?.grams).toBe(100);
    const oil = db.get("fdc:171413")!;
    expect(gramsOf(foodRead("1 tbsp olive oil"), oil)?.grams).toBeCloseTo(13.5, 0);
    const rice = db.get("fdc:168878")!;
    expect(gramsOf(foodRead("1 cup rice"), rice)?.grams).toBeCloseTo(158, 0);
    expect(gramsOf(foodRead("0.5 kg rice"), rice)?.grams).toBe(500);
    const bread = db.get("fdc:172688")!;
    expect(gramsOf(foodRead("2 slices whole wheat bread"), bread)?.how).toMatch(/^1 slice/);
    // no portion that's a piece: unknown, unless I've said how much one is
    const tofu = db.get("fdc:172475")!;
    expect(gramsOf(foodRead("1 tofu"), { portions: tofu.portions.filter((p) => !/block/.test(p.label)) })).toBeNull();
    expect(gramsOf(foodRead("2 tofu"), { portions: [] }, 80)?.grams).toBe(160);
  });
  it("finds the food: my names, then common names in English and Hebrew, plurals", () => {
    const foods = emptyFoods();
    expect(resolveName("tofu", foods)).toBe("fdc:172475");
    expect(resolveName("טופו", foods)).toBe("fdc:172475");
    expect(resolveName("Eggs", foods)).toBe("fdc:171287");
    expect(resolveName("ביצים", foods)).toBe("fdc:171287");
    expect(resolveName("strawberry", foods)).toBe("fdc:167762");
    expect(resolveName("קוטג'", foods)).toBe("fdc:172179"); // a plain apostrophe for the geresh
    expect(resolveName("my bread", foods)).toBeUndefined();
    foods.names[foodKey("Tofu")] = "fdc:174290";
    expect(resolveName("tofu", foods)).toBe("fdc:174290");
  });
});

describe("working a day out", () => {
  it("totals, with what's missing marked", () => {
    const r = dayResult("## Breakfast\n- 100 g tofu\n- 2 eggs\n- 1 mystery\n## Lunch\n- 1 serving [[Nope]]\n", ctx());
    expect(r.items.map((i) => i.problem)).toEqual([undefined, undefined, "food", "recipe"]);
    expect(r.meals[0].total.protein).toBeCloseTo(17.3 + 12.6, 1);
    expect(r.total.calcium).toBeCloseTo(683 + 56, 0);
  });
  it("a recipe's serving, and a recipe from its ingredients", () => {
    const shake = recipePerServing(["2 bananas", "1 cup whole milk", "1 mystery"], 2, ctx());
    expect(shake.counted).toBe(2);
    expect(shake.missing.map((m) => m.text)).toEqual(["1 mystery"]);
    expect(shake.perServing.protein).toBeCloseTo((2 * 118 * 1.09 / 100 + 244 * 3.15 / 100) / 2, 0);
    const r = dayResult("## Snacks\n- 1 serving [[Shake]]\n", ctx({ recipe: (t) => (t === "Shake" ? { path: "Recipes/Shake.md", perServing: shake.perServing } : undefined) }));
    expect(r.items[0].recipe).toBe("Recipes/Shake.md");
    expect(r.total.protein).toBeCloseTo(shake.perServing.protein!, 5);
  });
  it("my own food and grams I said one weighs", () => {
    const foods = parseFoods(serializeFoods({ names: { "my bread": "my:b1" }, mine: { b1: { name: "My bread", per100: { kcal: 250, protein: 9 }, unitGrams: 40 } }, grams: {} }));
    const c: Ctx = { foods, food: (id) => (id === "my:b1" ? { id, name: "My bread", category: "My foods", per100: foods.mine.b1.per100, portions: [] } : db.get(id)) };
    const r = dayResult("- 2 my bread\n", c);
    expect(r.items[0].weighed?.grams).toBe(80);
    expect(r.total.protein).toBeCloseTo(7.2);
  });
  it("averages the days with something logged", () => {
    const { avg, days } = averageDays([{ protein: 100 }, {}, { protein: 50, kcal: 1000 }]);
    expect(days).toBe(2);
    expect(avg.protein).toBe(75);
    expect(avg.kcal).toBe(500);
  });
});

describe("foods.json", () => {
  it("one entry a line, read back the same", () => {
    const f = { names: { "טופו": "fdc:172475", tofu: "fdc:172475" }, mine: {}, grams: { "fdc:1": 40 } };
    const text = serializeFoods(f);
    expect(text.split("\n").filter((l) => l.includes("fdc:172475"))).toHaveLength(2);
    expect(parseFoods(text)).toEqual(f);
    expect(parseFoods("not json")).toEqual(emptyFoods());
  });
  it("merges entry by entry: both sides' new names, my change over theirs, a removal", () => {
    const base = serializeFoods({ names: { a: "fdc:1", b: "fdc:2", c: "fdc:3" }, mine: {}, grams: {} });
    const mine = serializeFoods({ names: { a: "fdc:9", b: "fdc:2", c: "fdc:3", d: "fdc:4" }, mine: {}, grams: {} });
    const theirs = serializeFoods({ names: { a: "fdc:8", b: "fdc:2", e: "fdc:5" }, mine: {}, grams: { x: 1 } });
    expect(parseFoods(mergeFoods(base, mine, theirs))).toEqual({ names: { a: "fdc:9", b: "fdc:2", d: "fdc:4", e: "fdc:5" }, mine: {}, grams: { x: 1 } });
  });
});

describe("Me.md", () => {
  it("reads and writes the profile and supplements", () => {
    const body = meBody({ sex: "male", born: 1985, weight: 75, proteinPerKg: 1.2, habit: "Supplements", supplements: ["Vitamin D3 · 1 capsule: vitamin D 50 µg", "Magnesium glycinate: magnesium 200 mg"] });
    const me = parseMe(body);
    expect(me).toMatchObject({ sex: "male", born: 1985, weight: 75, proteinPerKg: 1.2, habit: "Supplements" });
    expect(me.supplements.map((s) => [s.name, s.dose, s.nutrients])).toEqual([["Vitamin D3", "1 capsule", { vitD: 50 }], ["Magnesium glycinate", undefined, { magnesium: 200 }]]);
    expect(parseMe("## אני\n- מין: נקבה\n- משקל: 60 ק״ג\n").sex).toBe("female");
  });
  it("reads a label: units, IU, folic acid as DFE, several parts, what it can't read", () => {
    expect(parseSupplement("D3: vitamin D 2,000 IU").nutrients.vitD).toBe(50);
    expect(parseSupplement("Multi: vitamin C 500 mg, zinc 15 mg, B12 1000 mcg, folic acid 400 mcg").nutrients).toEqual({ vitC: 500, zinc: 15, b12: 1000, folate: 680 });
    expect(parseSupplement("Fish oil · 2 softgels: EPA 360 mg, DHA 240 mg").nutrients).toEqual({ epa: 0.36, dha: 0.24 });
    expect(parseSupplement("Mystery: unobtainium 5 mg").unread).toEqual(["unobtainium 5 mg"]);
  });
});

describe("lineWithAmount", () => {
  it("changes the amount, keeping the unit and the food", () => {
    expect(lineWithAmount("100 g tofu", 300)).toBe("300 g tofu");
    expect(lineWithAmount("100g tofu", 57)).toBe("57 g tofu");
    expect(lineWithAmount("2 eggs", 3)).toBe("3 eggs");
    expect(lineWithAmount("2 eggs", 1.5)).toBe("1½ eggs");
    expect(lineWithAmount("1 cup rice", 2)).toBe("2 cups rice");
    expect(lineWithAmount("1 slice whole wheat bread", 2)).toBe("2 slice whole wheat bread");
    expect(lineWithAmount("about 2-3 dates", 4)).toBe("about 4 dates");
    expect(lineWithAmount("1.25 kg watermelon", 0.5)).toBe("0.5 kg watermelon");
  });
  it("in Hebrew", () => {
    expect(lineWithAmount("200 גרם חזה עוף", 250)).toBe("250 גרם חזה עוף");
    expect(lineWithAmount("שתי ביצים", 3)).toBe("3 ביצים");
    expect(lineWithAmount("כוס אורז", 2)).toBe("2 כוסות אורז");
  });
  it("recipes and lines without an amount", () => {
    expect(lineWithAmount("1 serving [[Shakshuka]]", 2)).toBe("2 servings [[Shakshuka]]");
    expect(lineWithAmount("2 servings [[Shakshuka]]", 1)).toBe("1 serving [[Shakshuka]]");
    expect(lineWithAmount("[[Shakshuka]]", 0.5)).toBe("½ [[Shakshuka]]");
    expect(lineWithAmount("banana", 2)).toBe("2 banana");
  });
  it("reads back as the new amount", () => {
    for (const [t, n] of [["100 g tofu", 300], ["2 eggs", 3], ["200 גרם חזה עוף", 250], ["1 serving [[Shakshuka]]", 1.5]] as const) {
      const r = readLine(lineWithAmount(t, n));
      expect(r.kind === "recipe" ? r.servings : r.amount).toBe(n);
    }
  });
  it("steps", () => {
    expect(amountStep(readLine("300 g tofu"))).toBe(50);
    expect(amountStep(readLine("30 g oats"))).toBe(10);
    expect(amountStep(readLine("2 eggs"))).toBe(1);
    expect(amountStep(readLine("1 cup rice"))).toBe(0.5);
    expect(amountStep(readLine("1 serving [[X]]"))).toBe(0.5);
  });
});
