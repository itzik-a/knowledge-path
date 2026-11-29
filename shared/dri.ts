/* Daily targets for an adult (PLAN.md §15): the National Academies' Dietary Reference Intakes, as in their summary
   tables (and NIH's Office of Dietary Supplements fact sheets): the RDA, else the AI, by sex and age band (19–30,
   31–50, 51–70, 71+), and the tolerable upper intake level (UL). Potassium and sodium are the 2019 update (sodium's
   2300 mg is the "reduce intake above" level, CDRR). EPA + DHA has no DRI: 250 mg is EFSA's adequate intake, marked as
   a guide. Protein is grams per kg of body weight (the RDA is 0.8; the user's default 1.2). Under 19, pregnancy and
   breastfeeding have other values and aren't covered: under 19 gets the 19–30 values, with `young: true`.
   DOM- and Node-free; tests in tests/dri.test.ts. */
import type { NutrientKey, Nutrients } from "./nutrients.ts";

export type Sex = "male" | "female";
export interface Profile {
  sex: Sex;
  /** Years. */
  age: number;
  /** kg; without it protein falls back to the RDA for a reference adult (56 g men, 46 g women). */
  weight?: number;
  /** Grams of protein per kg of body weight. */
  proteinPerKg?: number;
  /** kcal; no default. */
  calories?: number;
}

export const DEFAULT_PROTEIN_PER_KG = 1.2;

/** A target to reach (`RDA`, `AI`, `guide`) and, where there is one, a level not to go over. */
export interface Target {
  amount: number;
  kind: "RDA" | "AI" | "guide" | "goal";
  /** The UL; `ulFrom: "supplements"` when it applies only to supplements and fortified food (magnesium, niacin,
      folic acid, vitamin E, preformed vitamin A), so food alone isn't checked against it. */
  ul?: number;
  ulFrom?: "all" | "supplements";
  /** A level to stay under (sodium's CDRR), not a target to reach. */
  limit?: number;
}

/** What a target can be on: a nutrient, or EPA + DHA together. */
export type TargetKey = NutrientKey | "epaDha";

/** The amount a target is measured on (EPA + DHA added up; unknown stays unknown). */
export function amountFor(n: Nutrients, key: TargetKey): number | undefined {
  if (key === "epaDha") return n.epa == null && n.dha == null ? undefined : (n.epa ?? 0) + (n.dha ?? 0);
  return n[key];
}

type Band = 0 | 1 | 2 | 3; // 19–30, 31–50, 51–70, 71+
const bandOf = (age: number): Band => (age <= 30 ? 0 : age <= 50 ? 1 : age <= 70 ? 2 : 3);

/** [men, women] by band, or one value for all. */
type PerBand = readonly [number, number, number, number];
type Val = number | { m: number | PerBand; f: number | PerBand };
const pick = (v: Val, sex: Sex, b: Band): number => {
  if (typeof v === "number") return v;
  const s = sex === "male" ? v.m : v.f;
  return typeof s === "number" ? s : s[b];
};

interface Row { kind: Target["kind"]; amount: Val; ul?: number | PerBand; ulFrom?: "all" | "supplements"; limit?: number }

