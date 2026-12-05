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
}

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
export function runAll(s: AppState, ids: string[] | null, months: number, opts: { real: boolean; range: boolean; rangeWith: boolean }, live?: LiveMap): SourceRun[] {
  const sources = liveSources(s).filter((x) => (ids ? ids.includes(x.id) : !x.excluded));
  const conv = (src: Source, xs: number[]) => {
    const d = xs.map((v) => toDisplay(s, v, src.currency));
    return opts.real ? deflate(d, s.settings.inflationPct) : d;
  };
  const convP = (src: Source, p: Projection): Projection => ({ balance: conv(src, p.balance), contributed: conv(src, p.contributed), fees: conv(src, p.fees) });
  return sources.map((src) => {
    const b0 = valueNow(s, src.id, live) ?? 0;
    const lumps = vestLumps(live?.get(src.id), months);
    const run: SourceRun = {
      source: src,
      now: toDisplay(s, b0, src.currency),
      with: convP(src, project(src, b0, { months, contributions: true, lumps })),
      without: convP(src, project(src, b0, { months, contributions: false })),
    };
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
