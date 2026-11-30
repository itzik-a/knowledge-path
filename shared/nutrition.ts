/* The food log (PLAN.md §15), DOM- and Node-free; tests in tests/nutrition.test.ts.
   - A day is `Nutrition/YYYY/YYYY-MM-DD.md` (kind `food`, locked): `## Breakfast`-style headings (any heading is a meal)
     with list lines "- 100 g tofu", "- 2 eggs", "- 1 serving [[Shakshuka]]"; other text is kept as the day's note.
   - `Nutrition/Me.md` (locked too): `## Me` (sex, born, weight, protein per kg, calories, the supplements habit) and
     `## Supplements` ("- Vitamin D3 · 1 capsule: vitamin D 50 µg, magnesium 200 mg").
   - `.hub/nutrition/foods.json`: which food a name means (`names`), my own foods from a label (`mine`), and grams per
     one for a food counted in pieces (`grams`); one entry a line, merged entry by entry (`mergeFoods`).
   A line is read with the recipes' `parseIngredient` (so "1½ cups", "200 גרם", "שתי ביצים") and weighed with the food's
   USDA portions. */
import { COMMON_FOODS } from "./food-names.ts";
import { NUTRIENTS, addNutrients, scaleNutrients, type Food, type NutrientKey, type Nutrients } from "./nutrients.ts";
import type { Sex } from "./dri.ts";
import { fmtNumber, isHebrew, parseIngredient, perCup, readNumber, unitLabel, type UnitId } from "./recipes.ts";
import type { FoodsFile, MyFood } from "./foods-file.ts";

export * from "./foods-file.ts";

export const ME_PATH = "Nutrition/Me.md";
export const foodDayPath = (date: string) => `Nutrition/${date.slice(0, 4)}/${date}.md`;
export const foodDayDate = (path: string) => /^Nutrition\/\d{4}\/(\d{4}-\d{2}-\d{2})\.md$/.exec(path)?.[1];

export const DEFAULT_MEALS = ["Breakfast", "Lunch", "Dinner", "Snacks"];
/** The meal a time of day belongs to, for adding without choosing. */
export const mealForHour = (h: number) => (h < 11 ? "Breakfast" : h < 16 ? "Lunch" : h < 21 ? "Dinner" : "Snacks");

// ── A day ─────────────────────────────────────────────────────

export interface DayItem { line: number; text: string }
export interface Meal { title: string; /** the heading's line, -1 for lines before any heading */ line: number; items: DayItem[] }
export interface Day { meals: Meal[]; /** other text, as Markdown */ notes: string }

const HEADING = /^#{1,6}\s+(.+?)\s*#*\s*$/;
const ITEM = /^\s*[-*+]\s+(?:\[[ xX]\]\s+)?(.*\S)\s*$/;

export function parseDay(body: string): Day {
  const lines = body.split("\n");
  const meals: Meal[] = [];
  const notes: string[] = [];
  let cur: Meal | null = null;
  lines.forEach((l, i) => {
    const h = HEADING.exec(l);
    if (h) { cur = { title: h[1].trim(), line: i, items: [] }; meals.push(cur); return; }
    const it = ITEM.exec(l);
    if (it) {
      if (!cur) { cur = { title: "", line: -1, items: [] }; meals.push(cur); }
      cur.items.push({ line: i, text: it[1] });
      return;
    }
    if (l.trim()) notes.push(l);
  });
  return { meals, notes: notes.join("\n") };
}

