/* The nutrients the app tracks (PLAN.md §15), in the order the food list stores them (public/foods/foods-v1.json,
   made by scripts/make-foods.ts from USDA FoodData Central's SR Legacy). DOM- and Node-free.
   `fdc`: FoodData Central nutrient ids, the first one present wins (a fallback after it); `scale` converts a
   fallback's unit. Iodine and biotin aren't in SR Legacy, so they aren't here. */

export type NutrientGroup = "energy" | "macro" | "vitamin" | "mineral" | "fat";

export interface Nutrient {
  key: NutrientKey;
  name: string;
  /** Hebrew name, for the page in Hebrew and for search. */
  he: string;
  unit: "kcal" | "g" | "mg" | "µg";
  group: NutrientGroup;
  fdc: { id: number; scale?: number }[];
}

export const NUTRIENTS = [
  { key: "kcal", name: "Calories", he: "קלוריות", unit: "kcal", group: "energy", fdc: [{ id: 1008 }, { id: 1062, scale: 1 / 4.184 }] },
  { key: "protein", name: "Protein", he: "חלבון", unit: "g", group: "macro", fdc: [{ id: 1003 }] },
  { key: "fat", name: "Fat", he: "שומן", unit: "g", group: "macro", fdc: [{ id: 1004 }] },
  { key: "satFat", name: "Saturated fat", he: "שומן רווי", unit: "g", group: "macro", fdc: [{ id: 1258 }] },
  { key: "carbs", name: "Carbohydrates", he: "פחמימות", unit: "g", group: "macro", fdc: [{ id: 1005 }] },
  { key: "fiber", name: "Fiber", he: "סיבים תזונתיים", unit: "g", group: "macro", fdc: [{ id: 1079 }] },
  { key: "sugars", name: "Sugars", he: "סוכרים", unit: "g", group: "macro", fdc: [{ id: 2000 }] },

  { key: "vitA", name: "Vitamin A", he: "ויטמין A", unit: "µg", group: "vitamin", fdc: [{ id: 1106 }] },
  { key: "vitC", name: "Vitamin C", he: "ויטמין C", unit: "mg", group: "vitamin", fdc: [{ id: 1162 }] },
  // µg; SR Legacy sometimes has only the IU figure (40 IU = 1 µg)
  { key: "vitD", name: "Vitamin D", he: "ויטמין D", unit: "µg", group: "vitamin", fdc: [{ id: 1114 }, { id: 1110, scale: 1 / 40 }] },
  { key: "vitE", name: "Vitamin E", he: "ויטמין E", unit: "mg", group: "vitamin", fdc: [{ id: 1109 }] },
  { key: "vitK", name: "Vitamin K", he: "ויטמין K", unit: "µg", group: "vitamin", fdc: [{ id: 1185 }] },
  { key: "thiamin", name: "Thiamin (B1)", he: "תיאמין (B1)", unit: "mg", group: "vitamin", fdc: [{ id: 1165 }] },
  { key: "riboflavin", name: "Riboflavin (B2)", he: "ריבופלבין (B2)", unit: "mg", group: "vitamin", fdc: [{ id: 1166 }] },
  { key: "niacin", name: "Niacin (B3)", he: "ניאצין (B3)", unit: "mg", group: "vitamin", fdc: [{ id: 1167 }] },
  { key: "pantothenic", name: "Pantothenic acid (B5)", he: "חומצה פנטותנית (B5)", unit: "mg", group: "vitamin", fdc: [{ id: 1170 }] },
  { key: "b6", name: "Vitamin B6", he: "ויטמין B6", unit: "mg", group: "vitamin", fdc: [{ id: 1175 }] },
  // DFE (dietary folate equivalents); the plain total where SR Legacy has no DFE figure
  { key: "folate", name: "Folate", he: "חומצה פולית", unit: "µg", group: "vitamin", fdc: [{ id: 1190 }, { id: 1177 }] },
  { key: "b12", name: "Vitamin B12", he: "ויטמין B12", unit: "µg", group: "vitamin", fdc: [{ id: 1178 }] },
  { key: "choline", name: "Choline", he: "כולין", unit: "mg", group: "vitamin", fdc: [{ id: 1180 }] },

  { key: "calcium", name: "Calcium", he: "סידן", unit: "mg", group: "mineral", fdc: [{ id: 1087 }] },
  { key: "iron", name: "Iron", he: "ברזל", unit: "mg", group: "mineral", fdc: [{ id: 1089 }] },
  { key: "magnesium", name: "Magnesium", he: "מגנזיום", unit: "mg", group: "mineral", fdc: [{ id: 1090 }] },
  { key: "phosphorus", name: "Phosphorus", he: "זרחן", unit: "mg", group: "mineral", fdc: [{ id: 1091 }] },
  { key: "potassium", name: "Potassium", he: "אשלגן", unit: "mg", group: "mineral", fdc: [{ id: 1092 }] },
  { key: "sodium", name: "Sodium", he: "נתרן", unit: "mg", group: "mineral", fdc: [{ id: 1093 }] },
  { key: "zinc", name: "Zinc", he: "אבץ", unit: "mg", group: "mineral", fdc: [{ id: 1095 }] },
  { key: "copper", name: "Copper", he: "נחושת", unit: "mg", group: "mineral", fdc: [{ id: 1098 }] },
  { key: "manganese", name: "Manganese", he: "מנגן", unit: "mg", group: "mineral", fdc: [{ id: 1101 }] },
  { key: "selenium", name: "Selenium", he: "סלניום", unit: "µg", group: "mineral", fdc: [{ id: 1103 }] },

  // omega-3: ALA (the n-3 figure, else all 18:3, which is nearly all ALA in plants), EPA and DHA
  { key: "ala", name: "Omega-3 ALA", he: "אומגה 3 ALA", unit: "g", group: "fat", fdc: [{ id: 1404 }, { id: 1270 }] },
  { key: "epa", name: "Omega-3 EPA", he: "אומגה 3 EPA", unit: "g", group: "fat", fdc: [{ id: 1278 }] },
  { key: "dha", name: "Omega-3 DHA", he: "אומגה 3 DHA", unit: "g", group: "fat", fdc: [{ id: 1272 }] },
] as const satisfies readonly (Omit<Nutrient, "key"> & { key: string })[];

