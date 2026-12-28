/* Instant answers in the launcher and ⌘K (PLAN.md §28; DOM- and Node-free, tests in tests/calc.test.ts): a small
   calculator (no eval), units, and currency at rates handed in. Each gives an `Answer`: what's shown and what ↩
   copies. Time zones are shared/timezones.ts. */
import { perCup } from "./recipes.ts";

export interface Answer {
  /** the result as shown ("37.5", "3.107 mi", "₪372.40") */
  title: string;
  /** what it answers ("12.5 × 3", "5 km in miles") */
  sub: string;
  /** what ↩ copies: the result alone, no thousands commas */
  copy: string;
  /** the whole line, for ⌘K's "Copy … = …" */
  line: string;
}

// ── numbers ──────────────────────────────────────────────────────────────────

/** 10 significant digits, no float noise ("0.1+0.2" → 0.3), thousands commas. */
export function fmtNum(x: number, opts: { commas?: boolean; sig?: number } = {}): string {
  if (!Number.isFinite(x)) return x > 0 ? "∞" : x < 0 ? "−∞" : "not a number";
  const sig = opts.sig ?? 10;
  const r = Number(x.toPrecision(sig));
  if (r !== 0 && (Math.abs(r) >= 1e15 || Math.abs(r) < 1e-9)) return r.toExponential(Math.min(sig - 1, 6)).replace(/\.?0+e/, "e");
  const s = r.toLocaleString("en-US", { maximumFractionDigits: 12, useGrouping: opts.commas !== false });
  return s === "-0" ? "0" : s;
}

/** For a unit's result: whole-ish above 100 (one decimal), else 4 significant digits. */
export function fmtMeasure(x: number, commas = true): string {
  const a = Math.abs(x);
  if (a >= 100) return fmtNum(Math.round(x * 10) / 10, { commas });
  return fmtNum(x, { sig: 4, commas });
}

const plain = (s: string) => s.replace(/,/g, "");

// ── the calculator ───────────────────────────────────────────────────────────

type Tok = { t: "num"; v: number } | { t: "op"; v: string } | { t: "word"; v: string };

const FUNCS: Record<string, (x: number) => number> = {
  sqrt: Math.sqrt, abs: Math.abs, round: Math.round, floor: Math.floor, ceil: Math.ceil,
  ln: Math.log, log: Math.log10, exp: Math.exp,
  sin: (d) => Math.sin(d * Math.PI / 180), cos: (d) => Math.cos(d * Math.PI / 180), tan: (d) => Math.tan(d * Math.PI / 180),
};
const CONSTS: Record<string, number> = { pi: Math.PI, "π": Math.PI, e: Math.E };

function tokenize(src: string): Tok[] | null {
  const s = src.replace(/[×✕]/g, "*").replace(/÷/g, "/").replace(/[−–]/g, "-").replace(/\*\*/g, "^")
    // "3 x 4", "3x4": times (a letter x between numbers)
    .replace(/(\d|\))\s*x\s*(?=[\d(.])/gi, "$1*");
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    const num = /^(?:\d{1,3}(?:,\d{3})+|\d+)?(?:\.\d+)?(?:e[+-]?\d+)?/i.exec(s.slice(i))![0];
    if (num && /\d/.test(num)) {
      let v = Number(plain(num));
      i += num.length;
      // 5k = 5000
      if (/^k(?![a-z])/i.test(s.slice(i))) { v *= 1000; i++; }
      out.push({ t: "num", v });
      continue;
    }
    if ("+-*/^%()".includes(c)) { out.push({ t: "op", v: c }); i++; continue; }
    const w = /^(?:[a-z]+|π)/i.exec(s.slice(i))?.[0];
    if (w) { out.push({ t: "word", v: w.toLowerCase() }); i += w.length; continue; }
    return null;
  }
  return out;
}

interface Val { v: number; pct?: boolean }

/** Evaluate an arithmetic expression; null if it isn't one. `ops` counts what it did, so a lone number (or "50%") isn't
    an answer; `pct`: the result is a percentage ("10% + 5%"), `value` its fraction (0.15). */
