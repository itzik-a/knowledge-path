/* A source page's card for today's value from the market: its holdings at their prices, or the estimate from the
   fund it follows; the prices' time, Refresh, and what's missing. Set up in MarketSheet. */
import { dateStr, dayLabel, shortDate, todayStr } from "../lib/dates";
import { snapshotsOf } from "../lib/finance";
import { cleanSymbol, closeKey, trackBase, valueWay, type HoldingValue, type LiveValue } from "../lib/market";
import { fmt, num } from "../lib/money";
import { refreshMarket, useMarket } from "../state/market";
import type { AppState } from "../state/store";
import type { Currency, Source } from "../types";
import { IconEdit, IconRepeat } from "./Icons";
import { FinCard } from "./FinCards";

/** "16:05" today, else "Fri 4 Dec 22:00" */
export function priceTime(t: number): string {
  const d = new Date(t);
  const hm = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const day = dateStr(d);
  return day === todayStr() ? hm : `${dayLabel(day)} ${hm}`;
}

/** "+1.2%" / "−0.4%" */
export const signedPct = (x: number, digits = 1) => `${x >= 0 ? "+" : "−"}${num(Math.abs(x) * 100, digits)}%`;

/** Today's change as "+$120 (+0.4%) today", or nothing. */
export function DayChange({ lv, C }: { lv: LiveValue; C: Currency }) {
  if (lv.day == null || !lv.value) return null;
  const before = lv.value - lv.day;
  return (
    <span className={lv.day >= 0 ? "pos" : "neg"}>
      {fmt(lv.day, C, { sign: true })}{before > 0 ? ` (${signedPct(lv.day / before, 2)})` : ""} today
    </span>
  );
}

