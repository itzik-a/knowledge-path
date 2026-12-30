/* Projection (#projection, #projection/<source id>): where the money is heading, per source or combined,
   over a chosen period, with and / or without contributions, nominal or in today's money, with a low–high range. */
import { useMemo, type ReactNode } from "react";
import { ExamplesNote } from "../components/ExamplesNote";
import { ArrangeButton, FinCard, Ordered } from "../components/FinCards";
import { IconPlus } from "../components/Icons";
import { TimeChart, monthTicks, type ChartSeries } from "../components/TimeChart";
import { WHAT_DEFAULTS, WhatIfCard, changed, startOf, toTweaks, type WhatPrefs } from "../components/WhatIf";
import { Seg, Stepper, Switch, useLocalState } from "../components/ui";
import { addMonths, monthEnd, monthLabel, monthTick, thisMonth } from "../lib/dates";
import { balanceOf, snapshotsOf, sourceColor, toDisplay } from "../lib/finance";
import { fmt, pct } from "../lib/money";
import { runAll, sum, type SourceRun } from "../lib/projection";
import { useLive } from "../state/market";
import { liveSources } from "../state/actions";
import { useAppState, type AppState } from "../state/store";
import type { Currency } from "../types";

type Contrib = "both" | "with" | "without";
export interface ProjPrefs { years: number; contrib: Contrib; real: boolean; range: boolean; split: "total" | "sources"; ids: string[] | null; what: WhatPrefs }
export const PROJ_DEFAULTS: ProjPrefs = { years: 10, contrib: "both", real: false, range: false, split: "total", ids: null, what: WHAT_DEFAULTS };
const PRESETS = [1, 5, 10, 20, 30];
const CARDS = [
  { id: "controls", name: "What to project" },
  { id: "whatif", name: "What if" },
  { id: "chart", name: "The chart" },
  { id: "breakdown", name: "How it gets there" },
  { id: "bysource", name: "By investment" },
  { id: "years", name: "Year by year" },
];

export const WITH_COLOR = "var(--s1)";
export const WITHOUT_COLOR = "var(--s2)";

