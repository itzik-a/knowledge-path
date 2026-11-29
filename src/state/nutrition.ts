/* The food log in the app (PLAN.md §15; the format is shared/nutrition.ts): the food list (loaded on first use from
   public/foods/foods-v1.json, kept by the service worker for offline), food search, `.hub/nutrition/foods.json` (which
   food a name means, my own foods), a day and a week worked out, Me.md, and the changes (each with Undo). Day notes and
   Me.md are locked from creation (`private: true`): the sync never sends them in the clear. */
import { useEffect, useMemo, useState } from "react";
import MiniSearch from "minisearch";
import { resolve, type Doc, type Index } from "../../shared/index.ts";
import { COMMON_FOODS } from "../../shared/food-names.ts";
import { addNutrients, foodFromRow, type Food, type FoodFile, type Nutrients } from "../../shared/nutrients.ts";
import {
  addItems, averageDays, dayResult, foodDayPath, FOODS_PATH, foodKey, ME_PATH, meBody, myFood, parseFoods, parseMe,
  recipePerServing, serializeFoods, setItem, supplementsTotal, type Ctx, type DayResult, type FoodsFile, type Me, type MyFood,
} from "../../shared/nutrition.ts";
import { targetsFor, type Targets } from "../../shared/dri.ts";
import { allIngredients, parseRecipe, recipeOf } from "../../shared/recipes.ts";
import { sealedPayload } from "../../shared/private.ts";
import { setBody, setFrontmatter, splitFrontmatter, todayISO } from "../../shared/vault.ts";
import { addDays } from "../lib/dates";
import { showToast } from "../lib/toast";
import { readFile, removeFile, useIndex, useVault, writeFile } from "./store";

// ── The food list ─────────────────────────────────────────────

export interface FoodDb { byId: Map<string, Food>; ms: MiniSearch<{ id: string; name: string; names: string; category: string }>; common: Map<string, string[]> }

let db: FoodDb | null = null;
let loading: Promise<FoodDb> | null = null;
const dbListeners = new Set<() => void>();