const sameMeal = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Add list lines under a meal's heading (made where it belongs among the usual meals when it isn't there yet). */
export function addItems(body: string, meal: string, texts: string[]): string {
  const items = texts.map((t) => t.trim()).filter(Boolean).map((t) => `- ${t}`);
  if (!items.length) return body;
  const lines = body.replace(/\s+$/, "").split("\n");
  if (lines.length === 1 && !lines[0]) lines.length = 0;
  const day = parseDay(lines.join("\n"));
  const m = day.meals.find((x) => x.line >= 0 && sameMeal(x.title, meal));
  if (m) {
    const after = m.items.length ? m.items[m.items.length - 1].line : m.line;
    lines.splice(after + 1, 0, ...items);
    return lines.join("\n") + "\n";
  }
  const block = [`## ${meal.trim()}`, ...items];
  // before the first heading that comes later among the usual meals, else at the end
  const at = DEFAULT_MEALS.findIndex((x) => sameMeal(x, meal));
  const later = at < 0 ? undefined : day.meals.find((x) => x.line >= 0 && DEFAULT_MEALS.findIndex((y) => sameMeal(y, x.title)) > at);
  if (later) { lines.splice(later.line, 0, ...block, ""); return lines.join("\n") + "\n"; }
  return [...lines, ...(lines.length ? [""] : []), ...block].join("\n") + "\n";
}

/** Change a list line's text (keeping its marker), or remove it (`text` null); a meal left empty keeps its heading. */
export function setItem(body: string, line: number, text: string | null): string {
  const lines = body.split("\n");
  const m = ITEM.exec(lines[line] ?? "");
  if (!m) return body;
  if (text == null || !text.trim()) lines.splice(line, 1);
  else lines[line] = lines[line].slice(0, lines[line].length - lines[line].trimStart().length) + lines[line].trimStart().replace(/^([-*+]\s+(?:\[[ xX]\]\s+)?).*$/, `$1${text.trim()}`);
  return lines.join("\n");
}

// ── A line ────────────────────────────────────────────────────

/** Words for a piece of something, English and Hebrew → the word USDA's portions use. */
const PIECES: [RegExp, string][] = [
  [/^(?:slices?|פרוס(?:ה|ות))$/, "slice"],
  [/^(?:pieces?|pcs?|חתיכ(?:ה|ות)|יחיד(?:ה|ות))$/, "piece"],
  [/^(?:cloves?|שן|שיני)$/, "clove"],
  [/^(?:fillets?|פילה)$/, "fillet"],
  [/^(?:cans?|קופס(?:ה|ות)|פחי(?:ת|ות))$/, "can"],
  [/^(?:scoops?|סקופ(?:ים)?|מצקת)$/, "scoop"],
  [/^(?:leaf|leaves|עלה|עלים)$/, "leaf"],
  [/^(?:stalks?|גבעול(?:ים)?)$/, "stalk"],
  [/^(?:sticks?)$/, "stick"],
  [/^(?:bars?)$/, "bar"],
  [/^(?:handfuls?|חופן|חופנים)$/, "handful"],
  [/^(?:large|גדול(?:ה|ות|ים)?)$/, "large"],
  [/^(?:medium|בינוני(?:ת|ות|ים)?)$/, "medium"],
  [/^(?:small|קטן|קטנ(?:ה|ות|ים))$/, "small"],
];

export type LineRead =
  | { kind: "recipe"; servings: number; target: string }
  | { kind: "food"; amount: number; unit?: UnitId; piece?: string; name: string };