export function MarketCard({ s, source, lv, onEdit }: { s: AppState; source: Source; lv?: LiveValue; onEdit: () => void }) {
  const { status, market } = useMarket();
  const way = valueWay(source);
  const C = source.currency;

  if (!way) {
    return (
      <FinCard page="source" id="market" title="Today's value" link={<button type="button" className="btn ghost sm" onClick={onEdit}>Set up</button>}>
        <p className="muted small">
          {["pension", "hishtalmut", "gemel"].includes(source.kind)
            ? "Estimate today's value between statements: the latest balance moves with the fund the track follows (SPY for an S&P 500 track)."
            : "Value it at market prices: list what the account holds (stocks, funds, coins) and the cash, and the value follows the market."}
        </p>
      </FinCard>
    );
  }

  const needKey = status.needKey && !(source.kind === "crypto" && way === "holdings");
  const foot = (
    <div className="mk-foot muted small">
      <span>{status.busy ? "Updating prices…" : lv ? `Prices ${priceTime(lv.time)}` : "No prices yet"}</span>
      <button type="button" className="text-btn" disabled={status.busy} onClick={() => void refreshMarket(true)}><IconRepeat width={14} height={14} /> Refresh</button>
    </div>
  );
  const problems = (
    <>
      {needKey && <p className="small form-error">Stock and fund prices need a Twelve Data key: <a href="#finance/settings">Finance settings</a> → Market prices.</p>}
      {status.error && <p className="small form-error" role="status">{status.error}</p>}
    </>
  );

  if (way === "holdings") {
    const rows = lv?.rows ?? (source.holdings ?? []).map((holding): HoldingValue => ({ holding, value: null, day: null }));
    const withCost = rows.some((r) => r.holding.avg || r.holding.cost);
    return (
      <FinCard page="source" id="market" title="Holdings" count={lv ? fmt(lv.value, C) : undefined}
        link={<button type="button" className="icon-btn" aria-label="Edit the holdings" onClick={onEdit}><IconEdit /></button>}>
        <div className="table-wrap">
          <table className="table mk-table">
            <thead>
              <tr><th scope="col">Holding</th><th scope="col">Value · today</th>{withCost && <th scope="col">Gain</th>}</tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const q = r.quote;
                const bad = status.bad[cleanSymbol(r.holding.symbol)];
                const gain = r.gain ?? null;
                const priceCur = q?.currency === "ILS" ? "ILS" : "USD";
                return (
                  <tr key={i}>
                    <th scope="row">
                      <b>{r.holding.symbol}</b>
                      <span className="muted small mk-sub">
                        {num(r.holding.qty, r.holding.qty % 1 ? 4 : 0)}{q ? ` × ${fmt(q.price, priceCur, { cents: true })}` : ""}
                        {r.holding.avg ? ` · avg ${fmt(r.holding.avg, priceCur, { cents: true })}` : ""}
                        {!q && (bad ? ` · ${bad}` : " · no price yet")}
                      </span>
                    </th>
                    <td>
                      {r.value != null ? fmt(r.value, C) : "—"}
                      {q?.prev ? <span className={`small mk-sub ${q.price >= q.prev ? "pos" : "neg"}`}>{signedPct(q.price / q.prev - 1)}</span> : null}
                    </td>
                    {withCost && (
                      <td className={gain == null ? undefined : gain >= 0 ? "pos" : "neg"}>
                        {gain != null ? <>{fmt(gain, C, { sign: true, compact: true })}{r.gainPct != null && <span className="small mk-sub">{signedPct(r.gainPct, 1)}</span>}</> : "—"}
                      </td>
                    )}
                  </tr>
                );
              })}
              {(source.cash ?? 0) > 0 && (
                <tr><th scope="row"><b>Cash</b></th><td>{fmt(source.cash!, C)}</td>{withCost && <td>—</td>}</tr>
              )}
            </tbody>
            {lv && (
              <tfoot>
                <tr>
                  <th scope="row">Total</th>
                  <td>
                    {fmt(lv.value, C)}
                    {lv.day != null && lv.value - lv.day > 0 ? <span className={`small mk-sub ${lv.day >= 0 ? "pos" : "neg"}`}>{signedPct(lv.day / (lv.value - lv.day))}</span> : null}
                  </td>
                  {withCost && <td className={lv.cost ? (lv.cost.value >= lv.cost.cost ? "pos" : "neg") : undefined}>{lv.cost ? <>{fmt(lv.cost.value - lv.cost.cost, C, { sign: true, compact: true })}<span className="small mk-sub">{signedPct(lv.cost.value / lv.cost.cost - 1, 1)}</span></> : "—"}</td>}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        {lv && lv.missing.length > 0 && <p className="small form-error">Not counted, no price: {lv.missing.join(", ")}.</p>}
        {problems}
        {foot}
      </FinCard>
    );
  }

  // track
  const sym = cleanSymbol(source.track!.symbol);
  const base = trackBase(snapshotsOf(s, source.id));
  const badClose = base ? status.bad[closeKey(sym, base.date)] : undefined;
  const fxApplies = !source.track!.hedged && C === "ILS";
  return (
    <FinCard page="source" id="market" title="Estimate" count={lv ? `≈ ${fmt(lv.value, C)}` : undefined}
      link={<button type="button" className="icon-btn" aria-label="Change the estimate" onClick={onEdit}><IconEdit /></button>}>
      {!base ? (
        <p className="muted small">Add a balance from a statement: the estimate moves it with {sym} after its date.</p>
      ) : lv ? (
        <dl className="breakdown">
          <div><dt>Balance on {shortDate(base.date)}</dt><dd>{fmt(base.balance, C)}</dd></div>
          <div><dt>{sym} since then</dt><dd className={lv.fund! >= 1 ? "pos" : "neg"}>{signedPct(lv.fund! - 1)}</dd></div>
          {fxApplies && <div><dt>The dollar since then</dt><dd className={lv.fx! >= 1 ? "pos" : "neg"}>{signedPct(lv.fx! - 1)}{market.rates[base.date] ? ` · ₪${market.rates[base.date].toFixed(3)} → ₪${s.settings.usdIls.toFixed(3)}` : ""}</dd></div>}
          <div><dt>Estimated today</dt><dd>{fmt(lv.value, C)}</dd></div>
        </dl>
      ) : (
        <p className="muted small">{badClose ?? status.bad[sym] ?? `Waiting for ${sym}'s prices.`}</p>
      )}
      <p className="muted small">Follows {sym}{source.track!.hedged ? ", currency-hedged" : ""}. Fees and the track's own mix aren't counted: the next statement's balance sets it right.</p>
      {problems}
      {foot}
    </FinCard>
  );
}
