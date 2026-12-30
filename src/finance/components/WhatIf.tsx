/* Projection's "What if" card: another starting value, other returns, contributions, an extra amount each month, inflation and the tax on
   the gains, tried over the picked investments without changing them. Kept per device with the Projection's prefs
   (localStorage knowledgePath.finance.projection); the chart and tables below follow it (src/views/Projection.tsx). */
import { toDisplay } from "../lib/finance";
import { fmt, pct } from "../lib/money";
import { EXTRA, TAX_FREE_KINDS, sum, type SourceRun, type Tweaks } from "../lib/projection";
import type { AppState } from "../state/store";
import type { Currency, Source } from "../types";
import { FinCard } from "./FinCards";
import { AmountInput, Seg, Stepper } from "./ui";

export interface WhatPrefs {
  /** a starting value in place of today's, by what's picked (`startKey`), in the currency it was typed in: an amount
      typed for one investment never starts another, or the total */
  starts: Record<string, { value: number; currency: Currency }>;
  /** the expected returns: each investment's own, changed by `by` points, or all set to `to` */
  ret: "own" | "by" | "to";
  by: number;
  to: number;
  /** monthly contributions, percent of each investment's own */
  contrib: number;
  /** put in on top each month, in the display currency */
  extra: number;
  /** inflation, percent a year (null: Finance settings') */
  inflation: number | null;
  /** tax on the gains, percent */
  tax: number;
  /** by source id: taxed or not, over the default (keren hishtalmut and pension tax-free) */
  taxed: Record<string, boolean>;
}

export const WHAT_DEFAULTS: WhatPrefs = { starts: {}, ret: "own", by: 0, to: 6, contrib: 100, extra: 0, inflation: null, tax: 25, taxed: {} };

const isTaxed = (w: WhatPrefs, x: Pick<Source, "id" | "kind">) => w.taxed[x.id] ?? !TAX_FREE_KINDS.includes(x.kind);

/** What's picked on Projection, as a key (null: those counted in the total). */
const startKey = (ids: string[] | null) => (ids ? [...ids].sort().join("+") : "total");

/** The starting value typed for what's picked, in the display currency (none: today's value). */
export function startOf(w: WhatPrefs, s: AppState, ids: string[] | null): number | undefined {
  const x = w.starts[startKey(ids)];
  return x && toDisplay(s, x.value, x.currency);
}

/** The what-if numbers differ from the plan (the tax only adds the after-tax lines, so it doesn't count). */
export const changed = (w: WhatPrefs, s: AppState, ids: string[] | null) =>
  startOf(w, s, ids) != null || (w.ret === "by" && w.by !== 0) || w.ret === "to" || w.contrib !== 100 || w.extra > 0 || (w.inflation != null && w.inflation !== s.settings.inflationPct);

export function toTweaks(w: WhatPrefs, s: AppState, ids: string[] | null, sources: Source[]): Tweaks {
  return {
    startTotal: startOf(w, s, ids),
    returnBy: w.ret === "by" ? w.by : undefined,
    returnTo: w.ret === "to" ? w.to : undefined,
    contribPct: w.contrib,
    extraMonthly: w.extra > 0 ? w.extra : undefined,
    inflationPct: w.inflation ?? undefined,
    taxPct: w.tax > 0 ? w.tax : undefined,
    taxFree: [...sources.filter((x) => !isTaxed(w, x)).map((x) => x.id), ...(w.taxed[EXTRA] === false ? [EXTRA] : [])],
  };
}

const points = (v: number) => (v === 0 ? "±0%" : `${v > 0 ? "+" : "−"}${pct(Math.abs(v))}`);