/** A day's line: a recipe ("1 serving [[Shakshuka]]", "½ [[Shakshuka]]") or an amount of a food. */
export function readLine(text: string): LineRead {
  const r = /^(.*?)\[\[([^\]|#]+)[^\]]*\]\]/.exec(text);
  if (r) {
    const n = readNumber(r[1].trim());
    return { kind: "recipe", servings: n && n.n > 0 ? n.n : 1, target: r[2].trim() };
  }
  const ing = parseIngredient(text);
  const amount = ing.qty ? (ing.qty.to != null ? (ing.qty.n + ing.qty.to) / 2 : ing.qty.n) : 1;
  let name = ing.name;
  let piece: string | undefined;
  if (!ing.unit) {
    const [first, ...rest] = name.split(" ");
    const hit = PIECES.find(([re]) => re.test(first));
    if (hit && rest.length) { piece = hit[1]; name = rest.join(" ").replace(/^(?:of|של)\s+/, ""); }
    else {
      // "ביצה גדולה": a size after the noun
      const last = name.split(" ").pop()!;
      const after = PIECES.find(([re, w]) => re.test(last) && (w === "large" || w === "medium" || w === "small"));
      if (after && name.includes(" ")) { piece = after[1]; name = name.slice(0, name.lastIndexOf(" ")); }
    }
  }
  return { kind: "food", amount, unit: ing.unit, piece, name };
}

/** An amount for a line: what's weighed exactly as given (300 g, 57 g, 1.25 kg), counts and cups as fractions (1½). */
function amountNum(n: number, unit?: UnitId): string {
  return unit && /^(?:g|ml|kg|l|oz|lb|floz)$/.test(unit) ? String(Math.round(n * 100) / 100) : fmtNumber(n, unit);
}

/** The same line with another amount, its unit and food kept: "100 g tofu" → "300 g tofu", "2 eggs" → "3 eggs",
    "1 serving [[Shakshuka]]" → "2 servings [[Shakshuka]]", "200 גרם חזה עוף" → "250 גרם חזה עוף". */
export function lineWithAmount(text: string, amount: number): string {
  const t = text.trim();
  const r = /^(.*?)(\[\[.*)$/.exec(t);
  if (r) {
    const before = r[1].trim();
    const num = readNumber(before);
    const word = (num ? before.slice(num.len) : before).trim();
    const unit = /^servings?$/i.test(word) ? (amount === 1 ? "serving" : "servings") : word;
    return `${amountNum(amount)}${unit ? ` ${unit}` : ""} ${r[2]}`;
  }
  const ing = parseIngredient(t);
  if (!ing.qty) return `${amountNum(amount)} ${t}`;
  const he = isHebrew(t);
  const amt = ing.unit ? `${amountNum(amount, ing.unit)} ${unitLabel(ing.unit, amount, he)}` : amountNum(amount);
  return `${ing.pre}${amt} ${ing.rest}`.trim();
}

/** Steps for the amount's − and +: 50 g, a quarter kilo, half a cup, one of a count. */
export function amountStep(read: LineRead): number {
  if (read.kind === "recipe") return 0.5;
  switch (read.unit) {
    case "g": case "ml": return read.amount < 100 ? 10 : 50;
    case "kg": case "l": return 0.25;
    case "cup": case "lb": case "pint": case "quart": return 0.5;
    default: return 1;
  }
}

const ML: Partial<Record<UnitId, number>> = { tsp: 5, tbsp: 15, cup: 240, floz: 29.57, pint: 473, quart: 946, ml: 1, l: 1000 };
const GRAMS: Partial<Record<UnitId, number>> = { g: 1, kg: 1000, oz: 28.35, lb: 453.6, stick: 113, pinch: 0.36 };
const VOLUME_LABEL = /^(?:cups?|tbsps?|tablespoons?|tsps?|teaspoons?|fl oz|oz|lbs?|pounds?|g|grams?|ml|quarts?|pints?|liters?)\b/i;
const fmtG = (g: number) => (g >= 10 ? String(Math.round(g)) : String(Math.round(g * 10) / 10));

/** Grams in one of a portion: `[1, "large", 50]` → 50. */
const per = (p: Food["portions"][number]) => p.grams / (p.amount || 1);

export interface Weighed { grams: number; /** how it was weighed: "1 large = 50 g" */ how?: string }

/** How many grams a food line is, or null when it can't be told (then the app asks, and remembers `unitGrams`). */
export function gramsOf(read: Extract<LineRead, { kind: "food" }>, food: Pick<Food, "portions"> & { name?: string }, unitGrams?: number): Weighed | null {
  const n = read.amount;
  if (read.unit && GRAMS[read.unit] != null) return { grams: n * GRAMS[read.unit]! };
  if (read.unit && ML[read.unit] != null) {
    const ml = n * ML[read.unit]!;
    const cup = food.portions.find((p) => /^cups?\b/i.test(p.label));
    if (cup) return { grams: (ml * per(cup)) / 240, how: `1 cup = ${fmtG(per(cup))} g` };
    const tbsp = food.portions.find((p) => /^(?:tbsp|tablespoon)/i.test(p.label));
    if (tbsp) return { grams: (ml * per(tbsp)) / 15, how: `1 tbsp = ${fmtG(per(tbsp))} g` };
    const tsp = food.portions.find((p) => /^(?:tsp|teaspoon)/i.test(p.label));
    if (tsp) return { grams: (ml * per(tsp)) / 5, how: `1 tsp = ${fmtG(per(tsp))} g` };
    const pc = perCup(read.name);
    if (pc) return { grams: (ml * pc.g) / 240, how: `1 cup = ${pc.g} g` };
    return { grams: ml, how: "1 ml = 1 g" };
  }
  if (read.piece) {
    const p = food.portions.find((x) => x.label.toLowerCase().split(/[\s,(]/)[0] === read.piece || x.label.toLowerCase().startsWith(read.piece + " "));
    if (p) return { grams: n * per(p), how: `1 ${p.label} = ${fmtG(per(p))} g` };
  }
  if (unitGrams) return { grams: n * unitGrams, how: `1 = ${fmtG(unitGrams)} g` };
  // a handful has no USDA portion: about 30 g (greens, nuts, berries)
  if (read.piece === "handful") return { grams: n * 30, how: "1 handful ≈ 30 g" };
  // a count: USDA's own first piece when it's a plain size (eggs: "large"), else a medium one, else a whole fruit,
  // else the first piece without a size ("pita", "clove", "slice"), else the first piece
  const pieces = food.portions.filter((p) => !VOLUME_LABEL.test(p.label) && !/^NLEA/i.test(p.label));
  const sized = /\b(?:small|large|extra|mini|jumbo|cherry)\b/i;
  const pick = (pieces[0] && /^(?:large|medium)$/i.test(pieces[0].label) ? pieces[0] : undefined)
    ?? pieces.find((p) => /\bmedium\b/i.test(p.label)) ?? pieces.find((p) => /^(?:fruit|whole)\b/i.test(p.label))
    ?? pieces.find((p) => !sized.test(p.label)) ?? pieces[0];
  if (pick) return { grams: n * per(pick), how: `1 ${pick.label} = ${fmtG(per(pick))} g` };
  return null;
}

// ── Names → foods ─────────────────────────────────────────────

/** A name as looked up: lower case, single spaces, one kind of geresh and quote. */
export const foodKey = (s: string) => s.toLowerCase().replace(/[’'׳]/g, "׳").replace(/[״"]/g, "״").replace(/\s+/g, " ").replace(/[.,;:!]+$/, "").trim();

let common: Map<string, number> | null = null;
/** The common foods by every name they go by. */
export function commonByName(): Map<string, number> {
  if (common) return common;
  common = new Map();
  for (const c of COMMON_FOODS) for (const n of [c.en, c.he, ...(c.also ?? [])]) common.set(foodKey(n), c.fdc);
  return common;
}

/** The food a name means: my own choice first, then the common foods; English plurals tried as singulars. */
export function resolveName(name: string, foods: FoodsFile): string | undefined {
  const k = foodKey(name);
  const tries = [k, k.replace(/ies$/, "y"), k.replace(/es$/, ""), k.replace(/s$/, "")];
  for (const t of tries) if (foods.names[t]) return foods.names[t];
  const c = commonByName();
  for (const t of tries) if (c.has(t)) return `fdc:${c.get(t)}`;
  return undefined;
}

/** My own food as a Food. */
export const myFood = (id: string, f: MyFood): Food => ({ id, name: f.name, category: "My foods", per100: f.per100, portions: f.unitGrams ? [{ amount: 1, label: "piece", grams: f.unitGrams }] : [] });

// ── Working a day out ─────────────────────────────────────────

export interface LineResult {
  text: string;
  line: number;
  read: LineRead;
  /** the food (or the recipe's path) */
  foodId?: string;
  food?: Food;
  recipe?: string;
  weighed?: Weighed;
  nutrients?: Nutrients;
  /** what's missing: which food it is, how much it weighs, or the recipe */
  problem?: "food" | "amount" | "recipe";
}

export interface Ctx {
  foods: FoodsFile;
  food: (id: string) => Food | undefined;
  /** a recipe by its [[link]]: its path and nutrition per serving (undefined: no such recipe) */
  recipe?: (target: string) => { path: string; perServing: Nutrients } | undefined;
}

export function lineResult(text: string, line: number, ctx: Ctx): LineResult {
  const read = readLine(text);
  if (read.kind === "recipe") {
    const r = ctx.recipe?.(read.target);
    if (!r) return { text, line, read, problem: "recipe" };
    const nutrients: Nutrients = {};
    for (const [k, v] of Object.entries(r.perServing) as [NutrientKey, number][]) nutrients[k] = v * read.servings;
    return { text, line, read, recipe: r.path, nutrients };
  }
  const foodId = resolveName(read.name, ctx.foods);
  const food = foodId ? ctx.food(foodId) : undefined;
  if (!foodId || !food) return { text, line, read, problem: "food" };
  const weighed = gramsOf(read, food, ctx.foods.grams[foodId] ?? ctx.foods.mine[foodId.replace(/^my:/, "")]?.unitGrams);
  if (!weighed) return { text, line, read, foodId, food, problem: "amount" };
  return { text, line, read, foodId, food, weighed, nutrients: scaleNutrients(food.per100, weighed.grams) };
}

export interface MealResult { title: string; line: number; items: LineResult[]; total: Nutrients }
export interface DayResult { meals: MealResult[]; total: Nutrients; items: LineResult[]; notes: string }

export function dayResult(body: string, ctx: Ctx): DayResult {
  const day = parseDay(body);
  const meals = day.meals.map((m) => {
    const items = m.items.map((it) => lineResult(it.text, it.line, ctx));
    return { title: m.title, line: m.line, items, total: addNutrients(items.map((i) => i.nutrients ?? {})) };
  });
  const items = meals.flatMap((m) => m.items);
  return { meals, items, total: addNutrients(items.map((i) => i.nutrients ?? {})), notes: day.notes };
}

/** A recipe's nutrition per serving from its ingredient lines, and the ones it couldn't count. */
export function recipePerServing(ingredients: string[], servings: number | undefined, ctx: Ctx): { perServing: Nutrients; missing: LineResult[]; counted: number } {
  const res = ingredients.map((t, i) => lineResult(t, i, { ...ctx, recipe: undefined }));
  const total = addNutrients(res.map((r) => r.nutrients ?? {}));
  const s = servings && servings > 0 ? servings : 1;
  const perServing: Nutrients = {};
  for (const [k, v] of Object.entries(total) as [NutrientKey, number][]) perServing[k] = v / s;
  // salt "to taste", water: no amount and nothing in it are fine to skip
  const missing = res.filter((r) => r.problem && !/^(?:water|מים|salt to taste|מלח לפי הטעם)$/i.test(r.read.kind === "food" ? r.read.name : ""));
  return { perServing, missing, counted: res.length - missing.length };
}

/** The average of days with something logged (empty days don't count). */
export function averageDays(days: Nutrients[]): { avg: Nutrients; days: number } {
  const logged = days.filter((d) => Object.keys(d).length);
  const sum = addNutrients(logged);
  const avg: Nutrients = {};
  for (const [k, v] of Object.entries(sum) as [NutrientKey, number][]) avg[k] = v / logged.length;
  return { avg, days: logged.length };
}

// ── Me.md ─────────────────────────────────────────────────────

export interface Supplement { line: number; text: string; name: string; dose?: string; nutrients: Nutrients; /** parts it couldn't read */ unread: string[] }
export interface Me {
  sex?: Sex;
  born?: number;
  weight?: number;
  proteinPerKg?: number;
  calories?: number;
  /** the habit whose ticked days count the supplements (its name) */
  habit?: string;
  supplements: Supplement[];
}

const NUTRIENT_NAMES: [string, NutrientKey][] = (() => {
  const out: [string, NutrientKey][] = [];
  for (const n of NUTRIENTS) {
    const base = n.name.toLowerCase();
    out.push([base, n.key], [n.he.toLowerCase(), n.key], [n.key.toLowerCase(), n.key]);
    const paren = /\(([^)]+)\)/.exec(base)?.[1];
    if (paren) out.push([paren, n.key], [`vitamin ${paren}`, n.key], [base.replace(/\s*\([^)]*\)/, ""), n.key]);
    const v = /^vitamin (\S+)$/.exec(base)?.[1];
    if (v) out.push([v, n.key], [`vit ${v}`, n.key], [`vit. ${v}`, n.key]);
  }
  out.push(["d3", "vitD"], ["d2", "vitD"], ["vitamin d3", "vitD"], ["vitamin d2", "vitD"], ["k1", "vitK"], ["k2", "vitK"], ["vitamin k2", "vitK"],
    ["folic acid", "folate"], ["methylfolate", "folate"], ["ascorbic acid", "vitC"], ["cobalamin", "b12"], ["methylcobalamin", "b12"],
    ["epa", "epa"], ["dha", "dha"], ["mg", "magnesium"], ["zn", "zinc"], ["fe", "iron"], ["ca", "calcium"], ["se", "selenium"], ["k", "potassium"],
    ["ויטמין די", "vitD"], ["אבץ", "zinc"], ["ברזל", "iron"], ["מגנזיום", "magnesium"], ["סידן", "calcium"]);
  return out.sort((a, b) => b[0].length - a[0].length);
})();

export function nutrientByName(s: string): NutrientKey | undefined {
  const k = s.toLowerCase().replace(/\s+/g, " ").trim();
  return NUTRIENT_NAMES.find(([n]) => n === k)?.[1];
}

const UNIT_FACTOR: Record<string, Record<string, number>> = {
  // to the nutrient's unit
  "µg": { "µg": 1, mcg: 1, ug: 1, "מק״ג": 1, mg: 1000, g: 1e6 },
  mg: { mg: 1, "מ״ג": 1, "µg": 0.001, mcg: 0.001, ug: 0.001, g: 1000 },
  g: { g: 1, "גרם": 1, mg: 0.001, "µg": 1e-6, mcg: 1e-6 },
};

/** "vitamin D 50 µg" → vitD 50; IU for vitamins D (÷ 40), A (× 0.3, as retinol) and E (× 0.67); folic acid as DFE (× 1.7). */
function readPart(part: string): [NutrientKey, number] | null {
  const m = /^(.+?)\s+(\d[\d,]*(?:\.\d+)?)\s*(µg|mcg|ug|mg|g|iu|מק["״]ג|מ["״]ג|גרם)?$/i.exec(part.trim());
  if (!m) return null;
  const name = m[1].trim().toLowerCase();
  const key = nutrientByName(name);
  if (!key) return null;
  let v = Number(m[2].replace(/,/g, ""));
  const unit = (m[3] ?? NUTRIENTS.find((n) => n.key === key)!.unit).toLowerCase().replace(/"/g, "״");
  if (unit === "iu") {
    if (key === "vitD") v /= 40; else if (key === "vitA") v *= 0.3; else if (key === "vitE") v *= 0.67; else return null;
  } else {
    const f = UNIT_FACTOR[NUTRIENTS.find((n) => n.key === key)!.unit]?.[unit];
    if (f == null) return null;
    v *= f;
  }
  if (name === "folic acid") v *= 1.7;
  return [key, v];
}

export function parseSupplement(text: string, line = 0): Supplement {
  const colon = text.indexOf(":");
  const head = colon >= 0 ? text.slice(0, colon) : text;
  const [name, dose] = head.split(/\s+[·•]\s+/);
  const nutrients: Nutrients = {};
  const unread: string[] = [];
  if (colon >= 0) for (const part of text.slice(colon + 1).split(/\s*[;,]\s*(?!\d{3}\b)/).filter((p) => p.trim())) {
    const r = readPart(part);
    if (r) nutrients[r[0]] = (nutrients[r[0]] ?? 0) + r[1]; else unread.push(part.trim());
  }
  return { line, text, name: name.trim(), dose: dose?.trim() || undefined, nutrients, unread };
}

const ME_KEYS: [RegExp, keyof Omit<Me, "supplements">][] = [
  [/^(?:sex|gender|מין)$/i, "sex"], [/^(?:born|year of birth|birth year|שנת לידה|נולד(?:ה|תי)?)$/i, "born"], [/^(?:weight|משקל)$/i, "weight"],
  [/^(?:protein|חלבון)$/i, "proteinPerKg"], [/^(?:calories|kcal|קלוריות)$/i, "calories"], [/^(?:supplements habit|habit|הרגל)$/i, "habit"],
];

export function parseMe(body: string): Me {
  const me: Me = { supplements: [] };
  let sec: "me" | "supp" | null = null;
  body.split("\n").forEach((l, i) => {
    const h = HEADING.exec(l);
    if (h) { sec = /suppl|תוספ/i.test(h[1]) ? "supp" : "me"; return; }
    const it = ITEM.exec(l);
    if (!it) return;
    if (sec === "supp") { me.supplements.push(parseSupplement(it[1], i)); return; }
    const kv = /^([^:]+):\s*(.*)$/.exec(it[1]);
    if (!kv) return;
    const key = ME_KEYS.find(([re]) => re.test(kv[1].trim()))?.[1];
    const v = kv[2].trim();
    const num = Number(/\d+(?:[.,]\d+)?/.exec(v)?.[0]?.replace(",", "."));
    if (key === "sex") me.sex = /^(?:m|male|man|זכר|גבר)/i.test(v) ? "male" : /^(?:f|female|woman|נקבה|אישה)/i.test(v) ? "female" : undefined;
    else if (key === "habit") me.habit = /\[\[([^\]|#]+)/.exec(v)?.[1].trim() ?? (v || undefined);
    else if (key && Number.isFinite(num) && num > 0) me[key] = num;
  });
  return me;
}

/** Me.md's body as the app writes it. */
export function meBody(me: Omit<Me, "supplements"> & { supplements: string[] }): string {
  const lines = ["## Me"];
  if (me.sex) lines.push(`- Sex: ${me.sex}`);
  if (me.born) lines.push(`- Born: ${me.born}`);
  if (me.weight) lines.push(`- Weight: ${me.weight} kg`);
  if (me.proteinPerKg) lines.push(`- Protein: ${me.proteinPerKg} g/kg`);
  if (me.calories) lines.push(`- Calories: ${me.calories}`);
  if (me.habit) lines.push(`- Supplements habit: [[${me.habit}]]`);
  lines.push("", "## Supplements", ...me.supplements.map((s) => s.trim()).filter(Boolean).map((s) => `- ${s}`));
  return lines.join("\n") + "\n";
}

export const supplementsTotal = (me: Me) => addNutrients(me.supplements.map((s) => s.nutrients));

/** Split typed text into lines: new lines, and commas that aren't inside a number ("1,5 cups"). */
export const splitEntry = (s: string) => s.split(/\n|,(?!\d)|;/).map((x) => x.trim()).filter(Boolean);