export function Projection({ sub }: { sub?: string }) {
  const s = useAppState();
  const [p, setP] = useLocalState<ProjPrefs>("knowledgePath.finance.projection", PROJ_DEFAULTS);
  const prefs: ProjPrefs = { ...PROJ_DEFAULTS, ...p, what: { ...WHAT_DEFAULTS, ...p.what } };
  const set = (x: Partial<ProjPrefs>) => setP({ ...prefs, ...x });
  const sources = liveSources(s);

  // The default (ids null) is the sources counted in the total; #projection/<id> opens with just that source picked.
  const counted = sources.filter((x) => !x.excluded).map((x) => x.id);
  const isDefault = (xs: string[]) => xs.length === counted.length && xs.every((id) => counted.includes(id));
  const ids = useMemo(() => {
    if (sub && sources.some((x) => x.id === sub)) return [sub];
    const live = prefs.ids?.filter((id) => sources.some((x) => x.id === id));
    return live && live.length && !isDefault(live) ? live : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sub, prefs.ids, sources]);
  const allLabel = counted.length < sources.length ? "In the total" : "All";

  const pick = (id: string | null) => {
    if (sub) history.replaceState(history.state, "", "#finance/projection");
    if (id == null) return set({ ids: null });
    const cur = ids ?? [];
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    set({ ids: next.length && !isDefault(next) ? next : null });
  };

  if (!sources.length) {
    return (
      <>
        <header className="page-head"><h1 className="display">Projection</h1></header>
        <section className="card empty">
          <h2>Nothing to project yet</h2>
          <p className="muted">Add your investments with a balance, an expected return and what you add each month.</p>
          <a className="btn primary" href="#finance/investments"><IconPlus /> Add an investment</a>
        </section>
      </>
    );
  }

  return (
    <>
      <header className="page-head">
        <div className="row-head">
          <h1 className="display">Projection</h1>
          <ArrangeButton page="projection" title="Projection" cards={CARDS} />
        </div>
        <p className="muted">Where your investments are heading, if the returns hold.</p>
      </header>
      <ExamplesNote />

      <ProjectionBody s={s} ids={ids} prefs={prefs} setWhat={(what) => set({ what })} controls={
      <FinCard page="projection" id="controls" className="controls" title="What to project"
        count={`${ids ? `${ids.length} of ${sources.length}` : allLabel} · ${prefs.years}y`}>
        <div className="chips" role="group" aria-label="Investments">
          <button type="button" className="chip" aria-pressed={!ids} onClick={() => pick(null)}>{allLabel}</button>
          {sources.map((x) => (
            <button key={x.id} type="button" className="chip src-chip" aria-pressed={!!ids?.includes(x.id)} onClick={() => pick(x.id)}>
              <span className="swatch sm" style={{ background: sourceColor(x) }} aria-hidden="true" />{x.name}
            </button>
          ))}
        </div>
        <div className="ctl-row">
          <Seg<number> label="Period" className="period" value={PRESETS.includes(prefs.years) ? prefs.years : -1}
            onChange={(y) => set({ years: y === -1 ? (PRESETS.includes(prefs.years) ? 15 : prefs.years) : y })}
            options={[...PRESETS.map((y) => ({ id: y, label: `${y}y` })), { id: -1, label: "Other" }]} />
          {!PRESETS.includes(prefs.years) && (
            <Stepper editable label="Years" value={prefs.years} min={1} max={100} step={1} onChange={(y) => set({ years: Math.round(y) })} />
          )}
        </div>
        <div className="ctl-row">
          <Seg<Contrib> label="Contributions" value={prefs.contrib} onChange={(c) => set({ contrib: c })}
            options={[{ id: "both", label: "Both" }, { id: "with", label: "With" }, { id: "without", label: "Without" }]} />
          <Seg<"nominal" | "real"> label="Values" value={prefs.real ? "real" : "nominal"} onChange={(v) => set({ real: v === "real" })}
            options={[{ id: "nominal", label: "Nominal" }, { id: "real", label: "Today's money" }]} />
        </div>
        <div className="ctl-row switches">
          <label className="switch-row"><Switch on={prefs.range} onChange={(on) => set({ range: on })} label="Show the low–high range" />
            <span>Range <span className="muted">±{pct(s.settings.spreadPct)}</span></span></label>
          {(ids ? ids.length > 1 : counted.length > 1) && (
            <label className="switch-row"><Switch on={prefs.split === "sources"} onChange={(on) => set({ split: on ? "sources" : "total" })} label="Split by investment" />
              <span>By investment</span></label>
          )}
        </div>
      </FinCard>
      } />
    </>
  );
}

