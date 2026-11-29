/* Make the app's food list from USDA FoodData Central's SR Legacy (April 2018, the final release, public domain):
     curl -LO https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_json_2018-04.zip && unzip it
     node scripts/make-foods.ts <FoodData_Central_sr_legacy_food_json_2018-04.json>
   Writes public/foods/foods-v1.json: every food's nutrients per 100 g in shared/nutrients.ts's order (3 significant
   digits; null where SR Legacy didn't measure it) and its portions ("1 large" = 50 g). Run again only to change what's
   kept; the output is committed. Checks shared/food-names.ts against it (every common food's id must exist). */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { NUTRIENTS, NUTRIENT_KEYS, type FoodFile } from "../shared/nutrients.ts";
import { COMMON_FOODS } from "../shared/food-names.ts";

interface SrFood {
  fdcId: number;
  description: string;
  foodCategory?: { description?: string };
  foodNutrients: { nutrient: { id: number }; amount?: number }[];
  foodPortions?: { amount?: number; value?: number; modifier?: string; portionDescription?: string; gramWeight: number; sequenceNumber?: number }[];
}

// not foods anyone here eats day to day, and they crowd search
const SKIP = new Set(["Baby Foods", "American Indian/Alaska Native Foods"]);

const src = process.argv[2];
if (!src) { console.error("usage: node scripts/make-foods.ts <FoodData_Central_sr_legacy_food_json_2018-04.json>"); process.exit(1); }
const sr = (JSON.parse(await readFile(src, "utf8")) as { SRLegacyFoods: SrFood[] }).SRLegacyFoods;

const sig = (v: number) => (v === 0 ? 0 : Number(v.toPrecision(3)));
const categories: string[] = [];
const catOf = (c: string) => { let i = categories.indexOf(c); if (i < 0) { i = categories.length; categories.push(c); } return i; };

const foods: FoodFile["foods"] = [];
let missing = 0;
for (const f of sr) {
  const cat = f.foodCategory?.description ?? "";
  if (SKIP.has(cat)) continue;
  const byId = new Map<number, number>();
  for (const n of f.foodNutrients) if (typeof n.amount === "number") byId.set(n.nutrient.id, n.amount);
  const values = NUTRIENTS.map((n) => {
    for (const { id, scale } of n.fdc as readonly { id: number; scale?: number }[]) {
      const v = byId.get(id);
      if (v != null) return sig(v * (scale ?? 1));
    }
    missing++;
    return null;
  });
  const portions = (f.foodPortions ?? [])
    .filter((p) => p.gramWeight > 0)
    .sort((a, b) => (a.sequenceNumber ?? 0) - (b.sequenceNumber ?? 0))
    .map((p): [number, string, number] => [p.amount ?? p.value ?? 1, (p.modifier || p.portionDescription || "").trim(), sig(p.gramWeight)]);
  foods.push([f.fdcId, f.description, catOf(cat), values, portions]);
}

const ids = new Set(foods.map((f) => f[0]));
const bad = COMMON_FOODS.filter((c) => !ids.has(c.fdc));
if (bad.length) { console.error("Common foods not in the list:", bad.map((b) => `${b.fdc} ${b.en}`).join(", ")); process.exit(1); }

const file: FoodFile = {
  v: 1,
  source: "USDA FoodData Central, SR Legacy (April 2018), public domain. https://fdc.nal.usda.gov",
  nutrients: NUTRIENT_KEYS,
  categories,
  foods,
};
await mkdir(new URL("../public/foods/", import.meta.url), { recursive: true });
const out = new URL("../public/foods/foods-v1.json", import.meta.url);
await writeFile(out, JSON.stringify(file));
const size = (await readFile(out)).length;
console.log(`${foods.length} foods, ${categories.length} categories, ${(size / 1e6).toFixed(2)} MB; ${missing} values not measured (${((missing / (foods.length * NUTRIENTS.length)) * 100).toFixed(1)}%)`);
