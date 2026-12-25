/* How a source gets today's value from the market: what it holds (stocks, funds, coins, plus cash), or a fund it
   follows (its latest balance moves with the fund). lib/market.ts values it; state/market.ts fetches the prices. */
import { useRef, useState, type FormEvent } from "react";
import { cleanSymbol, quoteKey, type Market } from "../lib/market";
import { findCoin, refreshMarket, useMarket } from "../state/market";
import { editSource } from "../state/actions";
import { useAppState } from "../state/store";
import type { Currency, Holding, Source, ValueBy } from "../types";
import { IconMinus, IconPlus } from "./Icons";
import { AmountInput, Field, Seg, Sheet, Switch, closeSheet } from "./ui";
import { parseAmount } from "../lib/money";

type Way = ValueBy | "none";
/** `cost`: an older copy's cost in all, kept until an average price is typed */
interface Row { symbol: string; qty: string; avg: number; cost?: number; coin?: string }

/** Funds a pension or keren hishtalmut track often follows. */
const FUNDS = [
  { symbol: "SPY", label: "S&P 500" },
  { symbol: "QQQ", label: "Nasdaq 100" },
  { symbol: "ACWI", label: "World" },
  { symbol: "VTI", label: "US total" },
];

/** The currency a holding is priced in: its last quote's, else dollars (US tickers and coins). */
function priceCurrency(m: Market, h: Pick<Holding, "symbol" | "coin">): Currency {
  return m.quotes[quoteKey(h)]?.currency.toUpperCase() === "ILS" ? "ILS" : "USD";
}

/** An older holding's cost in all becomes its average price when it's in the currency the holding is priced in. */
function toRow(h: Holding, C: Currency, m: Market): Row {
  if (h.avg) return { symbol: h.symbol, qty: String(h.qty), avg: h.avg, coin: h.coin };
  if (h.cost && h.qty > 0 && priceCurrency(m, h) === C) return { symbol: h.symbol, qty: String(h.qty), avg: h.cost / h.qty, coin: h.coin };
  return { symbol: h.symbol, qty: String(h.qty), avg: NaN, cost: h.cost, coin: h.coin };
}
const blankRow = (): Row => ({ symbol: "", qty: "", avg: NaN });

