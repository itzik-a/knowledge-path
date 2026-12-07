/* Today's value of a source from the market (pure: no fetching here; src/finance/state/market.ts fetches and keeps
   the prices). Two ways, per source (`Source.valueBy`):
   - "holdings": Σ quantity × price, each price converted to the source's currency, plus the account's cash.
     Stocks and funds are priced by Twelve Data, coins by CoinGecko.
   - "track": the latest balance, moved by how a fund it follows (SPY for an S&P 500 track) moved since that
     balance's date: × price now / close on that date, and for an unhedged track in ₪ also × the dollar's move.
     An estimate: the track isn't exactly the fund, and fees aren't taken.
   Prices are only ever in memory or sealed on the device; only ticker symbols leave it. */
import type { AppState, Currency, Grant, Holding, Snapshot, Source } from "../types";
import { todayStr } from "./dates";
import { grantStatus, taxPerShare } from "./rsu";

/** A price, as last fetched. */
export interface Quote {
  price: number;
  /** the previous session's close (for today's change) */
  prev?: number;
  /** the currency it's priced in, as the service names it */
  currency: string;
  /** when the price is from (ms) */
  time: number;
  /** when it was fetched (ms) */
  at: number;
  /** whether its market was open then (Twelve Data; a closed market's price is kept longer) */
  open?: boolean;
}

/** What's known of the market on this device. */
export interface Market {
  /** by quote key (`quoteKey`): "VOO", "coin:bitcoin" */
  quotes: Record<string, Quote>;
  /** a fund's close on or before a date, by `closeKey`: "SPY@2026-10-01" */
  closes: Record<string, number>;
  /** ₪ per $1 on or before a date (ECB), by date */
  rates: Record<string, number>;
}

export const emptyMarket = (): Market => ({ quotes: {}, closes: {}, rates: {} });

/** Symbols are kept upper case, without spaces. */
export const cleanSymbol = (s: string) => s.trim().toUpperCase().replace(/\s+/g, "");
export const quoteKey = (h: Pick<Holding, "symbol" | "coin">) => (h.coin ? `coin:${h.coin}` : cleanSymbol(h.symbol));
export const closeKey = (symbol: string, date: string) => `${cleanSymbol(symbol)}@${date}`;

/** The source's balance the "track" way moves from: its latest one. */
export const trackBase = (snaps: Snapshot[]): Snapshot | undefined => snaps[snaps.length - 1];

/** How the source gets today's value, if it's set up for one. */
export function valueWay(src: Source): "holdings" | "track" | "rsu" | null {
  if (src.kind === "rsu") return src.grants?.some((g) => g.vests.length) ? "rsu" : null;
  if (src.valueBy === "holdings" && ((src.holdings?.length ?? 0) > 0 || (src.cash ?? 0) > 0)) return "holdings";
  if (src.valueBy === "track" && src.track?.symbol) return "track";
  return null;
}

/** An amount in a quote's currency, in the source's currency at `usdIls` (null: a currency the app doesn't know). */
function toCurrency(amount: number, from: string, to: Currency, usdIls: number): number | null {
  const f = from.toUpperCase();
  if (f === to) return amount;
  if (f === "USD" && to === "ILS") return amount * usdIls;
  if (f === "ILS" && to === "USD") return amount / usdIls;
  return null;
}

export interface HoldingValue {
  holding: Holding;
  quote?: Quote;
  /** in the source's currency; null when there's no price (or one in a currency the app can't convert) */
  value: number | null;
  /** today's change, in the source's currency */
  day: number | null;
  /** what it cost, in the source's currency (the average price × quantity at today's rate, else the cost in all);
      null without either or without a price */
  basis?: number | null;
  /** value − basis, and the percent: today's price against the average price (so the dollar's move isn't in it) */
  gain?: number | null;
  gainPct?: number | null;
}

