/* An RSU source's page parts: the Vesting card (what's mine now and what's still to vest, by year, each grant's
   batches), the Sell now or wait card (before and after tax, now, on the 102 date, once all is in), the grant sheet (ticker, grant date, vesting dates pasted from the equity portal, Section 102's tax
   inputs) and a batch's sheet (shares sold). The math is lib/rsu.ts and lib/market.ts. */
import { useMemo, useRef, useState, type FormEvent } from "react";
import { dayLabel, shortDate, todayStr } from "../lib/dates";
import { cleanSymbol, type GrantValue, type LiveValue } from "../lib/market";
import { convert, fmt, num, parseAmount, pct } from "../lib/money";
import { DEFAULT_CAPITAL_PCT, DEFAULT_INCOME_PCT, date102, grantStatus, guessOrder, heldOf, parseVests, saleScenarios, taxOnSale, type DateOrder, type SaleScenario } from "../lib/rsu";

import type { AppState } from "../state/store";
import { deleteGrant, saveGrant, setVestSold } from "../state/actions";
import { refreshMarket, useMarket } from "../state/market";
import type { Currency, Grant, Source, Vest } from "../types";
import { BarChart } from "./BarChart";
import { IconEdit, IconPlus, IconRepeat } from "./Icons";
import { priceTime } from "./MarketCard";
import { FinCard } from "./FinCards";
import { AmountInput, Field, PercentInput, Seg, Sheet, closeSheet } from "./ui";

/** The two series of the vesting chart and tiles: fixed, so they never match each other or follow the source's colour. */
const MINE = "var(--s1)";
const STILL = "var(--s4)";

/** Value of `shares` of a grant in the source's currency, from its priced row (null without a price). */
const perShareOf = (g?: GrantValue) => (g?.quote && g.value != null && g.vested ? g.value / g.vested : g?.quote && g.unvestedValue != null && g.unvested ? g.unvestedValue / g.unvested : null);

