/* Investments: the sources with their latest balance and the loans (#investments), one source's page
   (#investments/<id>) and one loan's page (#investments/loan/<id>, src/views/LoanPage.tsx). */
import { useState } from "react";
import { ExamplesNote } from "../components/ExamplesNote";
import { IconBack, IconEdit, IconNext, IconPlus } from "../components/Icons";
import { DayChange, MarketCard, priceTime } from "../components/MarketCard";
import { MarketSheet } from "../components/MarketSheet";
import { RsuCard, SellCard } from "../components/Rsu";
import { ArrangeButton, FinCard, Ordered } from "../components/FinCards";
import { SnapshotSheet } from "../components/SnapshotSheet";
import { SourceSheet } from "../components/SourceSheet";
import { SourceProjection } from "../components/SourceProjection";
import { TotalSheet } from "../components/TotalSheet";
import { TimeChart, monthTicks } from "../components/TimeChart";
import { addMonths, monthDiff, monthLabel, monthOf, monthTick, shortDate, thisMonth, todayStr } from "../lib/dates";
import { balanceOf, kindLabel, netWorth, snapshotsOf, sourceColor, toDisplay } from "../lib/finance";
import { fmt, pct } from "../lib/money";
import type { LiveValue } from "../lib/market";
import { addSnapshot, deleteSource, liveSources } from "../state/actions";
import { useLive } from "../state/market";
import { showToast } from "../lib/toast";
import { useAppState, type AppState } from "../state/store";
import { LoanList, LoanPage } from "./LoanPage";
import type { Snapshot, Source } from "../types";

export function Investments({ sub }: { sub?: string }) {
  const s = useAppState();
  const loan = sub?.startsWith("loan/") ? s.loans.find((x) => x.id === sub.slice(5) && !x.deletedAt) : undefined;
  if (loan) return <LoanPage s={s} loan={loan} />;
  const src = sub ? s.sources.find((x) => x.id === sub && !x.deletedAt) : undefined;
  if (sub && src) return <SourcePage s={s} source={src} />;
  return <SourceList s={s} />;
}

function SourceList({ s }: { s: AppState }) {
  const [adding, setAdding] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const sources = liveSources(s);
  const out = sources.filter((x) => x.excluded).length;
  const live = useLive(s);
  const nw = netWorth(s, undefined, live);
  const D = s.settings.display;

  return (
    <>
      <header className="page-head row-head">
        <div>
          <h1 className="display">Investments</h1>
          {sources.length > 0 && <p className="muted">{fmt(nw.assets, D)} in {sources.length - out} {sources.length - out === 1 ? "place" : "places"}{out > 0 ? ` · ${out} not in the total` : ""}</p>}
        </div>
        <div className="head-tools">
          <ArrangeButton page="investments" title="Investments" cards={LIST_CARDS} />
          <button type="button" className="btn primary sm" onClick={() => setAdding(true)}><IconPlus /> Add</button>
        </div>
      </header>
      <ExamplesNote />

      <Ordered page="investments" cards={[
        ["sources", sources.length === 0 ? (
        <section className="card empty">
          <h2>Where is your money invested?</h2>
          <p className="muted">Add each place: a pension fund, keren hishtalmut, a brokerage account, savings. Give it a balance, an expected return and what you add each month, and the projection does the rest.</p>
          <button type="button" className="btn primary" onClick={() => setAdding(true)}><IconPlus /> Add an investment</button>
        </section>
      ) : (
        <FinCard page="investments" id="sources" bare title="Your investments" count={`${sources.length} · ${fmt(nw.assets, D)}`}
          link={sources.length > 1 && <button type="button" className="btn ghost sm" onClick={() => setChoosing(true)}>{out > 0 ? `In the total: ${sources.length - out} of ${sources.length}` : "Choose the total"}</button>}>
          <ul className="src-list">
            {sources.map((x) => <li key={x.id}><SourceRow s={s} source={x} total={nw.assets} lv={live.get(x.id)} /></li>)}
          </ul>
        </FinCard>
      )],
        ["loans", <LoanList s={s} />],
      ]} />
      {choosing && <TotalSheet onClose={() => setChoosing(false)} />}
      {adding && <SourceSheet onClose={() => setAdding(false)} onSaved={(id) => { location.hash = `#finance/investments/${id}`; }} />}
    </>
  );
}

const LIST_CARDS = [{ id: "sources", name: "Your investments" }, { id: "loans", name: "Loans" }];
const SOURCE_CARDS = [
  { id: "market", name: "Today's value · Holdings · Vesting" },
  { id: "sell", name: "Sell now or wait (RSUs)" },
  { id: "projection", name: "In 10 years" },
  { id: "history", name: "Balance history" },
];