export type NutrientKey = (typeof NUTRIENTS)[number]["key"];
export const NUTRIENT_KEYS: NutrientKey[] = NUTRIENTS.map((n) => n.key);
export const nutrientOf = (key: NutrientKey): Nutrient => NUTRIENTS.find((n) => n.key === key)! as Nutrient;

/** Amounts of each nutrient; a missing key is unknown, not zero. */
export type Nutrients = Partial<Record<NutrientKey, number>>;

/** The food list as stored (public/foods/foods-v1.json). */
export interface FoodFile {
  v: 1;
  source: string;
  /** NUTRIENT_KEYS when it was made; each food's values are in this order. */
  nutrients: NutrientKey[];
  categories: string[];
  /** [fdcId, description, category index, values per 100 g (null = not measured), portions [amount, modifier, grams]]. */
  foods: [number, string, number, (number | null)[], [number, string, number][]][];
}

export interface Food {
  id: string;
  name: string;
  category: string;
  /** Per 100 g. */
  per100: Nutrients;
  portions: { amount: number; label: string; grams: number }[];
}

/** One stored food → a Food (`fdc:<id>`). */
export function foodFromRow(file: FoodFile, row: FoodFile["foods"][number]): Food {
  const [fdc, name, cat, values, portions] = row;
  const per100: Nutrients = {};
  file.nutrients.forEach((k, i) => { const v = values[i]; if (v != null) per100[k] = v; });
  return { id: `fdc:${fdc}`, name, category: file.categories[cat] ?? "", per100, portions: portions.map(([amount, label, grams]) => ({ amount, label, grams })) };
}

/** What `grams` of a food holds. */
export function scaleNutrients(per100: Nutrients, grams: number): Nutrients {
  const out: Nutrients = {};
  for (const k of NUTRIENT_KEYS) { const v = per100[k]; if (v != null) out[k] = (v * grams) / 100; }
  return out;
}

/** Totals of several; a nutrient unknown in every part stays unknown. */
export function addNutrients(parts: Nutrients[]): Nutrients {
  const out: Nutrients = {};
  for (const p of parts) for (const k of NUTRIENT_KEYS) { const v = p[k]; if (v != null) out[k] = (out[k] ?? 0) + v; }
  return out;
}