export interface GrantValue {
  grant: Grant;
  quote?: Quote;
  /** shares vested and held, and still to vest */
  vested: number;
  unvested: number;
  /** in the source's currency; null without a price */
  value: number | null;
  unvestedValue: number | null;
  /** estimated tax on the vested shares if sold (from the 102 date) at today's price; null without the grant price */
  tax: number | null;
}

export interface LiveValue {
  how: "holdings" | "track" | "rsu";
  /** in the source's currency */
  value: number;
  /** today's change in the source's currency (for "track", the fund's move today only) */
  day: number | null;
  /** when the oldest price used is from (ms) */
  time: number;
  /** holdings without a price (their value isn't in `value`) */
  missing: string[];
  /** "holdings": each holding */
  rows?: HoldingValue[];
  /** "holdings": what the holdings with an average price (or a cost) cost, and what they're worth now */
  cost?: { cost: number; value: number };
  /** "track": the balance it moved from, and by how much (× fund, × dollar; dollar is 1 when hedged or same currency) */
  base?: Snapshot;
  fund?: number;
  fx?: number;
  /** "rsu": each grant, and the totals (tax: the vested shares' estimated tax, null when a grant lacks its price
      at grant; unvested: the shares still to vest at today's price) */
  rsu?: { grants: GrantValue[]; unvested: number; tax: number | null };
}

/** Each holding at its price, in the source's currency. */
export function holdingValues(src: Source, m: Market, usdIls: number): HoldingValue[] {
  return (src.holdings ?? []).map((holding) => {
    const quote = m.quotes[quoteKey(holding)];
    if (!quote) return { holding, value: null, day: null };
    const value = toCurrency(holding.qty * quote.price, quote.currency, src.currency, usdIls);
    const day = value != null && quote.prev ? toCurrency(holding.qty * (quote.price - quote.prev), quote.currency, src.currency, usdIls) : null;
    const avg = holding.avg != null && holding.avg > 0 ? holding.avg : null;
    const basis = value == null ? null
      : avg != null ? toCurrency(holding.qty * avg, quote.currency, src.currency, usdIls)
      : holding.cost != null && holding.cost > 0 ? holding.cost : null;
    const gain = value != null && basis != null ? value - basis : null;
    const gainPct = avg != null ? quote.price / avg - 1 : gain != null && basis ? gain / basis : null;
    return { holding, quote, value, day, basis, gain, gainPct };
  });
}

/** Each grant's vested and unvested shares at today's price, in the source's currency. */
export function grantValues(src: Source, m: Market, usdIls: number, today = todayStr()): GrantValue[] {
  return (src.grants ?? []).map((grant) => {
    const st = grantStatus(grant, today);
    const quote = m.quotes[cleanSymbol(grant.symbol)];
    const conv = (n: number) => (quote ? toCurrency(n * quote.price, quote.currency, src.currency, usdIls) : null);
    const t = quote ? taxPerShare(grant, quote.price) : null;
    return {
      grant, quote, vested: st.vested, unvested: st.unvested,
      value: conv(st.vested), unvestedValue: conv(st.unvested),
      tax: t != null && quote ? toCurrency(st.vested * t, quote.currency, src.currency, usdIls) : null,
    };
  });
}