export function loadFoods(): Promise<FoodDb> {
  if (db) return Promise.resolve(db);
  loading ??= (async () => {
    const res = await fetch(new URL("foods/foods-v1.json", document.baseURI));
    if (!res.ok) throw new Error(`The food list didn't load (${res.status})`);
    const file = (await res.json()) as FoodFile;
    const byId = new Map<string, Food>();
    for (const row of file.foods) { const f = foodFromRow(file, row); byId.set(f.id, f); }
    // the common foods' own names (English, Hebrew, other names) are what search ranks first
    const common = new Map<string, string[]>();
    for (const c of COMMON_FOODS) common.set(`fdc:${c.fdc}`, [c.en, c.he, ...(c.also ?? [])]);
    const ms = new MiniSearch<{ id: string; name: string; names: string; category: string }>({
      fields: ["names", "name", "category"],
      storeFields: [],
      searchOptions: { boost: { names: 6, name: 1, category: 0.3 }, prefix: true, fuzzy: 0.15, combineWith: "AND" },
      tokenize: (s) => s.split(/[^\p{L}\p{N}׳״']+/u).filter(Boolean),
      processTerm: (t) => t.toLowerCase().replace(/[֑-ׇ]/g, "").replace(/['’]/g, "׳"),
    });
    ms.addAll([...byId.values()].map((f) => ({ id: f.id, name: f.name, names: (common.get(f.id) ?? []).join(" · "), category: f.category })));
    db = { byId, ms, common };
    dbListeners.forEach((l) => l());
    return db;
  })();
  loading.catch(() => { loading = null; });
  return loading;
}

/** The food list, loading it on first use; `error` when it couldn't be fetched (offline before it was ever kept). */
export function useFoodDb(): { db: FoodDb | null; error?: string } {
  const [, tick] = useState(0);
  const [error, setError] = useState<string>();
  useEffect(() => {
    const l = () => tick((n) => n + 1);
    dbListeners.add(l);
    if (!db) loadFoods().catch((e: Error) => setError(e.message));
    return () => { dbListeners.delete(l); };
  }, []);
  return { db, error };
}

/** A food's short name: the common name when it has one ("tofu"), else USDA's. */
export const shortName = (d: FoodDb | null, f: Food) => d?.common.get(f.id)?.[0] ?? f.name;
/** Its Hebrew name, when it has one. */
export const hebrewName = (d: FoodDb | null, f: Food) => d?.common.get(f.id)?.[1];

/** Foods for a name: my own foods by name first, then the list (common names ranked first). */
export function searchFoods(d: FoodDb, foods: FoodsFile, q: string, limit = 30): Food[] {
  const s = foodKey(q);
  if (!s) return [];
  const mine = Object.entries(foods.mine).filter(([, f]) => foodKey(f.name).includes(s)).map(([id, f]) => myFood(`my:${id}`, f));
  let hits = d.ms.search(s);
  if (!hits.length) hits = d.ms.search(s, { combineWith: "OR" });
  return [...mine, ...hits.slice(0, limit).map((h) => d.byId.get(h.id as string)!).filter(Boolean)];
}

// ── foods.json ────────────────────────────────────────────────

export function useFoodsFile(): FoodsFile {
  const v = useVault();
  const text = readFile(FOODS_PATH);
  return useMemo(() => parseFoods(text), [text, v.version]); // eslint-disable-line react-hooks/exhaustive-deps
}
const foodsNow = () => parseFoods(readFile(FOODS_PATH));
const saveFoods = (f: FoodsFile) => writeFile(FOODS_PATH, serializeFoods(f));

/** Remember which food a name means (from now on, on every device). */
export function setFoodName(name: string, id: string) {
  const f = foodsNow();
  f.names[foodKey(name)] = id;
  saveFoods(f);
}

/** How many grams one of a food is, for counts its portions don't cover. */
export function setUnitGrams(id: string, grams: number) {
  const f = foodsNow();
  f.grams[id] = grams;
  saveFoods(f);
}

/** Save my own food (from a label), named so lines with that name find it; returns its id. */
export function saveMyFood(food: MyFood, id?: string): string {
  const f = foodsNow();
  const key = id?.replace(/^my:/, "") ?? Date.now().toString(36);
  f.mine[key] = food;
  f.names[foodKey(food.name)] = `my:${key}`;
  saveFoods(f);
  return `my:${key}`;
}

export function removeMyFood(id: string) {
  const before = readFile(FOODS_PATH) ?? "";
  const f = foodsNow();
  const key = id.replace(/^my:/, "");
  delete f.mine[key];
  for (const [n, v] of Object.entries(f.names)) if (v === id) delete f.names[n];
  saveFoods(f);
  showToast("Removed", { label: "Undo", run: () => writeFile(FOODS_PATH, before) });
}

// ── Working days out ──────────────────────────────────────────

/** The context a line is worked out in: the food list, my names and foods, and recipes (per serving, cached). */
export function makeCtx(d: FoodDb, foods: FoodsFile, ix: Index): Ctx {
  const base: Ctx = {
    foods,
    food: (id) => (id.startsWith("my:") ? (foods.mine[id.slice(3)] ? myFood(id, foods.mine[id.slice(3)]) : undefined) : d.byId.get(id)),
  };
  return { ...base, recipe: (target) => { const p = resolve(ix, target, ""); const doc = p ? ix.docs.get(p) : undefined; return doc?.kind === "recipe" ? { path: doc.path, perServing: recipeNutrition(doc, base).perServing } : undefined; } };
}

const recipeCache = new WeakMap<Doc, { foods: FoodsFile; r: ReturnType<typeof recipePerServing> }>();
/** A recipe's nutrition per serving (cached per version of the recipe and of foods.json). */
export function recipeNutrition(doc: Doc, ctx: Ctx) {
  const hit = recipeCache.get(doc);
  if (hit && hit.foods === ctx.foods) return hit.r;
  const r = recipePerServing(allIngredients(parseRecipe(doc.body)).map((i) => i.text), recipeOf(doc.fm).servings, ctx);
  recipeCache.set(doc, { foods: ctx.foods, r });
  return r;
}

export function useMe(): { me: Me; doc?: Doc; sealed: boolean } {
  const ix = useIndex();
  const doc = ix.docs.get(ME_PATH);
  return useMemo(() => ({ me: parseMe(doc?.body ?? ""), doc, sealed: !!doc?.sealed }), [doc]);
}

/** Targets from Me.md; null until sex and year of birth are set. */
export function targetsOf(me: Me, today = todayISO()): Targets | null {
  if (!me.sex || !me.born) return null;
  return targetsFor({ sex: me.sex, age: Number(today.slice(0, 4)) - me.born, weight: me.weight, proteinPerKg: me.proteinPerKg, calories: me.calories });
}

/** The supplements habit's path (the one named in Me.md, else a habit called Supplements). */
export function supplementsHabit(ix: Index, me: Me): Doc | undefined {
  const name = me.habit ?? "Supplements";
  const p = resolve(ix, name, "");
  const d = p ? ix.docs.get(p) : undefined;
  return d?.kind === "habit" ? d : undefined;
}

export interface DayView {
  date: string;
  path: string;
  doc?: Doc;
  sealed: boolean;
  result?: DayResult;
  /** the supplements counted that day (the habit was ticked), if any */
  supplements?: { nutrients: Nutrients; habit: Doc };
  /** food and supplements together */
  total: Nutrients;
}

function dayView(date: string, ix: Index, ctx: Ctx | null, me: Me): DayView {
  const path = foodDayPath(date);
  const doc = ix.docs.get(path);
  const result = ctx && doc && !doc.sealed ? dayResult(doc.body, ctx) : undefined;
  const habit = supplementsHabit(ix, me);
  const taken = habit?.log?.some((e) => e.date === date) && me.supplements.length > 0;
  const supplements = taken && habit ? { nutrients: supplementsTotal(me), habit } : undefined;
  return { date, path, doc, sealed: !!doc?.sealed, result, supplements, total: addNutrients([result?.total ?? {}, supplements?.nutrients ?? {}]) };
}

export function useDay(date: string): { day: DayView; loading: boolean; error?: string } {
  const ix = useIndex();
  const { db: d, error } = useFoodDb();
  const foods = useFoodsFile();
  const { me } = useMe();
  const ctx = useMemo(() => (d ? makeCtx(d, foods, ix) : null), [d, foods, ix]);
  const day = useMemo(() => dayView(date, ix, ctx, me), [date, ix, ctx, me]);
  return { day, loading: !d && !error, error };
}

/** The 7 days ending on `date`, and their average over the days with something logged. */
export function useWeek(date: string): { days: DayView[]; avg: Nutrients; logged: number } {
  const ix = useIndex();
  const { db: d } = useFoodDb();
  const foods = useFoodsFile();
  const { me } = useMe();
  return useMemo(() => {
    const ctx = d ? makeCtx(d, foods, ix) : null;
    const days = Array.from({ length: 7 }, (_, i) => dayView(addDays(date, i - 6), ix, ctx, me));
    const { avg, days: logged } = averageDays(days.map((x) => (x.result?.items.length || x.supplements ? x.total : {})));
    return { days, avg, logged };
  }, [d, foods, ix, me, date]);
}

// ── Changes ───────────────────────────────────────────────────

const LOCKED = setFrontmatter("", { private: true });

/** Put back a file as it was (or remove it, if it didn't exist). */
const restore = (path: string, before: string | undefined) => () => { if (before == null) removeFile(path); else writeFile(path, before); };

/** Add lines to a day's meal; the day's note is made, locked, when it's the first. */
export function addFoodLines(date: string, meal: string, lines: string[], opts: { quiet?: boolean } = {}) {
  if (!lines.length) return;
  const path = foodDayPath(date);
  const before = readFile(path);
  if (before != null && sealedPayload(splitFrontmatter(before).body) != null) { showToast("This day is still locked here: enter your passphrase first"); return; }
  const text = before ?? LOCKED;
  writeFile(path, setBody(text, addItems(splitFrontmatter(text).body, meal, lines)));
  if (!opts.quiet) showToast(lines.length === 1 ? `Added to ${meal}` : `Added ${lines.length} to ${meal}`, { label: "Undo", run: restore(path, before) });
}

/** Change a day's line, or remove it (`text` null). */
export function setFoodLine(date: string, line: number, text: string | null) {
  const path = foodDayPath(date);
  const before = readFile(path);
  if (before == null) return;
  writeFile(path, setBody(before, setItem(splitFrontmatter(before).body, line, text)));
  if (text == null) showToast("Removed", { label: "Undo", run: restore(path, before) });
}

/** Save Me.md (locked). */
export function saveMe(me: Parameters<typeof meBody>[0]) {
  const before = readFile(ME_PATH);
  writeFile(ME_PATH, setBody(before ?? LOCKED, meBody(me)));
}