export function RsuCard({ source, lv }: { source: Source; lv?: LiveValue }) {
  const { status } = useMarket();
  const [grantSheet, setGrantSheet] = useState<Grant | "new" | null>(null);
  const [vestSheet, setVestSheet] = useState<{ grant: Grant; vest: Vest } | null>(null);
  const C = source.currency;
  const grants = source.grants ?? [];
  const today = todayStr();
  const rows = lv?.rsu?.grants;
  const rowOf = (g: Grant) => rows?.find((r) => r.grant.id === g.id);

  // value by the year its batches vest (shares when a price is missing)
  const years = useMemo(() => {
    const priced = grants.every((g) => perShareOf(rowOf(g)) != null);
    const m = new Map<string, { vested: number; unvested: number }>();
    for (const g of grants) {
      const ps = priced ? perShareOf(rowOf(g))! : 1;
      for (const v of g.vests) {
        const y = v.date.slice(0, 4);
        const x = m.get(y) ?? { vested: 0, unvested: 0 };
        if (v.date <= today) x.vested += heldOf(v) * ps; else x.unvested += heldOf(v) * ps;
        m.set(y, x);
      }
    }
    return { priced, list: [...m.entries()].sort(([a], [b]) => (a < b ? -1 : 1)) };
  }, [grants, rows, today]); // eslint-disable-line react-hooks/exhaustive-deps

  const next = grants.flatMap((g) => { const st = grantStatus(g, today); return st.next ? [{ g, v: st.next }] : []; }).sort((a, b) => (a.v.date < b.v.date ? -1 : 1))[0];
  const nextValue = next ? perShareOf(rowOf(next.g)) : null;
  const vestedShares = grants.reduce((a, g) => a + grantStatus(g, today).vested, 0);
  const unvestedShares = grants.reduce((a, g) => a + grantStatus(g, today).unvested, 0);
  const fmtV = (v: number) => (years.priced ? fmt(v, C, { compact: true }) : `${num(v)} sh`);

  return (
    <FinCard page="source" id="market" title="Vesting" count={lv ? fmt(lv.value, C) : undefined}
      link={<button type="button" className="btn ghost sm" onClick={() => setGrantSheet("new")}><IconPlus /> Add a grant</button>}>

      {!grants.length ? (
        <p className="muted small">Add a grant: the company's ticker, the grant date, and the vesting dates pasted from your equity portal (a date and the shares on each line). Each batch is yours from its date.</p>
      ) : (
        <>
          <div className="tiles">
            <div className="tile">
              <span className="tile-label"><i className="key-rect" style={{ background: MINE }} />Yours now</span>
              <b className="tile-value">{lv ? fmt(lv.value, C) : `${num(vestedShares)} shares`}</b>
              <span className="muted small">
                {lv ? `${num(vestedShares)} shares` : ""}
                {lv?.rsu?.tax != null && lv.value > 0 ? ` · ≈ ${fmt(lv.value - lv.rsu.tax, C)} after tax` : ""}
              </span>
            </div>
            <div className="tile">
              <span className="tile-label"><i className="key-rect" style={{ background: STILL }} />Still vesting</span>
              <b className="tile-value">{lv?.rsu ? fmt(lv.rsu.unvested, C) : `${num(unvestedShares)} shares`}</b>
              <span className="muted small">{lv?.rsu ? `${num(unvestedShares)} shares at today's price` : ""}</span>
            </div>
          </div>
          {next && (
            <p className="small">
              Next: <b>{dayLabel(next.v.date)}</b>, {num(heldOf(next.v))} {cleanSymbol(next.g.symbol)}
              {nextValue != null ? <> ≈ {fmt(heldOf(next.v) * nextValue, C)}</> : null}
            </p>
          )}
          {years.list.length > 1 && (
            <BarChart
              title={`${source.name}: ${years.priced ? "value" : "shares"} vesting each year`}
              labels={years.list.map(([y]) => y)} tipLabels={years.list.map(([y]) => y)}
              series={[
                { id: "mine", label: "Yours now", color: MINE, values: years.list.map(([, x]) => x.vested) },
                { id: "still", label: "Still vesting", color: STILL, values: years.list.map(([, x]) => x.unvested) },
              ]}
              format={years.priced ? (v) => fmt(v, C) : (v) => `${num(v)} shares`} tick={fmtV} height={180}
            />
          )}

          {grants.map((g) => (
            <GrantBlock key={g.id} g={g} row={rowOf(g)} C={C} bad={status.bad[cleanSymbol(g.symbol)]}
              onEdit={() => setGrantSheet(g)} onVest={(vest) => setVestSheet({ grant: g, vest })} />
          ))}

          {status.needKey && <p className="small form-error">Prices need a Twelve Data key: <a href="#finance/settings">Finance settings</a> → Market prices.</p>}
          {status.error && <p className="small form-error" role="status">{status.error}</p>}
          <div className="mk-foot muted small">
            <span>{status.busy ? "Updating prices…" : lv ? `Prices ${priceTime(lv.time)}` : "No prices yet"}</span>
            <button type="button" className="text-btn" disabled={status.busy} onClick={() => void refreshMarket(true)}><IconRepeat width={14} height={14} /> Refresh</button>
          </div>
          <p className="muted small">After tax is an estimate under Section 102's capital-gains track, for a sale from 24 months after the grant at today's price: the price at grant taxed as income, the rest at the capital-gains rate. No surtax.</p>
        </>
      )}

      {grantSheet && <GrantSheet source={source} grant={grantSheet === "new" ? undefined : grantSheet} onClose={() => setGrantSheet(null)} />}
      {vestSheet && <VestSheet source={source} grant={vestSheet.grant} vest={vestSheet.vest} onClose={() => setVestSheet(null)} />}
    </FinCard>
  );
}

// ── sell now or wait ──────────────────────────────────────────

const SCENARIO: Record<SaleScenario["key"], string> = { now: "Sell now", at102: "Wait for the 102 date", all: "Wait until all has vested" };

/** What selling would leave, before and after tax: now, on the 102 date, once every batch is in. At today's price,
    or a price typed in to see another; amounts in the source's currency. */