/** A source's value today from the market, or null when it has no way set up or the prices aren't in yet. */
export function liveValue(src: Source, snaps: Snapshot[], m: Market, usdIls: number, today = todayStr()): LiveValue | null {
  const way = valueWay(src);
  if (way === "rsu") {
    const grants = grantValues(src, m, usdIls, today);
    const priced = grants.filter((g) => g.value != null);
    if (!priced.length) return null;
    const days = priced.filter((g) => g.quote!.prev && g.vested);
    return {
      how: "rsu",
      value: priced.reduce((a, g) => a + g.value!, 0),
      day: days.length ? days.reduce((a, g) => a + (toCurrency(g.vested * (g.quote!.price - g.quote!.prev!), g.quote!.currency, src.currency, usdIls) ?? 0), 0) : null,
      time: Math.min(...priced.map((g) => g.quote!.time)),
      missing: grants.filter((g) => g.value == null).map((g) => cleanSymbol(g.grant.symbol)),
      rsu: {
        grants,
        unvested: priced.reduce((a, g) => a + (g.unvestedValue ?? 0), 0),
        tax: grants.every((g) => g.tax != null || !g.vested) ? grants.reduce((a, g) => a + (g.tax ?? 0), 0) : null,
      },
    };
  }
  if (way === "holdings") {
    const rows = holdingValues(src, m, usdIls);
    const priced = rows.filter((r) => r.value != null);
    const cash = src.cash ?? 0;
    if (!priced.length && rows.length) return null;
    const withCost = priced.filter((r) => r.basis != null && r.basis > 0);
    const days = priced.filter((r) => r.day != null);
    return {
      how: "holdings",
      value: priced.reduce((a, r) => a + r.value!, 0) + cash,
      day: days.length ? days.reduce((a, r) => a + r.day!, 0) : null,
      time: priced.length ? Math.min(...priced.map((r) => r.quote!.time)) : Date.now(),
      missing: rows.filter((r) => r.value == null).map((r) => r.holding.symbol),
      rows,
      cost: withCost.length ? { cost: withCost.reduce((a, r) => a + r.basis!, 0), value: withCost.reduce((a, r) => a + r.value!, 0) } : undefined,
    };
  }
  if (way === "track") {
    const base = trackBase(snaps);
    const sym = cleanSymbol(src.track!.symbol);
    const q = m.quotes[sym];
    const c0 = base ? m.closes[closeKey(sym, base.date)] : undefined;
    if (!base || !q || !c0) return null;
    const fund = q.price / c0;
    let fx = 1;
    const qc = q.currency.toUpperCase();
    if (!src.track!.hedged && qc !== src.currency) {
      const r0 = m.rates[base.date];
      if (!r0) return null;
      // the value of one unit of the fund's currency in the source's currency, now against then
      if (qc === "USD" && src.currency === "ILS") fx = usdIls / r0;
      else if (qc === "ILS" && src.currency === "USD") fx = r0 / usdIls;
      else return null;
    }
    const value = base.balance * fund * fx;
    return {
      how: "track", value, base, fund, fx, missing: [], time: q.time,
      day: q.prev ? value * (1 - q.prev / q.price) : null,
    };
  }
  return null;
}

export type LiveMap = Map<string, LiveValue>;

/** Every live source's value from the market (only those that have one). */
export function liveValues(s: AppState, m: Market, snapsOf: (id: string) => Snapshot[]): LiveMap {
  const out: LiveMap = new Map();
  for (const src of s.sources) {
    if (src.deletedAt) continue;
    const v = liveValue(src, snapsOf(src.id), m, s.settings.usdIls);
    if (v) out.set(src.id, v);
  }
  return out;
}

/** What the market part of the app needs for the state: Twelve Data symbols to quote, coins, fund closes on dates,
    and dollar rates on dates. */
export function wants(s: AppState, snapsOf: (id: string) => Snapshot[]) {
  const stocks = new Set<string>(), coins = new Set<string>(), closes = new Map<string, { symbol: string; date: string }>(), rates = new Set<string>();
  for (const src of s.sources) {
    if (src.deletedAt) continue;
    const way = valueWay(src);
    if (way === "rsu") {
      for (const g of src.grants ?? []) if (cleanSymbol(g.symbol)) stocks.add(cleanSymbol(g.symbol));
    } else if (way === "holdings") {
      for (const h of src.holdings ?? []) if (h.coin) coins.add(h.coin); else if (cleanSymbol(h.symbol)) stocks.add(cleanSymbol(h.symbol));
    } else if (way === "track") {
      const sym = cleanSymbol(src.track!.symbol);
      stocks.add(sym);
      const base = trackBase(snapsOf(src.id));
      if (base) {
        closes.set(closeKey(sym, base.date), { symbol: sym, date: base.date });
        if (!src.track!.hedged && src.currency !== "USD") rates.add(base.date);
      }
    }
  }
  return { stocks: [...stocks], coins: [...coins], closes: [...closes.values()], rates: [...rates] };
}