export function WhatIfCard({ s, w, ids, set, sources, runs, plan, months, showWith, real, label }: {
  s: AppState; w: WhatPrefs; ids: string[] | null; set: (w: WhatPrefs) => void; sources: Source[]; runs: SourceRun[]; plan: SourceRun[] | null;
  months: number; showWith: boolean; real: boolean; label: string;
}) {
  const D = s.settings.display;
  const put = (x: Partial<WhatPrefs>) => set({ ...w, ...x });
  const inflation = w.inflation ?? s.settings.inflationPct;
  const n = months + 1;
  const total = (rs: SourceRun[]) => sum(rs.map((r) => (showWith ? r.with.balance : r.without.balance)), n)[months];
  const end = total(runs);
  const tax = sum(runs.map((r) => (showWith ? r.taxWith : r.taxWithout) ?? []), n)[months];
  const after = end - tax;
  const planEnd = plan ? total(plan) : null;
  const factor = Math.pow(1 + inflation / 100, months / 12);
  const monthly = sources.filter((x) => x.kind !== "rsu").reduce((a, x) => a + toDisplay(s, x.monthly, x.currency), 0);
  const rets = sources.map((x) => x.returnPct);
  const retRange = rets.length ? (Math.min(...rets) === Math.max(...rets) ? pct(rets[0], 2) : `${pct(Math.min(...rets), 2)}–${pct(Math.max(...rets), 2)}`) : "";
  const isChanged = changed(w, s, ids);
  const start = startOf(w, s, ids);
  const today = (plan ?? runs).reduce((a, r) => a + r.now, 0);
  const putStart = (v: number) => {
    const starts = { ...w.starts };
    if (Number.isNaN(v)) delete starts[startKey(ids)]; else starts[startKey(ids)] = { value: Math.max(0, v), currency: D };
    put({ starts });
  };
  const anyDiff = isChanged || w.tax !== WHAT_DEFAULTS.tax || Object.keys(w.starts).length > 0 || Object.keys(w.taxed).length > 0;
  const taxable = [...sources, ...(w.extra > 0 ? [{ id: EXTRA, name: "Extra each month", kind: "other" as const }] : [])];

  return (
    <FinCard page="projection" id="whatif" className="what-if" title="What if" count={isChanged ? "Changed" : "Your plan"}
      link={anyDiff ? <button type="button" className="btn ghost sm" onClick={() => set(WHAT_DEFAULTS)}>Back to my plan</button> : undefined}>
      <p className="muted small">Try other numbers: the chart and tables below follow them. Your investments don't change.</p>

      <div className="what-group">
        <label className="field-label" htmlFor="what-start">Starting value</label>
        <AmountInput id="what-start" currency={D} value={start == null ? undefined : Math.round(start * 100) / 100} placeholder={Math.round(today).toLocaleString("en-US")} onChange={putStart} />
        <span className="muted small">
          {start == null ? `Empty: today's value, ${fmt(today, D)}.` : `Instead of today's ${fmt(today, D)}${today > 0 ? ` (${points(Math.round((start / today - 1) * 1000) / 10)})` : ""}.`}
          {start != null && sources.length > 1 && (today > 0 ? " Split between the investments as they are today." : " Split evenly between the investments.")}
          {start != null && today > 0 && sources.some((x) => x.kind === "rsu") && " Shares still to vest change by the same percent."}
        </span>
      </div>

      <div className="what-group">
        <span className="field-label">Expected return <span className="muted">· now {retRange} a year</span></span>
        <Seg<WhatPrefs["ret"]> label="Expected return" value={w.ret} onChange={(ret) => put({ ret })}
          options={[{ id: "own", label: "Their own" }, { id: "by", label: "Change by" }, { id: "to", label: "Same for all" }]} />
        {w.ret === "by" && <Stepper editable label="Change every return by" value={w.by} min={-99} step={0.5} format={points} onChange={(by) => put({ by })} />}
        {w.ret === "to" && <Stepper editable label="Every investment's return" value={w.to} min={-99} step={0.5} format={(v) => pct(v, 2)} onChange={(to) => put({ to })} />}
      </div>

      <div className="what-group">
        <Stepper editable label="Monthly contributions" value={w.contrib} min={0} step={10} format={(v) => `${v}%`} onChange={(contrib) => put({ contrib })} />
        <span className="muted small">{w.contrib === 100 ? `As planned: ${fmt(monthly, D)} a month` : `${fmt((monthly * w.contrib) / 100, D)} a month instead of ${fmt(monthly, D)}`}</span>
      </div>

      <div className="what-group">
        <label className="field-label" htmlFor="what-extra">Extra each month</label>
        <AmountInput id="what-extra" currency={D} value={w.extra || undefined} onChange={(v) => put({ extra: Number.isNaN(v) ? 0 : Math.max(0, v) })} />
        <span className="muted small">On top of the contributions, from next month, at the investments' average return.</span>
      </div>

      <div className="what-group">
        <Stepper editable label="Inflation" value={inflation} min={-20} step={0.25} format={(v) => pct(v, 2)} unit="a year" onChange={(v) => put({ inflation: v })} />
        <span className="muted small">For "today's money"{w.inflation != null && w.inflation !== s.settings.inflationPct ? ` (your setting is ${pct(s.settings.inflationPct, 2)})` : ""}.</span>
      </div>

      <div className="what-group">
        <Stepper editable label="Tax on the gains" value={w.tax} min={0} max={100} step={1} format={(v) => pct(v, 2)} onChange={(tax) => put({ tax })} />
        {w.tax > 0 && taxable.length > 0 && (
          <div className="chips" role="group" aria-label="Taxed investments">
            <span className="muted small chips-label" aria-hidden="true">Taxed:</span>
            {taxable.map((x) => {
              const on = isTaxed(w, x);
              return (
                <button key={x.id} type="button" className="chip" aria-pressed={on}
                  onClick={() => { const taxed = { ...w.taxed }; const def = !TAX_FREE_KINDS.includes(x.kind); if (!on === def) delete taxed[x.id]; else taxed[x.id] = !on; put({ taxed }); }}>
                  {x.name}
                </button>
              );
            })}
          </div>
        )}
        {w.tax > 0 && <span className="muted small">On what it grew by, if it were all taken out then. Keren hishtalmut and pension start untaxed: tap to change.</span>}
      </div>

      <dl className="breakdown what-res" aria-live="polite">
        <div>
          <dt>{label}{showWith ? "" : ", without contributions"}{real ? " (today's money)" : ""}</dt>
          <dd>{fmt(end, D)}</dd>
        </div>
        {planEnd != null && (
          <div><dt>Your plan</dt><dd>{fmt(planEnd, D)} <span className={`small ${end - planEnd >= 0 ? "pos" : "neg"}`}>{fmt(end - planEnd, D, { sign: true })}</span></dd></div>
        )}
        {w.tax > 0 && <div><dt>Tax on the gains ({pct(w.tax)})</dt><dd className="neg">−{fmt(tax, D)}</dd></div>}
        {w.tax > 0 && <div className="what-after"><dt>After tax</dt><dd>{fmt(after, D)}</dd></div>}
        {!real && <div><dt>{w.tax > 0 ? "After tax, in today's money" : "In today's money"}</dt><dd>{fmt(after / factor, D)}</dd></div>}
      </dl>
    </FinCard>
  );
}
