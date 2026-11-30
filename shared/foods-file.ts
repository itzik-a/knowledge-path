/* `.hub/nutrition/foods.json` (PLAN.md §15): which food a name means, my own foods, grams per one. Its own small
   module (only nutrients' types) because the sync merges it (src/lib/vaultsync.ts), so it's in the main bundle;
   the rest of the food log is shared/nutrition.ts, loaded with the Nutrition page. DOM- and Node-free. */
import type { Nutrients } from "./nutrients.ts";

export const FOODS_PATH = ".hub/nutrition/foods.json";
export const isFoodsPath = (path: string) => path === FOODS_PATH;

export interface MyFood {
  name: string; per100: Nutrients; /** grams in one (a piece, a pot) */ unitGrams?: number;
  /** where the values came from: "Open Food Facts 7290004127329", "label photo", a web page's address */
  from?: string;
}
export interface FoodsFile {
  /** a name I use → a food id (`fdc:<id>` or `my:<id>`) */
  names: Record<string, string>;
  mine: Record<string, MyFood>;
  /** food id → grams in one, for counts its portions don't cover */
  grams: Record<string, number>;
}
export const emptyFoods = (): FoodsFile => ({ names: {}, mine: {}, grams: {} });

export function parseFoods(text: string | undefined): FoodsFile {
  try {
    const j = JSON.parse(text || "{}") as Partial<FoodsFile>;
    const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, never> : {});
    return { names: obj(j.names), mine: obj(j.mine), grams: obj(j.grams) };
  } catch { return emptyFoods(); }
}

/** One entry a line, keys sorted, so two devices' additions merge as lines too. */
export function serializeFoods(f: FoodsFile): string {
  const sec = (name: keyof FoodsFile, o: Record<string, unknown>) => {
    const keys = Object.keys(o).sort();
    return `  "${name}": {` + (keys.length ? "\n" + keys.map((k) => `    ${JSON.stringify(k)}: ${JSON.stringify(o[k])}`).join(",\n") + "\n  }" : "}");
  };
  return `{\n${sec("names", f.names)},\n${sec("mine", f.mine)},\n${sec("grams", f.grams)}\n}\n`;
}

/** Entry by entry: what this device changed since the base wins, else theirs (a removal is a change too). */
export function mergeFoods(base: string, mine: string, theirs: string): string {
  const b = parseFoods(base), m = parseFoods(mine), t = parseFoods(theirs);
  const out = emptyFoods();
  for (const sec of ["names", "mine", "grams"] as const) {
    const keys = new Set([...Object.keys(b[sec]), ...Object.keys(m[sec]), ...Object.keys(t[sec])]);
    for (const k of keys) {
      const bv = JSON.stringify((b[sec] as Record<string, unknown>)[k]), mv = JSON.stringify((m[sec] as Record<string, unknown>)[k]);
      const v = mv !== bv ? (m[sec] as Record<string, unknown>)[k] : (t[sec] as Record<string, unknown>)[k];
      if (v !== undefined) (out[sec] as Record<string, unknown>)[k] = v;
    }
  }
  return serializeFoods(out);
}