// ── reading the services' answers ─────────────────────────────

/** Twelve Data's /quote answer, for one symbol (a plain object) or several (keyed by symbol). Each symbol gives
    a quote or an error message. */
export function readTwelveQuotes(symbols: string[], body: unknown, at = Date.now()): { quotes: Record<string, Quote>; errors: Record<string, string> } {
  const quotes: Record<string, Quote> = {}, errors: Record<string, string> = {};
  const b = body as Record<string, unknown>;
  const one = symbols.length === 1;
  // an error for the whole request (bad key, out of credits)
  if (b && typeof b === "object" && b.status === "error" && (one || !symbols.some((x) => x in b))) {
    throw new QuoteError(String(b.message ?? "Twelve Data answered with an error"), Number(b.code) || 0);
  }
  for (const sym of symbols) {
    const x = (one && !(sym in (b ?? {})) ? b : b?.[sym]) as Record<string, unknown> | undefined;
    if (!x || typeof x !== "object") { errors[sym] = "No answer for it"; continue; }
    if (x.status === "error") { errors[sym] = String(x.message ?? "Not found"); continue; }
    const price = Number(x.close);
    if (!(price > 0)) { errors[sym] = "No price in the answer"; continue; }
    const prev = Number(x.previous_close);
    const t = Number(x.last_quote_at) || Number(x.timestamp);
    quotes[sym] = {
      price, prev: prev > 0 ? prev : undefined, currency: String(x.currency || "USD"), time: t > 0 ? t * 1000 : at, at,
      ...(typeof x.is_market_open === "boolean" ? { open: x.is_market_open } : {}),
    };
  }
  return { quotes, errors };
}

/** Twelve Data's /time_series answer: the last close in it. */
export function readTwelveClose(body: unknown): number | null {
  const b = body as { status?: string; message?: string; code?: number; values?: { close?: string }[] };
  if (b?.status === "error") {
    if (b.code === 401 || b.code === 429) throw new QuoteError(String(b.message), b.code);
    return null;
  }
  const c = Number(b?.values?.[0]?.close);
  return c > 0 ? c : null;
}

/** CoinGecko's /simple/price answer (in dollars). */
export function readCoinPrices(ids: string[], body: unknown, at = Date.now()): Record<string, Quote> {
  const out: Record<string, Quote> = {};
  const b = (body ?? {}) as Record<string, { usd?: number; usd_24h_change?: number; last_updated_at?: number }>;
  for (const id of ids) {
    const x = b[id];
    if (!x || !(Number(x.usd) > 0)) continue;
    const ch = Number(x.usd_24h_change);
    out[`coin:${id}`] = {
      price: x.usd!, currency: "USD", at,
      prev: Number.isFinite(ch) && ch > -100 ? x.usd! / (1 + ch / 100) : undefined,
      time: x.last_updated_at ? x.last_updated_at * 1000 : at,
    };
  }
  return out;
}

/** CoinGecko's /search answer: the coin with exactly this symbol (or id), the largest first. */
export function pickCoin(query: string, body: unknown): { id: string; name: string; symbol: string } | null {
  const q = query.trim();
  const coins = ((body as { coins?: { id: string; name: string; symbol: string }[] })?.coins ?? []);
  return coins.find((c) => c.symbol?.toUpperCase() === q.toUpperCase()) ?? coins.find((c) => c.id === q.toLowerCase()) ?? null;
}

/** A failure of a whole request (`code`: 401 bad key, 429 out of credits, 0 network). */
export class QuoteError extends Error {
  readonly code: number;
  constructor(message: string, code: number) { super(message); this.code = code; }
}