function SourceRow({ s, source, total, lv }: { s: AppState; source: Source; total: number; lv?: LiveValue }) {
  const b = balanceOf(s, source.id);
  const D = s.settings.display;
  const v = lv?.value ?? b?.balance;
  const inD = v != null ? toDisplay(s, v, source.currency) : 0;
  return (
    <a className={`card src-card${source.excluded ? " left-out" : ""}`} href={`#finance/investments/${source.id}`}>
      <span className="swatch" style={{ background: sourceColor(source) }} aria-hidden="true" />
      <span className="src-card-main">
        <span className="src-card-name">{source.name}{source.example && <span className="tag">Example</span>}{source.excluded && <span className="tag">Not in total</span>}</span>
        <span className="muted small">
          {lv ? <>{lv.how === "track" ? "Estimated" : lv.how === "rsu" ? `Vested${lv.rsu?.unvested ? ` · ${fmt(lv.rsu.unvested, source.currency, { compact: true })} to vest` : ""}` : "Market value"}{lv.day != null && lv.value - lv.day > 0 ? <> · <span className={lv.day >= 0 ? "pos" : "neg"}>{lv.day >= 0 ? "+" : "−"}{Math.abs(Math.round((lv.day / (lv.value - lv.day)) * 1000) / 10)}% today</span></> : ""}</>
            : <>{pct(source.returnPct)} a year{source.monthly > 0 ? ` · ${fmt(source.monthly, source.currency)} a month` : ""}</>}
        </span>
      </span>
      <span className="src-card-amt">
        <b>{v != null ? `${lv?.how === "track" ? "≈ " : ""}${fmt(v, source.currency)}` : "No balance"}</b>
        <span className="muted small">
          {v != null && source.currency !== D ? `${fmt(inD, D)} · ` : ""}{v != null ? (total > 0 && !source.excluded ? `${Math.round((inD / total) * 100)}%` : "") : "Add one"}
        </span>
      </span>
      <IconNext className="chev" />
    </a>
  );
}

function SourcePage({ s, source }: { s: AppState; source: Source }) {
  const [editing, setEditing] = useState(false);
  const [snapSheet, setSnapSheet] = useState<Snapshot | "new" | null>(null);
  const [market, setMarket] = useState(false);
  const live = useLive(s);
  const lv = live.get(source.id);
  const snaps = snapshotsOf(s, source.id);
  const b = snaps[snaps.length - 1];
  const C = source.currency;
  const D = s.settings.display;

  return (
    <>
      <a className="back" href="#finance/investments"><IconBack /> Investments</a>
      <header className="src-head card">
        <div className="row-head">
          <div>
            <span className="eyebrow"><span className="swatch sm" style={{ background: sourceColor(source) }} aria-hidden="true" /> {kindLabel(source.kind)}{source.example ? " · Example" : ""}</span>
            <h1 className="display">{source.name}</h1>
          </div>
          <div className="head-tools">
            <ArrangeButton page="source" title="an investment's page" cards={SOURCE_CARDS.filter((c) => c.id !== "sell" || source.kind === "rsu")} />
            <button type="button" className="icon-btn" aria-label={`Edit ${source.name}`} onClick={() => setEditing(true)}><IconEdit /></button>
          </div>
        </div>
        <div className="hero-row">
          {lv ? (
            <div>
              <span className="hero">{lv.how === "track" ? "≈ " : ""}{fmt(lv.value, C)}</span>
              <span className="muted small">
                {lv.how === "track" ? "Estimated today" : `${lv.how === "rsu" ? "Vested" : "Market value"}, prices ${priceTime(lv.time)}`}
                {C !== D ? ` · ${fmt(toDisplay(s, lv.value, C), D)} at ${s.settings.usdIls.toFixed(2)}` : ""}
              </span>
              <span className="small"><DayChange lv={lv} C={C} /></span>
              {lv.rsu?.tax != null && lv.value > 0 && <span className="muted small">≈ {fmt(lv.value - lv.rsu.tax, C)} after estimated tax</span>}
              {b && <span className="muted small">Last balance {fmt(b.balance, C)} on {shortDate(b.date)}</span>}
            </div>
          ) : (
            <div>
              <span className="hero">{b ? fmt(b.balance, C) : "—"}</span>
              <span className="muted small">
                {b ? `on ${shortDate(b.date)}` : "No balance yet"}
                {b && C !== D ? ` · ${fmt(toDisplay(s, b.balance, C), D)} at ${s.settings.usdIls.toFixed(2)}` : ""}
              </span>
            </div>
          )}
          <div className="btn-row">
            {(lv?.how === "holdings" || lv?.how === "rsu") && !lv.missing.length && (
              <button type="button" className="btn ghost" onClick={() => {
                addSnapshot(source.id, todayStr(), Math.round(lv.value * 100) / 100);
                showToast(`Saved ${fmt(lv.value, C)} as today's balance`);
              }}>Save as balance</button>
            )}
            <button type="button" className="btn primary" onClick={() => setSnapSheet("new")}><IconPlus /> Add balance</button>
          </div>
        </div>
        <dl className="facts">
          <div><dt>Expected return</dt><dd>{pct(source.returnPct, 2)} a year</dd></div>
          {source.kind !== "rsu" && <div><dt>Fees</dt><dd>{pct(source.feeBalancePct, 2)} of balance{source.feeDepositPct ? ` · ${pct(source.feeDepositPct, 2)} of deposits` : ""}</dd></div>}
          {source.kind !== "rsu" && <div><dt>Monthly</dt><dd>{source.monthly > 0 ? fmt(source.monthly, C) : "Nothing"}{source.monthly > 0 && source.raisePct ? `, +${pct(source.raisePct)} a year` : ""}</dd></div>}
          {source.excluded && <div><dt>Total</dt><dd>Not counted in net worth</dd></div>}
          {source.monthly > 0 && <div><dt>Until</dt><dd>{source.contribUntil ? monthLabel(source.contribUntil) : "No end date"}</dd></div>}
        </dl>
        {source.note && <p className="small note">{source.note}</p>}
      </header>

      <Ordered page="source" cards={[
        ["market", source.kind === "rsu" ? <RsuCard source={source} lv={lv} /> : <MarketCard s={s} source={source} lv={lv} onEdit={() => setMarket(true)} />],
        ["sell", source.kind === "rsu" && <SellCard s={s} source={source} lv={lv} />],
        ["projection", <SourceProjection s={s} source={source} live={live} />],
        ["history", <HistoryCard source={source} snaps={snaps} onSnap={setSnapSheet} />],
      ]} />

      <button type="button" className="btn ghost danger" onClick={() => { deleteSource(source.id); location.hash = "#finance/investments"; }}>Remove {source.name}</button>

      {editing && <SourceSheet source={source} onClose={() => setEditing(false)} />}
      {market && <MarketSheet source={source} onClose={() => setMarket(false)} />}
      {snapSheet && <SnapshotSheet source={source} snapshot={snapSheet === "new" ? undefined : snapSheet} onClose={() => setSnapSheet(null)} />}
    </>
  );
}