/** In each nutrient's unit (shared/nutrients.ts): g, mg or µg. */
const TABLE: Partial<Record<TargetKey, Row>> = {
  fiber: { kind: "AI", amount: { m: [38, 38, 30, 30], f: [25, 25, 21, 21] } },

  vitA: { kind: "RDA", amount: { m: 900, f: 700 }, ul: 3000, ulFrom: "supplements" },
  vitC: { kind: "RDA", amount: { m: 90, f: 75 }, ul: 2000, ulFrom: "all" },
  vitD: { kind: "RDA", amount: { m: [15, 15, 15, 20], f: [15, 15, 15, 20] }, ul: 100, ulFrom: "all" },
  vitE: { kind: "RDA", amount: 15, ul: 1000, ulFrom: "supplements" },
  vitK: { kind: "AI", amount: { m: 120, f: 90 } },
  thiamin: { kind: "RDA", amount: { m: 1.2, f: 1.1 } },
  riboflavin: { kind: "RDA", amount: { m: 1.3, f: 1.1 } },
  niacin: { kind: "RDA", amount: { m: 16, f: 14 }, ul: 35, ulFrom: "supplements" },
  pantothenic: { kind: "AI", amount: 5 },
  b6: { kind: "RDA", amount: { m: [1.3, 1.3, 1.7, 1.7], f: [1.3, 1.3, 1.5, 1.5] }, ul: 100, ulFrom: "all" },
  folate: { kind: "RDA", amount: 400, ul: 1000, ulFrom: "supplements" },
  b12: { kind: "RDA", amount: 2.4 },
  choline: { kind: "AI", amount: { m: 550, f: 425 }, ul: 3500, ulFrom: "all" },

  calcium: { kind: "RDA", amount: { m: [1000, 1000, 1000, 1200], f: [1000, 1000, 1200, 1200] }, ul: [2500, 2500, 2000, 2000], ulFrom: "all" },
  iron: { kind: "RDA", amount: { m: 8, f: [18, 18, 8, 8] }, ul: 45, ulFrom: "all" },
  magnesium: { kind: "RDA", amount: { m: [400, 420, 420, 420], f: [310, 320, 320, 320] }, ul: 350, ulFrom: "supplements" },
  phosphorus: { kind: "RDA", amount: 700, ul: [4000, 4000, 4000, 3000], ulFrom: "all" },
  potassium: { kind: "AI", amount: { m: 3400, f: 2600 } },
  sodium: { kind: "AI", amount: 1500, limit: 2300 },
  zinc: { kind: "RDA", amount: { m: 11, f: 8 }, ul: 40, ulFrom: "all" },
  copper: { kind: "RDA", amount: 0.9, ul: 10, ulFrom: "all" },
  manganese: { kind: "AI", amount: { m: 2.3, f: 1.8 }, ul: 11, ulFrom: "all" },
  selenium: { kind: "RDA", amount: 55, ul: 400, ulFrom: "all" },

  ala: { kind: "AI", amount: { m: 1.6, f: 1.1 } },
  epaDha: { kind: "guide", amount: 0.25 },
};

export interface Targets {
  /** Every nutrient with a target; others (fat, carbs, sugars, saturated fat) have none and are shown as amounts. */
  targets: Partial<Record<TargetKey, Target>>;
  /** Under 19: adult values used, which may not fit. */
  young: boolean;
}

export function targetsFor(p: Profile): Targets {
  const b = bandOf(p.age);
  const targets: Partial<Record<TargetKey, Target>> = {};
  for (const [key, row] of Object.entries(TABLE) as [TargetKey, Row][]) {
    const t: Target = { amount: pick(row.amount, p.sex, b), kind: row.kind };
    if (row.ul != null) { t.ul = typeof row.ul === "number" ? row.ul : row.ul[b]; t.ulFrom = row.ulFrom ?? "all"; }
    if (row.limit != null) t.limit = row.limit;
    targets[key] = t;
  }
  targets.protein = p.weight
    ? { amount: round1(p.weight * (p.proteinPerKg ?? DEFAULT_PROTEIN_PER_KG)), kind: "goal" }
    : { amount: p.sex === "male" ? 56 : 46, kind: "RDA" };
  if (p.calories) targets.kcal = { amount: p.calories, kind: "goal" };
  return { targets, young: p.age < 19 };
}

const round1 = (x: number) => Math.round(x * 10) / 10;

/** How far along a target an amount is, for the bars: the share of the target, and whether it's over the limit or
    the UL. A UL that applies only to supplements is checked against `fromSupplements`, the part of the amount that
    came from them (food alone never goes over it). */
export function progress(amount: number | undefined, t: Target, fromSupplements = 0): { share?: number; over?: "ul" | "limit" } {
  if (amount == null) return {};
  const share = amount / t.amount;
  if (t.limit != null && amount > t.limit) return { share, over: "limit" };
  if (t.ul != null && (t.ulFrom === "supplements" ? fromSupplements : amount) > t.ul) return { share, over: "ul" };
  return { share };
}
