/* Market prices on this device: fetched from Twelve Data (stocks and funds, with the key in Finance's settings),
   CoinGecko (coins, no key) and frankfurter.dev (the dollar on a past date, for a "track" source), kept in memory
   while Finance is open and sealed in localStorage MARKET with the device key, like the state. Nothing but ticker
   symbols, coin ids and dates leaves the device; never a quantity or an amount. The valuation is lib/market.ts.
   Twelve Data's free plan allows 8 requests a minute and 800 a day: quotes are batched (one credit per symbol),
   kept 15 minutes while the market is open and an hour while it's closed, and a fund's close on a date is kept for
   good. */
import { useMemo, useSyncExternalStore } from "react";
import { b64, unb64 } from "../lib/crypto";
import { snapshotsOf } from "../lib/finance";
import {
  QuoteError, closeKey, emptyMarket, liveValues, pickCoin, readCoinPrices, readTwelveClose, readTwelveQuotes, wants,
  type LiveMap, type Market, type Quote,
} from "../lib/market";
import type { AppState } from "../types";
import { MARKET, deviceDataKey } from "./lock";
import { getState } from "./store";

const TWELVE = "https://api.twelvedata.com";
const GECKO = "https://api.coingecko.com/api/v3";
const FX = "https://api.frankfurter.dev/v1";
const FRESH_OPEN = 15 * 60_000;
const FRESH_CLOSED = 60 * 60_000;
/** Twelve Data's free plan: credits a minute */
const PER_MINUTE = 8;
const AAD = new TextEncoder().encode("knowledge-path:finance-market:v1");

export interface MarketStatus {
  busy: boolean;
  /** the last refresh's failure, for the whole request (bad key, out of credits, offline) */
  error?: string;
  /** stocks or funds to price but no Twelve Data key on file */
  needKey?: boolean;
  /** symbols (or "SYMBOL@date" closes) Twelve Data had no price for, this session, with its message */
  bad: Record<string, string>;
  /** when prices last came in (ms) */
  at?: number;
}

interface Snap { market: Market; status: MarketStatus }
let snap: Snap = { market: emptyMarket(), status: { busy: false, bad: {} } };
let isOpen = false;
let gen = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const setStatus = (p: Partial<MarketStatus>) => { snap = { ...snap, status: { ...snap.status, ...p } }; emit(); };
const setMarket = (fn: (m: Market) => Market) => { snap = { ...snap, market: fn(snap.market) }; emit(); };

export function useMarket(): Snap {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => snap);
}

/** Each source's value today from the market (only those set up for it and priced). */
export function useLive(s: AppState): LiveMap {
  const { market } = useMarket();
  return useMemo(() => liveValues(s, market, (id) => snapshotsOf(s, id)), [s, market]);
}

// ── sealed on the device ──────────────────────────────────────

interface Sealed { v: 1; iv: string; data: string }

/** Finance opened: read the prices kept here. */
export async function openMarket() {
  gen++;
  isOpen = true;
  const key = deviceDataKey();
  const raw = localStorage.getItem(MARKET);
  let market = emptyMarket();
  if (key && raw) {
    try {
      const x = JSON.parse(raw) as Sealed;
      const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(x.iv), additionalData: AAD }, key, unb64(x.data));
      market = { ...emptyMarket(), ...(JSON.parse(new TextDecoder().decode(plain)) as Partial<Market>) };
    } catch { /* unreadable: start empty */ }
  }
  snap = { market, status: { busy: false, bad: {} } };
  emit();
}

/** Finance locked: the prices leave memory. */
export function closeMarket() {
  gen++;
  isOpen = false;
  snap = { market: emptyMarket(), status: { busy: false, bad: {} } };
  emit();
}

let writing: Promise<void> = Promise.resolve();
function save() {
  const key = deviceDataKey();
  if (!isOpen || !key) return;
  const text = JSON.stringify(snap.market);
  const run = async () => {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: AAD }, key, new TextEncoder().encode(text));
    try { localStorage.setItem(MARKET, JSON.stringify({ v: 1, iv: b64(iv), data: b64(data) } satisfies Sealed)); } catch { /* storage full */ }
  };
  writing = writing.then(run, run);
}

// ── fetching ──────────────────────────────────────────────────

/** Credits spent in the last minute (times), to stay within Twelve Data's free plan. */
const spent: number[] = [];
let pausedUntil = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function spend(n: number, g: number) {
  for (;;) {
    const now = Date.now();
    while (spent.length && now - spent[0] > 61_000) spent.shift();
    if (spent.length + n <= PER_MINUTE) break;
    await sleep(Math.max(500, spent[0] + 61_500 - now));
    if (g !== gen) throw new Error("closed");
  }
  for (let i = 0; i < n; i++) spent.push(Date.now());
}

async function getJson(url: string): Promise<unknown> {
  let res: Response;
  try { res = await fetch(url, { cache: "no-store" }); }
  catch { throw new QuoteError(navigator.onLine ? "Couldn't reach the price service." : "Offline.", 0); }
  if (res.status === 429) throw new QuoteError("The price service says to slow down; trying again in a minute.", 429);
  return res.json();
}

function friendly(e: unknown): string {
  if (e instanceof QuoteError) {
    if (e.code === 401 || e.code === 403) return "Twelve Data didn't accept the key. Check it in Finance settings.";
    if (e.code === 429) return "Twelve Data's free limit is used up for now (8 a minute, 800 a day). Prices stay as they were.";
    return e.message;
  }
  return (e as Error).message || "Prices didn't update.";
}