/** An investment's balances from statements: a chart and the list (a tap edits one). */
function HistoryCard({ source, snaps, onSnap }: { source: Source; snaps: Snapshot[]; onSnap: (x: Snapshot) => void }) {
  const C = source.currency;
  return (
    <FinCard page="source" id="history" title="Balance history" count={snaps.length ? `${snaps.length} ${snaps.length === 1 ? "balance" : "balances"}` : undefined}>
      {snaps.length === 0 ? (
        <p className="muted small">Add a balance from a statement now and then (monthly or quarterly is plenty). They build this chart and show whether you're ahead of the projection.</p>
      ) : (
        <>
          {snaps.length > 1 && <History snaps={snaps} source={source} />}
          <ul className="snap-list">
            {[...snaps].reverse().map((x, i, arr) => {
              const prev = arr[i + 1];
              const d = prev ? x.balance - prev.balance : null;
              return (
                <li key={x.id}>
                  <button type="button" className="snap-row" onClick={() => onSnap(x)}>
                    <span>{shortDate(x.date)}</span>
                    <span className="snap-amt">
                      <b>{fmt(x.balance, C)}</b>
                      {d != null && <span className={`small ${d >= 0 ? "pos" : "neg"}`}>{fmt(d, C, { sign: true })}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </FinCard>
  );
}

/** Balances by month: the month's latest balance; the line runs straight across months without one. */
function History({ snaps, source }: { snaps: Snapshot[]; source: Source }) {
  const first = monthOf(snaps[0].date);
  const last = monthOf(snaps[snaps.length - 1].date) > thisMonth() ? monthOf(snaps[snaps.length - 1].date) : thisMonth();
  const n = monthDiff(first, last) + 1;
  const values: (number | null)[] = new Array(n).fill(null);
  for (const x of snaps) values[monthDiff(first, monthOf(x.date))] = x.balance;
  const C = source.currency;
  return (
    <TimeChart
      n={n} title={`${source.name} balance by month`}
      xLabel={(i) => monthLabel(addMonths(first, i))} xTick={(i) => { const ym = addMonths(first, i); return n > 25 ? ym.slice(0, 4) : monthTick(ym); }}
      xTicks={monthTicks(first, n)}
      series={[{ id: "bal", label: "Balance", color: sourceColor(source), values, connect: true }]}
      format={(v) => fmt(v, C)} tick={(v) => fmt(v, C, { compact: true })}
      height={200} endLabels legend={false} zero={false}
    />
  );
}
