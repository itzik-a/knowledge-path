/* Projections for the app's sources: with and without contributions, in the display currency,
   optionally in today's money, with low / high scenarios. The math is in compound.ts. */
import { liveSources } from "../state/actions";
import type { AppState, Source } from "../types";
import { deflate, project, type Projection } from "./compound";
import { toDisplay, valueNow } from "./finance";
import type { LiveMap, LiveValue } from "./market";
import { vestMonths } from "./rsu";

export type { Projection };

export interface SourceRun {
  source: Source;
  /** starting balance in the display currency */
  now: number;
  with: Projection;
  without: Projection;
  low?: number[];
  high?: number[];
  /** the tax on the gain if it were all sold at each month (only with `tweaks.taxPct`), with and without
      contributions, in the display currency */
  taxWith?: number[];
  taxWithout?: number[];
}

/** Numbers to try on Projection's "What if" card, over each source's own (none: the source's own). */
export interface Tweaks {
  /** added to every expected return, in percentage points */
  returnBy?: number;
  /** every expected return set to this, percent (wins over returnBy) */
  returnTo?: number;
  /** monthly contributions at this percent of each source's own (100 = as they are) */
  contribPct?: number;
  /** a monthly amount in the display currency put in on top, from now, growing at the picked sources' average
      return (weighted by today's value) with no fees: a run of its own, source id EXTRA */
  extraMonthly?: number;
  /** inflation for "today's money", percent a year (none: settings.inflationPct) */
  inflationPct?: number;
  /** tax on the gain (the balance less today's value and what was put in), percent */
  taxPct?: number;
  /** sources whose gain isn't taxed (keren hishtalmut, a pension paid as an annuity) */
  taxFree?: string[];
}

export const EXTRA = "extra";

/** Kinds whose gain is tax-free by default: keren hishtalmut after six years, a pension paid as an annuity. */
export const TAX_FREE_KINDS: Source["kind"][] = ["hishtalmut", "pension"];

/** A source with the tweaks' return and contributions. */
export function tweaked<T extends Pick<Source, "returnPct" | "monthly">>(src: T, t?: Tweaks): T {
  if (!t) return src;
  return {
    ...src,
    returnPct: t.returnTo ?? src.returnPct + (t.returnBy ?? 0),
    monthly: src.monthly * (t.contribPct ?? 100) / 100,
  };
}

/** The tax on each month's gain: (balance − start − put in) × rate, nothing on a loss. */
export const taxOn = (p: Projection, start: number, ratePct: number) =>
  p.balance.map((b, m) => Math.max(0, b - start - p.contributed[m]) * ratePct / 100);

/** An RSU source's future vests as one-off additions, at today's price, in the source's currency (none without a
    price). */
export function vestLumps(lv: LiveValue | undefined, months: number): Map<number, number> | undefined {
  if (!lv?.rsu) return undefined;
  const out = new Map<number, number>();
  for (const g of lv.rsu.grants) {
    if (!g.unvested || g.unvestedValue == null) continue;
    const perShare = g.unvestedValue / g.unvested;
    for (const [i, n] of vestMonths(g.grant, months)) out.set(i, (out.get(i) ?? 0) + n * perShare);
  }
  return out.size ? out : undefined;
}

/** Every selected source (`ids`; null: those counted in the totals) projected with and without contributions, converted to the display currency
    (at today's rate: the rate is assumed to stay), optionally in today's money, with low / high scenarios.
    Each starts from today's market value when `live` has one, else the latest balance; an RSU source's future
    vests come in on their dates (with the contributions). */
export function runAll(s: AppState, ids: string[] | null, months: number, opts: { real: boolean; range: boolean; rangeWith: boolean; tweaks?: Tweaks }, live?: LiveMap): SourceRun[] {
  const t = opts.tweaks;
  const picked = liveSources(s).filter((x) => (ids ? ids.includes(x.id) : !x.excluded));
  const sources = picked.map((x) => tweaked(x, t));
  if (t?.extraMonthly && t.extraMonthly > 0) {
    const weights = picked.map((x) => Math.max(0, toDisplay(s, valueNow(s, x.id, live) ?? 0, x.currency)));
    const w = weights.reduce((a, b) => a + b, 0);
    const avg = w > 0 ? picked.reduce((a, x, i) => a + x.returnPct * weights[i], 0) / w
      : picked.length ? picked.reduce((a, x) => a + x.returnPct, 0) / picked.length : 5;
    sources.push(tweaked({
      id: EXTRA, name: "Extra each month", kind: "other", currency: s.settings.display, returnPct: avg, feeBalancePct: 0, feeDepositPct: 0,
      monthly: t.extraMonthly, raisePct: 0, color: 8, updatedAt: 0,
    }, { ...t, contribPct: 100 }));
  }
  const inflation = t?.inflationPct ?? s.settings.inflationPct;
  const conv = (src: Source, xs: number[]) => {
    const d = xs.map((v) => toDisplay(s, v, src.currency));
    return opts.real ? deflate(d, inflation) : d;
  };
  const convP = (src: Source, p: Projection): Projection => ({ balance: conv(src, p.balance), contributed: conv(src, p.contributed), fees: conv(src, p.fees) });
  return sources.map((src) => {
    const b0 = src.id === EXTRA ? 0 : valueNow(s, src.id, live) ?? 0;
    const lumps = vestLumps(live?.get(src.id), months);
    const w = project(src, b0, { months, contributions: true, lumps });
    const wo = project(src, b0, { months, contributions: false });
    const run: SourceRun = { source: src, now: toDisplay(s, b0, src.currency), with: convP(src, w), without: convP(src, wo) };
    if (t?.taxPct) {
      const rate = t.taxFree?.includes(src.id) ? 0 : t.taxPct;
      run.taxWith = conv(src, taxOn(w, b0, rate));
      run.taxWithout = conv(src, taxOn(wo, b0, rate));
    }
    if (opts.range) {
      const d = s.settings.spreadPct;
      run.low = conv(src, project(src, b0, { months, contributions: opts.rangeWith, returnDelta: -d, lumps }).balance);
      run.high = conv(src, project(src, b0, { months, contributions: opts.rangeWith, returnDelta: d, lumps }).balance);
    }
    return run;
  });
}

/** Element-wise sum. */
export function sum(rows: number[][], n: number): number[] {
  const out = new Array<number>(n).fill(0);
  for (const r of rows) for (let i = 0; i < n; i++) out[i] += r[i] ?? 0;
  return out;
}