export function evaluate(src: string): { value: number; ops: number; pct?: boolean } | null {
  const toks = tokenize(src);
  if (!toks?.length) return null;
  let p = 0;
  let ops = 0;
  const peek = () => toks[p];
  const isOp = (v: string) => peek()?.t === "op" && peek()!.v === v;
  const isWord = (v: string) => peek()?.t === "word" && peek()!.v === v;
  const fail = (): never => { throw new Error("no"); };

  function expr(): Val {
    let a = term();
    for (;;) {
      if (isOp("+") || isOp("-")) {
        const sub = peek()!.v === "-"; p++; ops++;
        const b = term();
        if (a.pct && b.pct) { a = { v: sub ? a.v - b.v : a.v + b.v, pct: true }; continue; } // 10% + 5% → 15%
        const av = a.pct ? a.v / 100 : a.v;
        // 340 + 17% → 340 × 1.17
        const bv = b.pct ? av * b.v / 100 : b.v;
        a = { v: sub ? av - bv : av + bv };
      } else return a;
    }
  }
  function term(): Val {
    let a = unary();
    for (;;) {
      if (isOp("*") || isOp("/") || isWord("of")) {
        const div = peek()!.v === "/"; p++; ops++;
        const b = unary();
        const av = a.pct ? a.v / 100 : a.v, bv = b.pct ? b.v / 100 : b.v;
        a = { v: div ? av / bv : av * bv };
      } else if (isOp("(") || (peek()?.t === "word" && peek()!.v !== "of")) {
        // 2(3+4), 2pi
        ops++;
        const b = power();
        a = { v: (a.pct ? a.v / 100 : a.v) * b.v };
      } else return a;
    }
  }
  // a sign binds looser than ^, as in maths: -2^2 is -4, 2^-1 is 0.5
  function unary(): Val {
    if (isOp("-")) { p++; const a = unary(); return { v: -a.v, pct: a.pct }; }
    if (isOp("+")) { p++; return unary(); }
    return power();
  }
  function power(): Val {
    const a = postfix();
    if (isOp("^")) {
      p++; ops++;
      const b = unary();
      return { v: Math.pow(a.pct ? a.v / 100 : a.v, b.pct ? b.v / 100 : b.v) };
    }
    return a;
  }
  function postfix(): Val {
    const a = primary();
    // a percent sign isn't an operation by itself: "50%" alone is no answer
    if (isOp("%")) { p++; return { v: a.v, pct: true }; }
    return a;
  }
  function primary(): Val {
    const t = peek();
    if (!t) return fail();
    if (t.t === "num") { p++; return { v: t.v }; }
    if (t.t === "op" && t.v === "(") {
      p++;
      const a = expr();
      if (!isOp(")")) return fail();
      p++;
      return a;
    }
    if (t.t === "word") {
      if (t.v in CONSTS) { p++; return { v: CONSTS[t.v] }; }
      const f = FUNCS[t.v];
      if (f) { p++; ops++; const a = unary(); return { v: f(a.pct ? a.v / 100 : a.v) }; }
    }
    return fail();
  }

  try {
    const r = expr();
    if (p !== toks.length) return null;
    return r.pct ? { value: r.v / 100, ops, pct: true } : { value: r.v, ops };
  } catch {
    return null;
  }
}

/** Things that look like sums but aren't: dates, a year and month ("2024-12"), a span of years ("1939–1945"), phone
    numbers, ISBNs, version numbers. Only shapes that really are one: "20000-11000-4800" and "1000-50-20" are sums. With
    spaces around the signs it's always a sum. */
const yearSpan = (s: string) => {
  const m = /^((?:1\d|20)\d{2})[-–]((?:1\d|20)\d{2})$/.exec(s);
  return !!m && Number(m[2]) > Number(m[1]);
};
/** A day and a month, either way round. */
const dayMonth = (a: number, b: number) => a >= 1 && b >= 1 && Math.min(a, b) <= 12 && Math.max(a, b) <= 31;
const isDate = (s: string) => {
  const ymd = /^(?:19|20)\d{2}[-–](\d{1,2})[-–](\d{1,2})$/.exec(s);
  if (ymd) return Number(ymd[1]) <= 12 && dayMonth(Number(ymd[1]), Number(ymd[2]));
  // a two-digit year only with / or .: "50-20-10" and "20-5-10" are sums
  const dmy = /^(\d{1,2})[/.](\d{1,2})[/.]\d{2,4}$/.exec(s) ?? /^(\d{1,2})[-–](\d{1,2})[-–](?:19|20)\d{2}$/.exec(s);
  return !!dmy && dayMonth(Number(dmy[1]), Number(dmy[2]));
};
const NOT_SUMS = [
  /^(?:19|20)\d{2}[-–](?:0[1-9]|1[0-2])$/, // 2024-12
  /^0\d+(?:-\d+)+$/, // 054-1234567, 054-123-4567
  /^(?:\d{1,3}-)?\d{2,3}-\d{3}-\d{4}$/, // 212-555-0123, 972-54-123-4567
  /^\d{1,3}-\d{1,2}-\d{7}$/, // 972-54-1234567
  /^97[89](?:-\d+){3}-\d$/, // an ISBN
  /^\d+\.\d+\.\d+/, // 1.2.3
];