export function MarketSheet({ source, onClose }: { source: Source; onClose: () => void }) {
  const s = useAppState();
  const { market } = useMarket();
  const crypto = source.kind === "crypto";
  const [way, setWay] = useState<Way>(source.valueBy ?? (["pension", "hishtalmut", "gemel"].includes(source.kind) ? "track" : "holdings"));
  const [rows, setRows] = useState<Row[]>(() => (source.holdings?.length ? source.holdings.map((h) => toRow(h, source.currency, market)) : [blankRow()]));
  const [cash, setCash] = useState<number>(source.cash ?? NaN);
  const [fund, setFund] = useState(source.track?.symbol ?? "");
  const [hedged, setHedged] = useState(!!source.track?.hedged);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const C = source.currency;
  const hasKey = !!s.settings.quotesKey;
  const needsKey = way === "track" || (way === "holdings" && !crypto);

  const setRow = (i: number, p: Partial<Row>) => setRows((xs) => xs.map((r, j) => (j === i ? { ...r, ...p } : r)));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr("");
    if (way === "none") {
      editSource(source.id, (x) => { delete x.valueBy; });
      closeSheet(form.current);
      return;
    }
    if (way === "track") {
      const sym = cleanSymbol(fund);
      if (!/^[A-Z0-9.\-/]{1,12}$/.test(sym)) { setErr("Type the fund's ticker, e.g. SPY."); return; }
      editSource(source.id, (x) => { x.valueBy = "track"; x.track = { symbol: sym, ...(hedged && C === "ILS" ? { hedged: true } : {}) }; });
      void refreshMarket();
      closeSheet(form.current);
      return;
    }
    // holdings: drop empty rows, check the rest, find each coin's id
    const used = rows.filter((r) => r.symbol.trim() || r.qty.trim());
    const holdings: Holding[] = [];
    setBusy(true);
    try {
      for (const r of used) {
        const sym = cleanSymbol(r.symbol);
        const qty = parseAmount(r.qty);
        if (!sym) { setErr("A holding needs its ticker."); return; }
        if (!(qty > 0)) { setErr(`How many ${sym}? Type the quantity as a number.`); return; }
        const h: Holding = { symbol: sym, qty, ...(r.avg > 0 ? { avg: r.avg } : r.cost ? { cost: r.cost } : {}) };
        if (crypto) {
          let id = r.coin; // kept until the symbol is changed
          if (!id) {
            const c = await findCoin(sym).catch(() => null);
            if (!c) { setErr(`CoinGecko doesn't know ${sym}. Try its full name or CoinGecko id (e.g. bitcoin).`); return; }
            id = c.id;
          }
          h.coin = id;
        }
        holdings.push(h);
      }
      const c = cash > 0 ? cash : 0;
      if (!holdings.length && !c) { setErr("Add at least one holding, or the cash in the account."); return; }
      editSource(source.id, (x) => {
        x.valueBy = "holdings";
        x.holdings = holdings;
        if (c) x.cash = c; else delete x.cash;
      });
      void refreshMarket();
      closeSheet(form.current);
    } finally { setBusy(false); }
  }

  return (
    <Sheet title={`Value of ${source.name}`} onClose={onClose}>
      <form ref={form} className="form-grid" data-unsaved="save" onSubmit={submit} noValidate>
        <div className="field">
          <span className="field-label">Today's value from</span>
          <Seg<Way> className="full" label="Today's value from" value={way} onChange={(v) => { setWay(v); setErr(""); }}
            options={[{ id: "holdings", label: "Holdings" }, { id: "track", label: "A fund it follows" }, { id: "none", label: "Balances only" }]} />
        </div>

        {way === "holdings" && (
          <>
            <p className="muted small">
              {crypto ? "Each coin by its symbol (BTC, ETH) and how many you hold. Prices from CoinGecko." : "Each stock or fund by its US ticker (VOO, AAPL) and how many units. Prices from Twelve Data."}
              {" "}The value is quantity × price{C === "ILS" ? ", in shekels at the dollar rate" : ""}, plus the cash.
            </p>
            <ul className="hold-edit">
              <li className="hold-head muted small" aria-hidden="true"><span>Ticker</span><span>Quantity</span><span>Average price</span><span /></li>
              {rows.map((r, i) => (
                <li key={i}>
                  <input className="text-input hold-sym" aria-label="Ticker" placeholder={crypto ? "BTC" : "VOO"} autoCapitalize="characters" autoComplete="off" spellCheck={false}
                    value={r.symbol} data-autofocus={i === 0 && !r.symbol ? true : undefined} onChange={(e) => setRow(i, { symbol: e.target.value.toUpperCase(), coin: undefined })} />
                  <input className="text-input hold-qty" aria-label="Quantity" placeholder="Quantity" inputMode="decimal" autoComplete="off"
                    value={r.qty} onChange={(e) => setRow(i, { qty: e.target.value })} />
                  <div className="hold-cost"><AmountInput currency={priceCurrency(market, { symbol: cleanSymbol(r.symbol), coin: r.coin })} value={r.avg} placeholder="Avg price" onChange={(v) => setRow(i, { avg: v, cost: undefined })} /></div>
                  <button type="button" className="icon-btn" aria-label={`Remove ${r.symbol || "this holding"}`} onClick={() => setRows((xs) => (xs.length > 1 ? xs.filter((_, j) => j !== i) : [blankRow()]))}><IconMinus /></button>
                </li>
              ))}
            </ul>
            <button type="button" className="btn ghost sm" onClick={() => setRows((xs) => [...xs, blankRow()])}><IconPlus /> Add a holding</button>
            <span className="muted small">Average price is optional: what you paid for one on average, in the currency it trades in{C === "ILS" ? " (dollars for a US ticker)" : ""}, to see the gain and its percent. Change the quantities here when you buy or sell.</span>
            <Field label="Cash in the account" id="mk-cash" hint="Optional.">
              <AmountInput id="mk-cash" currency={C} value={cash} onChange={setCash} />
            </Field>
          </>
        )}

        {way === "track" && (
          <>
            <p className="muted small">
              For a pension, keren hishtalmut or gemel track you can't price directly: the latest balance moves as the fund moves
              after its date{C === "ILS" ? " (and with the dollar, unless the track is hedged)" : ""}. It's an estimate, marked as one, until the next statement.
            </p>
            <Field label="Fund it follows" id="mk-fund" hint="A US-listed fund's ticker.">
              <input id="mk-fund" className="text-input" placeholder="SPY" autoCapitalize="characters" autoComplete="off" spellCheck={false}
                value={fund} onChange={(e) => setFund(e.target.value.toUpperCase())} />
            </Field>
            <div className="chips">
              {FUNDS.map((f) => (
                <button key={f.symbol} type="button" className="chip" aria-pressed={cleanSymbol(fund) === f.symbol} onClick={() => setFund(f.symbol)}>{f.label} · {f.symbol}</button>
              ))}
            </div>
            {C === "ILS" && (
              <label className="switch-row">
                <Switch on={hedged} onChange={setHedged} label="Currency-hedged track" />
                <span>Currency-hedged <span className="muted small">(מנוטרל מטבע): the dollar's move doesn't count</span></span>
              </label>
            )}
          </>
        )}

        {way === "none" && <p className="muted small">The value is the latest balance you added, as before.</p>}

        {needsKey && !hasKey && (
          <p className="small note">Stock and fund prices need a free Twelve Data key: add it in <a href="#finance/settings" onClick={() => closeSheet(form.current)}>Finance settings</a> → Market prices.</p>
        )}
        {err && <p className="form-error" role="alert">{err}</p>}
        <button type="submit" className="btn primary" disabled={busy}>{busy ? "Checking…" : "Save"}</button>
      </form>
    </Sheet>
  );
}