export function SellCard({ s, source, lv }: { s: AppState; source: Source; lv?: LiveValue }) {
  const grants = (source.grants ?? []).filter((g) => g.vests.some((v) => heldOf(v) > 0));
  const C = source.currency;
  const [prices, setPrices] = useState<Record<string, number>>({});
  if (!grants.length) return null;
  const today = todayStr();
  const quoteOf = (g: Grant) => lv?.rsu?.grants.find((r) => r.grant.id === g.id)?.quote;
  const inC = (amount: number, g: Grant) => convert(amount, quoteOf(g)?.currency === "ILS" ? "ILS" : "USD", C, s.settings);
  const money = (amount: number, g: Grant) => fmt(inC(amount, g), C);

  return (
    <FinCard page="source" id="sell" title="Sell now or wait">
      {grants.map((g) => {
        const q = quoteOf(g);
        const typed = prices[g.id];
        const price = typed > 0 ? typed : q?.price;
        const sym = cleanSymbol(g.symbol);
        const d102 = date102(g.granted);
        if (!price) return <p key={g.id} className="muted small">{sym}: waiting for its price.</p>;
        const sc = saleScenarios(g, price, today);
        const now = sc[0];
        // the shares held today, sold on the 102 date instead
        const later = now.shares && d102 > today ? taxOnSale(g, now.shares, price, d102) : null;
        return (
          <div key={g.id} className="sell-grant">
            {grants.length > 1 && <b>{sym}{g.name ? ` · ${g.name}` : ""}</b>}
            <div className="sell-price">
              <span className="small">At</span>
              <div className="sell-price-box"><AmountInput currency={q?.currency === "ILS" ? "ILS" : "USD"} value={g.id in prices ? typed : price} onChange={(v) => setPrices((p) => ({ ...p, [g.id]: v }))} /></div>
              <span className="small">{q && !(typed > 0 && typed !== q.price) ? "a share, today's price" : "a share"}</span>
              {g.id in prices && q && typed !== q.price && <button type="button" className="text-btn small" onClick={() => setPrices((p) => { const x = { ...p }; delete x[g.id]; return x; })}>Today's price</button>}
            </div>
            <div className="sell-scenarios">
              {sc.map((x) => (
                <div key={x.key} className={`sell-sc${x.key === "now" ? "" : " later"}`}>
                  <div className="sell-sc-head">
                    <b>{SCENARIO[x.key]}</b>
                    <span className="muted small">{x.key === "now" ? "today" : shortDate(x.date)} · {num(x.shares)} shares</span>
                  </div>
                  {!x.shares ? <p className="muted small">Nothing vested yet.</p> : (
                    <dl className="breakdown">
                      <div><dt>Before tax</dt><dd>{money(x.gross, g)}</dd></div>
                      {x.tax ? (
                        <>
                          {x.tax.early ? (
                            <div><dt>Income tax {pct(x.tax.incomePct)}, all of it (before the 102 date)</dt><dd className="neg">−{money(x.tax.income, g)}</dd></div>
                          ) : (
                            <>
                              <div><dt>Income tax {pct(x.tax.incomePct)} on {money(x.tax.incomeBase, g)} (the price at grant)</dt><dd className="neg">−{money(x.tax.income, g)}</dd></div>
                              <div><dt>Capital gains {pct(x.tax.capitalPct)} on {money(x.tax.capitalBase, g)} (the rise since)</dt><dd className="neg">−{money(x.tax.capital, g)}</dd></div>
                            </>
                          )}
                          <div><dt>Tax in all <span className="muted">({pct((x.tax.total / x.gross) * 100)})</span></dt><dd className="neg">−{money(x.tax.total, g)}</dd></div>
                          <div className="sell-net"><dt>After tax</dt><dd>{money(x.gross - x.tax.total, g)}</dd></div>
                        </>
                      ) : (
                        <div><dt>Tax</dt><dd className="muted">Add the price at grant</dd></div>
                      )}
                    </dl>
                  )}
                </div>
              ))}
            </div>
            {later && now.tax && (
              <p className="small sell-diff">
                The {num(now.shares)} shares you have now: sold today, <b>{money(now.tax.total, g)}</b> tax; held until {shortDate(d102)},{" "}
                <b>{money(later.total, g)}</b>. Waiting leaves <b className={now.tax.total - later.total >= 0 ? "pos" : "neg"}>{fmt(inC(now.tax.total - later.total, g), C, { sign: true })}</b> more after tax, at this price.
              </p>
            )}
            {later === null && now.shares > 0 && d102 > today && <p className="small muted">Add the price at grant (edit the grant) to see what waiting for the 102 date saves.</p>}
          </div>
        );
      })}
      <p className="muted small">An estimate under Section 102's capital-gains track: before 24 months from the grant the whole value is taxed as income; from then the price at grant as income and the rise as capital gains. Later dates use the price above, not a forecast. No surtax or national insurance; check with your company's plan or an advisor before selling.</p>
    </FinCard>
  );
}

function GrantBlock({ g, row, C, bad, onEdit, onVest }: { g: Grant; row?: GrantValue; C: Currency; bad?: string; onEdit: () => void; onVest: (v: Vest) => void }) {
  const today = todayStr();
  const ps = perShareOf(row);
  const d102 = date102(g.granted);
  const vests = [...g.vests].sort((a, b) => (a.date < b.date ? -1 : 1));
  return (
    <div className="rsu-grant">
      <div className="row-head">
        <div>
          <b>{cleanSymbol(g.symbol)}{g.name ? ` · ${g.name}` : ""}</b>
          <span className="muted small rsu-meta">
            Granted {shortDate(g.granted)}{row?.quote ? ` · ${fmt(row.quote.price, row.quote.currency === "ILS" ? "ILS" : "USD", { cents: true })} a share` : bad ? ` · ${bad}` : ""}
          </span>
          <span className="muted small rsu-meta">
            {today < d102 ? `102: selling before ${shortDate(d102)} is taxed as income` : `102: past 24 months (${shortDate(d102)})`}
            {!g.grantPrice ? " · add the price at grant for the after-tax estimate" : ""}
          </span>
        </div>
        <button type="button" className="icon-btn" aria-label={`Edit the ${cleanSymbol(g.symbol)} grant`} onClick={onEdit}><IconEdit /></button>
      </div>
      <ul className="snap-list">
        {vests.map((v) => {
          const mine = v.date <= today;
          const held = heldOf(v);
          return (
            <li key={v.date}>
              <button type="button" className="snap-row" onClick={() => onVest(v)}>
                <span>
                  {shortDate(v.date)}
                  {mine ? <span className="tag">{held ? "Yours" : "Sold"}</span> : null}
                </span>
                <span className="snap-amt">
                  <b>{ps != null && held ? fmt(held * ps, C) : `${num(held)} sh`}</b>
                  <span className="muted small">{num(v.shares)} shares{v.sold ? `, ${num(v.sold)} sold` : ""}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The vesting dates as text to edit: a batch a line. */
const vestText = (vs: Vest[]) => vs.map((v) => `${v.date}  ${v.shares}`).join("\n");

function GrantSheet({ source, grant, onClose }: { source: Source; grant?: Grant; onClose: () => void }) {
  const [symbol, setSymbol] = useState(grant?.symbol ?? source.grants?.[0]?.symbol ?? "");
  const [name, setName] = useState(grant?.name ?? "");
  const [granted, setGranted] = useState(grant?.granted ?? "");
  const [text, setText] = useState(grant ? vestText(grant.vests) : "");
  const [order, setOrder] = useState<DateOrder | null>(null);
  const [grantPrice, setGrantPrice] = useState<number>(grant?.grantPrice ?? NaN);
  const [incomePct, setIncomePct] = useState(grant?.incomePct ?? DEFAULT_INCOME_PCT);
  const [capitalPct, setCapitalPct] = useState(grant?.capitalPct ?? DEFAULT_CAPITAL_PCT);
  const [err, setErr] = useState("");
  const form = useRef<HTMLFormElement>(null);

  const ambiguous = /(?<![\d-/.])\d{1,2}[/.-]\d{1,2}[/.-](?:\d{4}|\d{2})(?!\d)/.test(text);
  const used = order ?? guessOrder(text);
  const parsed = useMemo(() => parseVests(text, used), [text, used]);
  const total = parsed.vests.reduce((a, v) => a + v.shares, 0);

  function submit(e: FormEvent) {
    e.preventDefault();
    setErr("");
    const sym = cleanSymbol(symbol);
    if (!/^[A-Z0-9.\-]{1,12}$/.test(sym)) { setErr("Type the company's ticker, e.g. NVDA."); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(granted)) { setErr("Choose the grant date."); return; }
    if (!parsed.vests.length) { setErr("Paste the vesting dates: a date and the number of shares on each line."); return; }
    // keep what was sold of batches on the same dates
    const sold = new Map((grant?.vests ?? []).map((v) => [v.date, v.sold]));
    const vests = parsed.vests.map((v) => { const s = sold.get(v.date); return s ? { ...v, sold: Math.min(s, v.shares) } : v; });
    saveGrant(source.id, {
      symbol: sym, ...(name.trim() ? { name: name.trim() } : {}), granted, vests,
      ...(grantPrice > 0 ? { grantPrice } : {}),
      ...(incomePct !== DEFAULT_INCOME_PCT ? { incomePct } : {}),
      ...(capitalPct !== DEFAULT_CAPITAL_PCT ? { capitalPct } : {}),
    }, grant?.id);
    void refreshMarket();
    closeSheet(form.current);
  }

  return (
    <Sheet title={grant ? `Edit the ${cleanSymbol(grant.symbol)} grant` : "New grant"} onClose={onClose}>
      <form ref={form} className="form-grid" data-unsaved="save" onSubmit={submit} noValidate>
        <div className="form-row">
          <Field label="Ticker" id="g-sym">
            <input id="g-sym" className="text-input" placeholder="NVDA" autoCapitalize="characters" autoComplete="off" spellCheck={false}
              value={symbol} data-autofocus={!grant || undefined} onChange={(e) => setSymbol(e.target.value.toUpperCase())} />
          </Field>
          <Field label="Granted on" id="g-date">
            <input id="g-date" type="date" className="text-input" value={granted} onChange={(e) => setGranted(e.target.value)} />
          </Field>
        </div>
        <Field label="Name" id="g-name" hint="Optional, e.g. 2026 refresh.">
          <input id="g-name" className="text-input" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>

        <Field label="Vesting dates" id="g-vests" hint="Paste them from your equity portal: a date and the number of shares on each line. Other lines are skipped.">
          <textarea id="g-vests" className="text-input rsu-paste" rows={6} spellCheck={false} placeholder={"15/03/2027  250\n15/06/2027  250\n15/09/2027  250"}
            value={text} onChange={(e) => setText(e.target.value)} />
        </Field>
        {ambiguous && (
          <div className="field">
            <span className="field-label">Dates like 03/04/2027 are</span>
            <Seg<DateOrder> className="full" label="Date order" value={used} onChange={setOrder}
              options={[{ id: "dmy", label: "Day / month" }, { id: "mdy", label: "Month / day" }]} />
          </div>
        )}
        {parsed.vests.length > 0 && (
          <div className="rsu-preview">
            <b className="small">{parsed.vests.length} {parsed.vests.length === 1 ? "batch" : "batches"}, {num(total)} shares</b>
            <ul className="muted small">
              {parsed.vests.map((v) => <li key={v.date}><span>{shortDate(v.date)}</span><span>{num(v.shares)}</span></li>)}
            </ul>
          </div>
        )}
        {parsed.bad.length > 0 && <p className="small form-error">No number of shares on: {parsed.bad.slice(0, 3).join(" · ")}{parsed.bad.length > 3 ? " …" : ""}</p>}

        <h3 className="form-h">Tax estimate (102)</h3>
        <Field label="Price at grant, a share" id="g-gp" hint="The 30 trading days' average before the grant, on the grant letter. It's taxed as income; the rise above it as capital gains.">
          <AmountInput id="g-gp" currency="USD" value={grantPrice} onChange={setGrantPrice} />
        </Field>
        <div className="form-row">
          <Field label="Your income tax rate" id="g-inc"><PercentInput id="g-inc" value={incomePct} onChange={setIncomePct} /></Field>
          <Field label="Capital gains" id="g-cap"><PercentInput id="g-cap" value={capitalPct} onChange={setCapitalPct} /></Field>
        </div>

        {err && <p className="form-error" role="alert">{err}</p>}
        <button type="submit" className="btn primary">{grant ? "Save" : "Add grant"}</button>
        {grant && <button type="button" className="btn ghost danger" onClick={() => { deleteGrant(source.id, grant.id); closeSheet(form.current); }}>Remove this grant</button>}
      </form>
    </Sheet>
  );
}

function VestSheet({ source, grant, vest, onClose }: { source: Source; grant: Grant; vest: Vest; onClose: () => void }) {
  const [sold, setSold] = useState(vest.sold ? String(vest.sold) : "");
  const form = useRef<HTMLFormElement>(null);
  const n = sold.trim() ? parseAmount(sold) : 0;
  const ok = !Number.isNaN(n) && n >= 0 && n <= vest.shares;
  const mine = vest.date <= todayStr();

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!ok) return;
    setVestSold(source.id, grant.id, vest.date, n);
    closeSheet(form.current);
  }

  return (
    <Sheet title={`${cleanSymbol(grant.symbol)} · ${shortDate(vest.date)}`} onClose={onClose}>
      <form ref={form} className="form-grid" data-unsaved="save" onSubmit={submit} noValidate>
        <p className="small">{num(vest.shares)} shares, {mine ? "yours since" : "yours on"} {dayLabel(vest.date)}.</p>
        <Field label="Shares sold" id="v-sold" hint="Sold shares no longer count in the value.">
          <input id="v-sold" className="text-input" inputMode="decimal" autoComplete="off" value={sold} data-autofocus aria-invalid={!ok || undefined}
            onChange={(e) => setSold(e.target.value)} />
        </Field>
        {!ok && <p className="form-error" role="alert">Between 0 and {num(vest.shares)}.</p>}
        <div className="btn-row">
          <button type="submit" className="btn primary" disabled={!ok}>Save</button>
          <button type="button" className="btn ghost" onClick={() => setSold(String(vest.shares))}>All of it</button>
        </div>
      </form>
    </Sheet>
  );
}