const fresh = (q: Quote | undefined, now: number) => !!q && now - q.at < (q.open === false ? FRESH_CLOSED : FRESH_OPEN);
const nextDay = (date: string) => { const [y, m, d] = date.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10); };

let running: Promise<void> | null = null;

/** Fetch what's missing or stale (everything with `force`). One run at a time; quiet when nothing's needed. */
export function refreshMarket(force = false): Promise<void> {
  if (running) return running;
  running = run(force).finally(() => { running = null; });
  return running;
}

async function run(force: boolean) {
  if (!isOpen || (typeof navigator !== "undefined" && !navigator.onLine)) return;
  const g = gen;
  const s = getState();
  const w = wants(s, (id) => snapshotsOf(s, id));
  const now = Date.now();
  const { market, status } = snap;
  const stocks = w.stocks.filter((x) => (force || !status.bad[x]) && (force || !fresh(market.quotes[x], now)));
  const coins = w.coins.filter((x) => force || !fresh(market.quotes[`coin:${x}`], now));
  const closes = w.closes.filter((c) => !(closeKey(c.symbol, c.date) in market.closes) && (force || !status.bad[closeKey(c.symbol, c.date)]));
  const rates = w.rates.filter((d) => !(d in market.rates));
  const key = s.settings.quotesKey?.trim();
  const twelve = stocks.length + closes.length > 0;
  setStatus({ needKey: twelve && !key });
  if (!coins.length && !rates.length && (!twelve || !key)) return;
  if (!force && now < pausedUntil) return;

  setStatus({ busy: true });
  const bad: Record<string, string> = { ...snap.status.bad };
  let error: string | undefined;
  const keep = (fn: (m: Market) => Market) => { if (g === gen) setMarket(fn); };
  try {
    if (coins.length) {
      const body = await getJson(`${GECKO}/simple/price?ids=${coins.map(encodeURIComponent).join(",")}&vs_currencies=usd&include_24hr_change=true&include_last_updated_at=true`);
      const got = readCoinPrices(coins, body);
      keep((m) => ({ ...m, quotes: { ...m.quotes, ...got } }));
    }
    if (twelve && key) {
      for (let i = 0; i < stocks.length; i += PER_MINUTE) {
        const part = stocks.slice(i, i + PER_MINUTE);
        await spend(part.length, g);
        const { quotes, errors } = readTwelveQuotes(part, await getJson(`${TWELVE}/quote?symbol=${part.map(encodeURIComponent).join(",")}&apikey=${encodeURIComponent(key)}`));
        for (const k of part) delete bad[k];
        Object.assign(bad, errors);
        keep((m) => ({ ...m, quotes: { ...m.quotes, ...quotes } }));
      }
      for (const c of closes) {
        await spend(1, g);
        const k = closeKey(c.symbol, c.date);
        const close = readTwelveClose(await getJson(`${TWELVE}/time_series?symbol=${encodeURIComponent(c.symbol)}&interval=1day&end_date=${nextDay(c.date)}&outputsize=1&apikey=${encodeURIComponent(key)}`));
        if (close) { delete bad[k]; keep((m) => ({ ...m, closes: { ...m.closes, [k]: close } })); }
        else bad[k] = `No close for ${c.symbol} on or before ${c.date}`;
      }
    }
    for (const d of rates) {
      const body = (await getJson(`${FX}/${d}?base=USD&symbols=ILS`)) as { rates?: { ILS?: number } };
      const r = body.rates?.ILS;
      if (r && r > 0) keep((m) => ({ ...m, rates: { ...m.rates, [d]: r } }));
    }
  } catch (e) {
    if ((e as Error).message === "closed") return;
    error = friendly(e);
    if (e instanceof QuoteError && (e.code === 429 || e.code === 401)) pausedUntil = Date.now() + (e.code === 429 ? 61_000 : 10 * 60_000);
  } finally {
    if (g === gen) {
      setStatus({ busy: false, bad, error, ...(error ? {} : { at: Date.now() }) });
      save();
    }
  }
}

/** Check a Twelve Data key with one quote (SPY). Throws with a message the settings can show. */
export async function testQuotesKey(key: string): Promise<void> {
  try {
    const { quotes } = readTwelveQuotes(["SPY"], await getJson(`${TWELVE}/quote?symbol=SPY&apikey=${encodeURIComponent(key.trim())}`));
    if (!quotes.SPY) throw new Error("Twelve Data answered without a price.");
    pausedUntil = 0;
  } catch (e) { throw new Error(friendly(e)); }
}

/** A coin by its symbol (BTC) or CoinGecko id, for a crypto holding. */
export async function findCoin(query: string): Promise<{ id: string; name: string; symbol: string } | null> {
  return pickCoin(query, await getJson(`${GECKO}/search?query=${encodeURIComponent(query.trim())}`));
}

/** Put prices in by hand (the UI audit's made-up market). */
export function putMarket(m: Partial<Market>) {
  if (!isOpen) return;
  setMarket((x) => ({ quotes: { ...x.quotes, ...m.quotes }, closes: { ...x.closes, ...m.closes }, rates: { ...x.rates, ...m.rates } }));
  setStatus({ at: Date.now() });
}

/** For tests. */
export const marketSaved = () => writing;