function ProjectionBody({ s, ids, prefs, setWhat, controls }: { s: AppState; ids: string[] | null; prefs: ProjPrefs; setWhat: (w: WhatPrefs) => void; controls: ReactNode }) {
  const D = s.settings.display;
  const months = prefs.years * 12;
  const showWith = prefs.contrib !== "without";
  const showWithout = prefs.contrib !== "with";
  const live = useLive(s);
  const picked = liveSources(s).filter((x) => (ids ? ids.includes(x.id) : !x.excluded));
  const w = prefs.what;
  const isChanged = changed(w, s, ids);
  const startLabel = startOf(w, s, ids) == null ? "Today" : "Start";
  const runs = useMemo(
    () => runAll(s, ids, months, { real: prefs.real, range: prefs.range, rangeWith: showWith, tweaks: toTweaks(w, s, ids, liveSources(s)) }, live),
    [s, ids, months, prefs.real, prefs.range, showWith, live, w],
  );
  // the plan as it is, for comparison, while the what-if numbers differ
  const plan = useMemo(
    () => (isChanged ? runAll(s, ids, months, { real: prefs.real, range: false, rangeWith: showWith }, live) : null),
    [isChanged, s, ids, months, prefs.real, showWith, live],
  );
  const inflation = w.inflation ?? s.settings.inflationPct;
  const now = thisMonth();
  const hist = useHistory(s, runs, months);
  const H = hist.length; // months of actual history before now
  const n = H + months + 1;
  const first = addMonths(now, -H);
  const pad = (xs: number[]) => [...new Array<null>(H).fill(null), ...xs];

  const withTotal = sum(runs.map((r) => r.with.balance), months + 1);
  const withoutTotal = sum(runs.map((r) => r.without.balance), months + 1);
  const contributed = sum(runs.map((r) => r.with.contributed), months + 1);
  const feesWith = sum(runs.map((r) => r.with.fees), months + 1);
  const feesWithout = sum(runs.map((r) => r.without.fees), months + 1);
  const taxWith = sum(runs.map((r) => r.taxWith ?? []), months + 1);
  const taxWithout = sum(runs.map((r) => r.taxWithout ?? []), months + 1);
  const planTotal = plan ? sum(plan.map((r) => (showWith ? r.with.balance : r.without.balance)), months + 1) : null;
  const low = prefs.range ? sum(runs.map((r) => r.low!), months + 1) : null;
  const high = prefs.range ? sum(runs.map((r) => r.high!), months + 1) : null;
  const start = withTotal[0];
  const today = plan ? plan.reduce((a, r) => a + r.now, 0) : start; // the actual line ends here, whatever start is tried
  const stacked = prefs.split === "sources" && runs.length > 1;

  let series: ChartSeries[];
  if (stacked) {
    const pick = (r: SourceRun) => (showWith ? r.with.balance : r.without.balance);
    series = runs.map((r) => ({ id: r.source.id, label: r.source.name, color: sourceColor(r.source), values: [...hist.map((h) => h.by[r.source.id] ?? 0), ...pick(r)] }));
  } else {
    series = [];
    if (showWith) series.push({ id: "with", label: "With contributions", color: WITH_COLOR, values: pad(withTotal) });
    if (showWithout) series.push({ id: "without", label: "Without contributions", color: WITHOUT_COLOR, values: pad(withoutTotal), dashed: prefs.contrib === "both" });
    if (H) series.unshift({ id: "actual", label: "Actual", color: "var(--ink)", values: [...hist.map((h) => (h.recorded ? h.total : null)), today], connect: true });
  }

  const end = months;
  const fmtD = (v: number) => fmt(v, D);
  const fmtC = (v: number) => fmt(v, D, { compact: true });
  const endYm = addMonths(now, months);
  const label = prefs.years === 1 ? "In 1 year" : `In ${prefs.years} years`;
  const realNote = prefs.real ? ` in today's money (${pct(inflation)} inflation)` : "";
  const afterTax = (v: number, tx: number) => w.tax > 0 && tx > 0 && <span className="muted small">After tax {fmtC(v - tx)}</span>;

  return (
    <Ordered page="projection" cards={[
      ["controls", controls],
      ["whatif", <WhatIfCard s={s} w={w} ids={ids} set={setWhat} sources={picked} runs={runs} plan={plan} months={months} showWith={showWith} real={prefs.real} label={label} />],
      ["chart",
      <FinCard page="projection" id="chart" title={<>{label}<span className="muted small"> · {monthLabel(endYm)}{realNote}{isChanged ? " · what if" : ""}</span></>}
        count={fmtC(showWith ? withTotal[end] : withoutTotal[end])}>
        <div className="tiles">
          {showWith && (
            <div className="tile">
              <span className="tile-label"><i className="key-line" style={{ background: WITH_COLOR }} />With contributions</span>
              <b className="tile-value">{fmtD(withTotal[end])}</b>
              {low && high && showWith && <span className="muted small">{fmtC(low[end])} – {fmtC(high[end])}</span>}
              {afterTax(withTotal[end], taxWith[end])}
            </div>
          )}
          {showWithout && (
            <div className="tile">
              <span className="tile-label"><i className={`key-line${prefs.contrib === "both" ? " dashed" : ""}`} style={{ background: WITHOUT_COLOR, color: WITHOUT_COLOR }} />Without contributions</span>
              <b className="tile-value">{fmtD(withoutTotal[end])}</b>
              {low && high && !showWith && <span className="muted small">{fmtC(low[end])} – {fmtC(high[end])}</span>}
              {afterTax(withoutTotal[end], taxWithout[end])}
            </div>
          )}
        </div>
        <TimeChart
          n={n} title={`Projected balance, ${label.toLowerCase()}`}
          xLabel={(i) => `${monthLabel(addMonths(first, i))}${i < H ? " · actual" : i === H ? " · now" : ""}`}
          xTick={(i) => { const ym = addMonths(first, i); return n > 25 ? ym.slice(0, 4) : monthTick(ym); }}
          xTicks={monthTicks(first, n)}
          series={series} stacked={stacked}
          overlay={planTotal ? { id: "plan", label: "Your plan", color: "var(--muted)", dashed: true, values: pad(planTotal) } : undefined}
          band={low && high && !stacked ? { lo: pad(low), hi: pad(high), label: `Range (return ±${pct(s.settings.spreadPct)})`, color: showWith ? WITH_COLOR : WITHOUT_COLOR } : undefined}
          today={H || undefined}
          format={fmtD} tick={fmtC} endLabels height={260}
        />
        {stacked && prefs.contrib === "both" && <p className="muted small">Stacked with contributions. Pick "Without" to stack those instead.</p>}
      </FinCard>],

      ["breakdown",
      <FinCard page="projection" id="breakdown" title="How it gets there">
        <dl className="breakdown">
          <div><dt>{startLabel === "Today" ? "Today" : "Starting value"}</dt><dd>{fmtD(start)}</dd></div>
          {showWith && <div><dt>You put in</dt><dd>+{fmtD(contributed[end])}</dd></div>}
          {showWith && <div><dt>Growth, with contributions</dt><dd className="pos">+{fmtD(withTotal[end] - start - contributed[end] + feesWith[end])}</dd></div>}
          {showWith && <div><dt>Fees, with contributions</dt><dd className="neg">−{fmtD(feesWith[end])}</dd></div>}
          {showWithout && <div><dt>Growth, without contributions</dt><dd className="pos">+{fmtD(withoutTotal[end] - start + feesWithout[end])}</dd></div>}
          {showWithout && <div><dt>Fees, without contributions</dt><dd className="neg">−{fmtD(feesWithout[end])}</dd></div>}
          {w.tax > 0 && showWith && <div><dt>Tax on the gains, with contributions</dt><dd className="neg">−{fmtD(taxWith[end])}</dd></div>}
          {w.tax > 0 && showWithout && <div><dt>Tax on the gains, without contributions</dt><dd className="neg">−{fmtD(taxWithout[end])}</dd></div>}
        </dl>
        {prefs.real && <p className="muted small">Every amount is in today's money: future amounts are divided by {pct(inflation)} inflation a year.</p>}
        {runs.some((r) => r.source.currency !== D) && (
          <p className="muted small">{D === "ILS" ? "$" : "₪"} investments are projected in their own currency and shown at today's rate ({s.settings.usdIls.toFixed(2)} ₪ per $).</p>
        )}
      </FinCard>],

      ["bysource", runs.length > 1 && <BySource runs={runs} end={end} D={D} showWith={showWith} showWithout={showWithout} label={label} startLabel={startLabel} />],
      ["years", <YearTable years={prefs.years} D={D} showWith={showWith} showWithout={showWithout} withTotal={withTotal} withoutTotal={withoutTotal} contributed={contributed} />],
    ]} />
  );
}

/** The actual total of the picked sources at each past month's end (each source's latest balance by then),
    for up to a quarter of the period before now (at least 6 months, at most 5 years), only as far back as
    there are balances. `recorded`: some picked source has a balance dated in that month (the line joins those). */
function useHistory(s: AppState, runs: SourceRun[], months: number): { total: number; by: Record<string, number>; recorded: boolean }[] {
  const now = thisMonth();
  const earliest = runs.map((r) => snapshotsOf(s, r.source.id)[0]?.date).filter(Boolean).sort()[0];
  if (!earliest) return [];
  const want = Math.min(60, Math.max(6, Math.round(months / 4)));
  let H = 0;
  while (H < want && addMonths(now, -(H + 1)) >= earliest.slice(0, 7)) H++;
  const out: { total: number; by: Record<string, number>; recorded: boolean }[] = [];
  for (let k = H; k >= 1; k--) {
    const ym = addMonths(now, -k);
    const date = monthEnd(ym);
    const recorded = runs.some((r) => snapshotsOf(s, r.source.id).some((x) => x.date.startsWith(ym)));
    const by: Record<string, number> = {};
    let total = 0;
    for (const r of runs) {
      const b = balanceOf(s, r.source.id, date);
      const v = b ? toDisplay(s, b.balance, r.source.currency) : 0;
      by[r.source.id] = v;
      total += v;
    }
    out.push({ total, by, recorded });
  }
  // Past balances are shown as they were; "today's money" only deflates the future.
  return out;
}

function BySource({ runs, end, D, showWith, showWithout, label, startLabel }: { runs: SourceRun[]; end: number; D: Currency; showWith: boolean; showWithout: boolean; label: string; startLabel: string }) {
  const tot = (f: (r: SourceRun) => number) => runs.reduce((a, r) => a + f(r), 0);
  return (
    <FinCard page="projection" id="bysource" title={<>By investment <span className="muted small">· {label.toLowerCase()}</span></>} count={`${runs.length}`}>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr><th scope="col">Investment</th><th scope="col">{startLabel}</th>{showWith && <th scope="col">With</th>}{showWithout && <th scope="col">Without</th>}</tr>
          </thead>
          <tbody>
            {runs.map((r) => (
              <tr key={r.source.id}>
                <th scope="row"><span className="swatch sm" style={{ background: sourceColor(r.source) }} aria-hidden="true" /> {r.source.name}</th>
                <td>{fmt(r.now, D, { compact: true })}</td>
                {showWith && <td>{fmt(r.with.balance[end], D, { compact: true })}</td>}
                {showWithout && <td>{fmt(r.without.balance[end], D, { compact: true })}</td>}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">Total</th>
              <td>{fmt(tot((r) => r.now), D, { compact: true })}</td>
              {showWith && <td>{fmt(tot((r) => r.with.balance[end]), D, { compact: true })}</td>}
              {showWithout && <td>{fmt(tot((r) => r.without.balance[end]), D, { compact: true })}</td>}
            </tr>
          </tfoot>
        </table>
      </div>
    </FinCard>
  );
}

function YearTable({ years, D, showWith, showWithout, withTotal, withoutTotal, contributed }: {
  years: number; D: Currency; showWith: boolean; showWithout: boolean; withTotal: number[]; withoutTotal: number[]; contributed: number[];
}) {
  const now = thisMonth();
  const rows = Array.from({ length: years }, (_, k) => (k + 1) * 12);
  return (
    <FinCard page="projection" id="years" title="Year by year" defaultOpen={false} count={`${years} ${years === 1 ? "row" : "rows"}`}>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr><th scope="col">Year</th>{showWith && <th scope="col">Put in</th>}{showWith && <th scope="col">With</th>}{showWithout && <th scope="col">Without</th>}</tr>
          </thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m}>
                <th scope="row">{m / 12} <span className="muted">· {monthLabel(addMonths(now, m), true)}</span></th>
                {showWith && <td>{fmt(contributed[m], D, { compact: true })}</td>}
                {showWith && <td>{fmt(withTotal[m], D, { compact: true })}</td>}
                {showWithout && <td>{fmt(withoutTotal[m], D, { compact: true })}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </FinCard>
  );
}