/** "12.5 * 3" → 37.5. Needs at least one operation, and something other than letters. */
export function calcAnswer(q: string): Answer | null {
  const s = q.trim().replace(/=\s*$/, "").trim();
  if (!s || !/\d|π|pi\b/i.test(s) || NOT_SUMS.some((r) => r.test(s)) || isDate(s) || yearSpan(s)) return null;
  const r = evaluate(s);
  if (!r || r.ops === 0 || !Number.isFinite(r.value)) return null;
  const shown = s.replace(/\*\*/g, "^").replace(/\*/g, " × ").replace(/\//g, " ÷ ").replace(/\s+/g, " ").replace(/\( /g, "(").replace(/ \)/g, ")");
  const title = r.pct ? `${fmtNum(r.value * 100)}%` : fmtNum(r.value);
  return { title, sub: shown, copy: plain(title), line: `${shown} = ${title}` };
}

// ── units ────────────────────────────────────────────────────────────────────

type Dim = "length" | "mass" | "volume" | "temp" | "speed" | "area" | "data" | "time" | "energy";
interface Unit { id: string; dim: Dim; f: number; names: string[]; label: string; one?: string }

/** `f`: how many of the dimension's base (m, g, ml, m/s, m², byte, s, kJ) one is. */
const UNITS: Unit[] = [
  { id: "mm", dim: "length", f: 0.001, names: ["mm", "millimeter", "millimeters", "millimetre", "millimetres"], label: "mm" },
  { id: "cm", dim: "length", f: 0.01, names: ["cm", "centimeter", "centimeters", "centimetre", "centimetres"], label: "cm" },
  { id: "m", dim: "length", f: 1, names: ["m", "meter", "meters", "metre", "metres"], label: "m" },
  { id: "km", dim: "length", f: 1000, names: ["km", "kilometer", "kilometers", "kilometre", "kilometres", "kms"], label: "km" },
  { id: "in", dim: "length", f: 0.0254, names: ["in", "inch", "inches", "\"", "″"], label: "in" },
  { id: "ft", dim: "length", f: 0.3048, names: ["ft", "foot", "feet", "'", "′"], label: "ft" },
  { id: "yd", dim: "length", f: 0.9144, names: ["yd", "yard", "yards"], label: "yd" },
  { id: "mi", dim: "length", f: 1609.344, names: ["mi", "mile", "miles"], label: "mi" },
  { id: "nmi", dim: "length", f: 1852, names: ["nmi", "nautical mile", "nautical miles"], label: "nmi" },
  { id: "mg", dim: "mass", f: 0.001, names: ["mg", "milligram", "milligrams"], label: "mg" },
  { id: "g", dim: "mass", f: 1, names: ["g", "gr", "gram", "grams", "gramme", "grammes"], label: "g" },
  { id: "kg", dim: "mass", f: 1000, names: ["kg", "kgs", "kilo", "kilos", "kilogram", "kilograms"], label: "kg" },
  { id: "t", dim: "mass", f: 1e6, names: ["t", "tonne", "tonnes", "ton", "tons"], label: "t" },
  { id: "oz", dim: "mass", f: 28.349523125, names: ["oz", "ounce", "ounces"], label: "oz" },
  { id: "lb", dim: "mass", f: 453.59237, names: ["lb", "lbs", "pound", "pounds"], label: "lb" },
  { id: "st", dim: "mass", f: 6350.29318, names: ["st", "stone", "stones"], label: "st" },
  { id: "ml", dim: "volume", f: 1, names: ["ml", "milliliter", "milliliters", "millilitre", "millilitres", "cc"], label: "ml" },
  { id: "cl", dim: "volume", f: 10, names: ["cl", "centiliter", "centiliters", "centilitre", "centilitres"], label: "cl" },
  { id: "dl", dim: "volume", f: 100, names: ["dl", "deciliter", "deciliters", "decilitre", "decilitres"], label: "dl" },
  { id: "l", dim: "volume", f: 1000, names: ["l", "liter", "liters", "litre", "litres", "ltr"], label: "l" },
  { id: "m3", dim: "volume", f: 1e6, names: ["m3", "m³", "cubic meter", "cubic meters", "cubic metre", "cubic metres"], label: "m³" },
  { id: "tsp", dim: "volume", f: 5, names: ["tsp", "teaspoon", "teaspoons"], label: "tsp" },
  { id: "tbsp", dim: "volume", f: 15, names: ["tbsp", "tablespoon", "tablespoons", "tbs"], label: "tbsp" },
  { id: "floz", dim: "volume", f: 29.5735295625, names: ["fl oz", "floz", "fluid ounce", "fluid ounces"], label: "fl oz" },
  { id: "cup", dim: "volume", f: 240, names: ["cup", "cups"], label: "cups", one: "cup" },
  { id: "pt", dim: "volume", f: 473.176473, names: ["pt", "pint", "pints"], label: "pints", one: "pint" },
  { id: "qt", dim: "volume", f: 946.352946, names: ["qt", "quart", "quarts"], label: "quarts", one: "quart" },
  { id: "gal", dim: "volume", f: 3785.411784, names: ["gal", "gallon", "gallons"], label: "gal" },
  { id: "c", dim: "temp", f: 1, names: ["c", "°c", "celsius", "degc", "deg c", "℃"], label: "°C" },
  { id: "f", dim: "temp", f: 1, names: ["f", "°f", "fahrenheit", "degf", "deg f", "℉"], label: "°F" },
  { id: "k", dim: "temp", f: 1, names: ["kelvin"], label: "K" },
  { id: "kmh", dim: "speed", f: 1 / 3.6, names: ["km/h", "kmh", "kph", "kmph", "km per hour"], label: "km/h" },
  { id: "mph", dim: "speed", f: 0.44704, names: ["mph", "mi/h", "miles per hour"], label: "mph" },
  { id: "ms", dim: "speed", f: 1, names: ["m/s", "mps", "meters per second", "metres per second"], label: "m/s" },
  { id: "kn", dim: "speed", f: 1852 / 3600, names: ["kn", "knot", "knots", "kt"], label: "knots", one: "knot" },
  { id: "m2", dim: "area", f: 1, names: ["m2", "m²", "sqm", "sq m", "square meter", "square meters", "square metre", "square metres"], label: "m²" },
  { id: "km2", dim: "area", f: 1e6, names: ["km2", "km²", "sq km", "square kilometer", "square kilometers", "square kilometre", "square kilometres"], label: "km²" },
  { id: "ft2", dim: "area", f: 0.09290304, names: ["ft2", "ft²", "sqft", "sq ft", "square foot", "square feet"], label: "sq ft" },
  { id: "mi2", dim: "area", f: 2589988.110336, names: ["mi2", "mi²", "sq mi", "square mile", "square miles"], label: "sq mi" },
  { id: "ha", dim: "area", f: 1e4, names: ["ha", "hectare", "hectares"], label: "ha" },
  { id: "acre", dim: "area", f: 4046.8564224, names: ["acre", "acres", "ac"], label: "acres", one: "acre" },
  { id: "dunam", dim: "area", f: 1000, names: ["dunam", "dunams", "dunum", "dunums", "dönüm", "דונם"], label: "dunams", one: "dunam" },
  { id: "b", dim: "data", f: 1, names: ["b", "byte", "bytes"], label: "B" },
  { id: "kb", dim: "data", f: 1e3, names: ["kb", "kilobyte", "kilobytes"], label: "KB" },
  { id: "mb", dim: "data", f: 1e6, names: ["mb", "megabyte", "megabytes"], label: "MB" },
  { id: "gb", dim: "data", f: 1e9, names: ["gb", "gigabyte", "gigabytes"], label: "GB" },
  { id: "tb", dim: "data", f: 1e12, names: ["tb", "terabyte", "terabytes"], label: "TB" },
  { id: "kib", dim: "data", f: 1024, names: ["kib"], label: "KiB" },
  { id: "mib", dim: "data", f: 1024 ** 2, names: ["mib"], label: "MiB" },
  { id: "gib", dim: "data", f: 1024 ** 3, names: ["gib"], label: "GiB" },
  { id: "sec", dim: "time", f: 1, names: ["s", "sec", "secs", "second", "seconds"], label: "s" },
  { id: "min", dim: "time", f: 60, names: ["min", "mins", "minute", "minutes"], label: "min" },
  { id: "h", dim: "time", f: 3600, names: ["h", "hr", "hrs", "hour", "hours"], label: "h" },
  { id: "day", dim: "time", f: 86400, names: ["d", "day", "days"], label: "days", one: "day" },
  { id: "week", dim: "time", f: 604800, names: ["wk", "wks", "week", "weeks"], label: "weeks", one: "week" },
  { id: "month", dim: "time", f: 2629746, names: ["mo", "month", "months"], label: "months", one: "month" },
  { id: "year", dim: "time", f: 31556952, names: ["yr", "yrs", "year", "years"], label: "years", one: "year" },
  { id: "kcal", dim: "energy", f: 4.184, names: ["kcal", "calorie", "calories", "cal", "kilocalorie", "kilocalories"], label: "kcal" },
  { id: "kj", dim: "energy", f: 1, names: ["kj", "kilojoule", "kilojoules"], label: "kJ" },
];

const BY_NAME = new Map<string, Unit>();
for (const u of UNITS) for (const n of u.names) BY_NAME.set(n, u);
/** Longest names first, so "fl oz" wins over "oz" and "sq ft" over "ft". */
const NAMES = [...BY_NAME.keys()].sort((a, b) => b.length - a.length);

/** A unit's name at the start of `s` (whole word), and the rest. */
function unitAt(s: string): { unit: Unit; rest: string } | null {
  const low = s.toLowerCase();
  for (const n of NAMES) {
    if (!low.startsWith(n)) continue;
    const next = low.slice(n.length);
    if (next && /^[a-z0-9²³]/i.test(next) && /[a-z0-9]$/i.test(n)) continue;
    return { unit: BY_NAME.get(n)!, rest: s.slice(n.length).trim() };
  }
  return null;
}

/** A unit's name, the whole of `s`. */
const unitIs = (s: string) => BY_NAME.get(s.trim().toLowerCase().replace(/\s+/g, " ").replace(/^(?:degrees?|deg)\s+(?=[cf]\b|celsius|fahrenheit)/, "°"));

/** Without "in …": the other system's usual unit. */
const OTHER: Record<string, string> = {
  km: "mi", mi: "km", m: "ft", ft: "m", cm: "in", in: "cm", mm: "in", yd: "m",
  kg: "lb", lb: "kg", g: "oz", oz: "g", st: "kg",
  l: "gal", gal: "l", ml: "floz", floz: "ml", cup: "ml", tbsp: "ml", tsp: "ml", pt: "ml", qt: "l",
  c: "f", f: "c", k: "c",
  kmh: "mph", mph: "kmh", kn: "kmh", ms: "kmh",
  m2: "ft2", ft2: "m2", acre: "dunam", dunam: "m2", ha: "dunam", km2: "mi2", mi2: "km2",
  kcal: "kj", kj: "kcal",
};

function convert(n: number, from: Unit, to: Unit): number {
  if (from.dim !== "temp") return n * from.f / to.f;
  const c = from.id === "c" ? n : from.id === "f" ? (n - 32) * 5 / 9 : n - 273.15;
  return to.id === "c" ? c : to.id === "f" ? c * 9 / 5 + 32 : c + 273.15;
}

const NUM = /^([½⅓⅔¼¾⅛]|-?(?:\d{1,3}(?:,\d{3})+|\d+)?(?:\.\d+)?(?:\s*\/\s*\d+)?)\s*/;
const FRACS: Record<string, number> = { "½": 0.5, "⅓": 1 / 3, "⅔": 2 / 3, "¼": 0.25, "¾": 0.75, "⅛": 0.125 };

/** A number at the start (decimals, commas, "1/2", "½", "1 1/2"), and the rest. */
export function readAmount(s: string): { n: number; rest: string } | null {
  const m = /^(-?\d+)\s+(\d+)\s*\/\s*(\d+)\s*/.exec(s);
  if (m) return { n: Number(m[1]) + Number(m[2]) / Number(m[3]), rest: s.slice(m[0].length) };
  const k = NUM.exec(s);
  if (!k || !/[\d½⅓⅔¼¾⅛]/.test(k[1])) return null;
  const t = k[1].replace(/\s/g, "");
  let n: number;
  if (t in FRACS) n = FRACS[t];
  else if (t.includes("/")) { const [a, b] = t.split("/"); n = Number(plain(a)) / Number(b); }
  else n = Number(plain(t));
  return Number.isFinite(n) ? { n, rest: s.slice(k[0].length) } : null;
}

/** "1 cup", "1 day", but "2 cups", "0.5 cups", "1.5 days". */
const labelFor = (u: Unit, shown: string) => (u.one && /^[−-]?1$/.test(shown) ? u.one : u.label);

const TO = /\s+(?:in|to|into|as|=|->|→)(?=\s)/gi, TO_ONE = new RegExp(TO.source + "\\s", "i");

/** "5 km in mi", "350f to c", "2 cups flour in g", "70 kg" (to the other system). */
export function unitAnswer(q: string): Answer | null {
  const s = q.trim().replace(/\s*=\s*$/, "");
  // the last "in" / "to" with a unit after it: in "5 in to cm" and "10 in in cm" the first is inches
  const into = [...s.matchAll(TO)].reverse().find((m) => unitIs(s.slice(m.index + m[0].length)));
  if (!into && TO_ONE.test(s)) return null;
  const parts = into ? [s.slice(0, into.index), s.slice(into.index + into[0].length)] : [s];
  const a = readAmount(parts[0].trim());
  if (!a) return null;
  const u = unitAt(a.rest.trim().replace(/^(?:degrees?|deg)\s+(?=[cf]\b|celsius|fahrenheit)/i, "°"));
  if (!u) return null;
  const what = u.rest; // "flour" in "2 cups flour"
  let to: Unit | undefined;
  if (parts.length === 2) { to = unitIs(parts[1]); if (!to) return null; }
  else {
    if (what) return null;
    // a bare "5 m", "3 t", "10 s": too easy to mean something else unless converting is asked
    if (["k", "t", "b", "sec", "d"].includes(u.unit.id) || !OTHER[u.unit.id]) return null;
    to = BY_NAME.get(OTHER[u.unit.id]) ?? UNITS.find((x) => x.id === OTHER[u.unit.id]);
    if (!to) return null;
  }
  let n: number;
  let note = "";
  if (to.dim === u.unit.dim) {
    if (what) return null;
    n = convert(a.n, u.unit, to);
  } else if ((u.unit.dim === "volume" && to.dim === "mass") || (u.unit.dim === "mass" && to.dim === "volume")) {
    // a cup of flour weighs what the recipes' table says; anything not in it (or a liquid) is about 1 g per ml
    const pc = what ? perCup(what) : undefined;
    if (what && !pc) return null;
    const gPerMl = pc ? pc.g / 240 : 1;
    note = pc ? ` · ${what}, ${fmtMeasure(pc.g)} g a cup` : " · as water, 1 g a ml";
    n = u.unit.dim === "volume" ? a.n * u.unit.f * gPerMl / to.f : a.n * u.unit.f / gPerMl / to.f;
  } else return null;
  const from = `${fmtNum(a.n)} ${labelFor(u.unit, fmtNum(a.n))}${what ? " " + what : ""}`;
  const title = `${fmtMeasure(n)} ${labelFor(to, fmtMeasure(n))}`;
  return { title, sub: `${from} in ${to.label}${note}`, copy: plain(fmtMeasure(n, false)), line: `${from} = ${title}` };
}

// ── currency ─────────────────────────────────────────────────────────────────

/** The ECB's currencies (frankfurter.dev). */
export const CURRENCIES = [
  "AUD", "BGN", "BRL", "CAD", "CHF", "CNY", "CZK", "DKK", "EUR", "GBP", "HKD", "HUF", "IDR", "ILS", "INR", "ISK", "JPY",
  "KRW", "MXN", "MYR", "NOK", "NZD", "PHP", "PLN", "RON", "SEK", "SGD", "THB", "TRY", "USD", "ZAR",
];
const SYMBOL: Record<string, string> = { USD: "$", EUR: "€", GBP: "£", ILS: "₪", JPY: "¥", INR: "₹" };
const CUR_NAMES: Record<string, string> = {
  "$": "USD", "us$": "USD", dollar: "USD", dollars: "USD", bucks: "USD", "usd": "USD", "דולר": "USD",
  "€": "EUR", euro: "EUR", euros: "EUR", "יורו": "EUR",
  "£": "GBP", sterling: "GBP", quid: "GBP",
  "₪": "ILS", nis: "ILS", shekel: "ILS", shekels: "ILS", sheqel: "ILS", "שקל": "ILS", "שקלים": "ILS", "ש\"ח": "ILS", "ש״ח": "ILS", "שח": "ILS",
  "¥": "JPY", yen: "JPY", "₹": "INR", rupee: "INR", rupees: "INR", "zł": "PLN", zloty: "PLN", "złoty": "PLN",
  franc: "CHF", francs: "CHF", "c$": "CAD", "a$": "AUD", yuan: "CNY", rmb: "CNY", won: "KRW", baht: "THB", lira: "TRY",
};

function currencyOf(s: string): string | undefined {
  const t = s.trim().toLowerCase();
  if (!t) return;
  const up = t.toUpperCase();
  if (CURRENCIES.includes(up)) return up;
  return CUR_NAMES[t];
}

export interface CurrencyQuery { amount: number; from: string; to: string }

const SYM_RE = /^(us\$|c\$|a\$|[$€£₪¥₹])/i;

/** "100 usd in ils", "₪250 in $", "$12", "50 eur", "12.5 dollars to shekels". Without "in": ILS, or USD from ILS. */
export function currencyQuery(q: string): CurrencyQuery | null {
  const s = q.trim().replace(/\s*=\s*$/, "");
  const parts = s.split(TO);
  if (parts.length > 2) return null;
  let left = parts[0].trim();
  let from: string | undefined;
  const sym = SYM_RE.exec(left);
  if (sym) { from = currencyOf(sym[1]); left = left.slice(sym[1].length).trim(); }
  const a = readAmount(left);
  if (!a) return null;
  // the amount may be a sum: "$12*3"
  let amount = a.n;
  let rest = a.rest.trim();
  const sum = /^([-+*/x×]\s*[\d.,\s+\-*/x×()]+?)(?=\s*[^\d.,\s+\-*/x×()]|$)/i.exec(rest);
  if (sum) {
    const e = evaluate(`${a.n}${sum[1]}`);
    if (e) { amount = e.value; rest = rest.slice(sum[0].length).trim(); }
  }
  if (!from) {
    const tail = SYM_RE.exec(rest);
    from = tail ? currencyOf(tail[1]) : currencyOf(rest);
    if (!from) return null;
  } else if (rest) return null;
  let to = parts.length === 2 ? currencyOf(parts[1]) : from === "ILS" ? "USD" : "ILS";
  if (!to) return null;
  if (to === from) to = from === "ILS" ? "USD" : "ILS";
  return { amount, from, to };
}

/** Rates against the euro, as frankfurter.dev gives them (EUR itself is 1). */
export type Rates = Record<string, number>;

export function fmtMoney(n: number, cur: string, commas = true): string {
  const digits = cur === "JPY" || cur === "KRW" || cur === "ISK" || cur === "HUF" || cur === "IDR" ? 0 : 2;
  const s = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: commas });
  const sign = n < 0 ? "−" : "";
  return SYMBOL[cur] && commas ? `${sign}${SYMBOL[cur]}${s}` : `${sign}${s}${commas ? " " + cur : ""}`;
}

/** The answer at `rates` (null: a currency it doesn't have). `date`: the rates' day. */
export function currencyAnswer(c: CurrencyQuery, rates: Rates, date?: string): Answer | null {
  const rf = c.from === "EUR" ? 1 : rates[c.from];
  const rt = c.to === "EUR" ? 1 : rates[c.to];
  if (!rf || !rt) return null;
  const n = c.amount / rf * rt;
  const one = rt / rf;
  const from = fmtMoney(c.amount, c.from);
  const title = fmtMoney(n, c.to);
  return {
    title,
    sub: `${from} in ${c.to} · 1 ${c.from} = ${fmtNum(one, { sig: 5 })} ${c.to}${date ? ` (ECB, ${date})` : ""}`,
    copy: fmtMoney(n, c.to, false),
    line: `${from} = ${title}`,
  };
}
