// Finance's market values (src/finance/lib/market.ts): holdings at their prices, a "track" source moved with its
// fund and the dollar, reading Twelve Data's and CoinGecko's answers, net worth with today's values, and the
// settings merge keeping the Twelve Data key.
import { describe, expect, it } from "vitest";
import { netWorth, netWorthSeries, snapshotsOf } from "../src/finance/lib/finance";
import {
  QuoteError, emptyMarket, liveValue, liveValues, pickCoin, readCoinPrices, readTwelveClose, readTwelveQuotes, wants, type Market,
} from "../src/finance/lib/market";
import { merge } from "../src/finance/lib/merge";
import { runAll } from "../src/finance/lib/projection";
import { seedState } from "../src/finance/seed";
import type { AppState, Snapshot, Source } from "../src/finance/types";

const src = (p: Partial<Source>): Source => ({
  id: "s1", name: "Brokerage", kind: "brokerage", currency: "USD", returnPct: 7, feeBalancePct: 0, feeDepositPct: 0,
  monthly: 0, raisePct: 0, color: 0, updatedAt: 1, ...p,
});
const snap = (sourceId: string, date: string, balance: number): Snapshot => ({ id: `${sourceId}-${date}`, sourceId, date, balance, updatedAt: 1 });
const q = (price: number, prev?: number, currency = "USD") => ({ price, prev, currency, time: 1000, at: 1000 });

function market(p: Partial<Market>): Market { return { ...emptyMarket(), ...p }; }

describe("holdings", () => {
  const s = src({ valueBy: "holdings", holdings: [{ symbol: "VOO", qty: 10, cost: 4000 }, { symbol: "BTC", coin: "bitcoin", qty: 0.5 }], cash: 250 });

  it("adds quantity × price and the cash, in the source's currency", () => {
    const m = market({ quotes: { VOO: q(500, 490), "coin:bitcoin": q(40_000, 41_000) } });
    const v = liveValue(s, [], m, 3.7)!;
    expect(v.how).toBe("holdings");
    expect(v.value).toBe(10 * 500 + 0.5 * 40_000 + 250);
    expect(v.day).toBe(10 * 10 + 0.5 * -1000);
    expect(v.cost).toEqual({ cost: 4000, value: 5000 });
    expect(v.missing).toEqual([]);
  });

  it("gives each holding's gain from its average price, the percent without the dollar's move", () => {
    const h = src({ currency: "ILS", valueBy: "holdings", holdings: [{ symbol: "VOO", qty: 10, avg: 400 }, { symbol: "AAPL", qty: 2, cost: 1000 }, { symbol: "QQQ", qty: 1 }] });
    const m = market({ quotes: { VOO: q(500), AAPL: q(200), QQQ: q(450) } });
    const v = liveValue(h, [], m, 3.5)!;
    const [voo, aapl, qqq] = v.rows!;
    expect(voo.basis).toBeCloseTo(4000 * 3.5);
    expect(voo.gain).toBeCloseTo(1000 * 3.5);
    expect(voo.gainPct).toBeCloseTo(0.25);
    // an older copy's cost in all, in the account's currency
    expect(aapl.basis).toBe(1000);
    expect(aapl.gain).toBeCloseTo(400 * 3.5 - 1000);
    expect(aapl.gainPct).toBeCloseTo((1400 - 1000) / 1000);
    expect(qqq.gain).toBeNull();
    expect(v.cost!.cost).toBeCloseTo(4000 * 3.5 + 1000);
    expect(v.cost!.value).toBeCloseTo(5000 * 3.5 + 400 * 3.5);
  });

  it("converts dollar prices for a shekel account", () => {
    const m = market({ quotes: { VOO: q(500), "coin:bitcoin": q(40_000) } });
    const v = liveValue({ ...s, currency: "ILS", cash: 0 }, [], m, 3.5)!;
    expect(v.value).toBeCloseTo((5000 + 20_000) * 3.5);
  });

  it("leaves out a holding without a price and says so; none priced is no value", () => {
    const m = market({ quotes: { VOO: q(500) } });
    const v = liveValue(s, [], m, 3.7)!;
    expect(v.value).toBe(5000 + 250);
    expect(v.missing).toEqual(["BTC"]);
    expect(liveValue(s, [], emptyMarket(), 3.7)).toBeNull();
  });

  it("only counts when set up for holdings", () => {
    const m = market({ quotes: { VOO: q(500) } });
    expect(liveValue({ ...s, valueBy: undefined }, [], m, 3.7)).toBeNull();
    expect(liveValue({ ...s, holdings: [], cash: 0 }, [], m, 3.7)).toBeNull();
  });
});

describe("track", () => {
  const pension = src({ id: "p", kind: "pension", currency: "ILS", valueBy: "track", track: { symbol: "spy" } });
  const snaps = [snap("p", "2026-09-30", 90_000), snap("p", "2026-10-02", 100_000)];

  it("moves the latest balance with the fund and the dollar", () => {
    const m = market({ quotes: { SPY: q(660, 650) }, closes: { "SPY@2026-10-02": 600 }, rates: { "2026-10-02": 3.0 } });
    const v = liveValue(pension, snaps, m, 3.3)!;
    expect(v.base?.date).toBe("2026-10-02");
    expect(v.fund).toBeCloseTo(1.1);
    expect(v.fx).toBeCloseTo(1.1);
    expect(v.value).toBeCloseTo(100_000 * 1.1 * 1.1);
  });

  it("ignores the dollar for a hedged track or a dollar source", () => {
    const m = market({ quotes: { SPY: q(660) }, closes: { "SPY@2026-10-02": 600 } });
    expect(liveValue({ ...pension, track: { symbol: "SPY", hedged: true } }, snaps, m, 3.3)!.value).toBeCloseTo(110_000);
    expect(liveValue({ ...pension, currency: "USD" }, snaps, m, 3.3)!.value).toBeCloseTo(110_000);
  });

  it("waits for the close, the rate and a balance", () => {
    const m = market({ quotes: { SPY: q(660) }, closes: { "SPY@2026-10-02": 600 } });
    expect(liveValue(pension, snaps, m, 3.3)).toBeNull(); // no rate on that date yet
    expect(liveValue(pension, snaps, market({ quotes: { SPY: q(660) } }), 3.3)).toBeNull();
    expect(liveValue(pension, [], m, 3.3)).toBeNull();
  });

  it("asks for what it needs", () => {
    const s: AppState = { ...seedState(), sources: [pension, src({ valueBy: "holdings", holdings: [{ symbol: "vti", qty: 1 }, { symbol: "ETH", coin: "ethereum", qty: 1 }] })], snapshots: snaps };
    const w = wants(s, (id) => snapshotsOf(s, id));
    expect(w.stocks.sort()).toEqual(["SPY", "VTI"]);
    expect(w.coins).toEqual(["ethereum"]);
    expect(w.closes).toEqual([{ symbol: "SPY", date: "2026-10-02" }]);
    expect(w.rates).toEqual(["2026-10-02"]);
  });
});

describe("net worth with today's values", () => {
  const a = src({ id: "a", valueBy: "holdings", holdings: [{ symbol: "VOO", qty: 10 }] });
  const b = src({ id: "b", name: "Savings" });
  const s: AppState = {
    ...seedState(), sources: [a, b], snapshots: [snap("a", "2026-01-15", 4000), snap("b", "2026-01-15", 1000)],
    settings: { ...seedState().settings, display: "USD" },
  };
  const live = liveValues(s, market({ quotes: { VOO: q(500) } }), (id) => snapshotsOf(s, id));

  it("uses the market value now, balances for the rest and for past dates", () => {
    const nw = netWorth(s, undefined, live);
    expect(nw.assets).toBe(5000 + 1000);
    expect(nw.market).toBe(1);
    expect(nw.asOf).toBe("2026-01-15");
    expect(netWorth(s, "2026-02-01", live).assets).toBe(5000);
  });

  it("ends the chart at today's value and starts projections there", () => {
    const series = netWorthSeries(s, 120, live);
    const va = series.bySource.find((x) => x.source.id === "a")!.values;
    expect(va[va.length - 1]).toBe(5000);
    expect(va[0]).toBe(4000);
    const run = runAll(s, ["a"], 12, { real: false, range: false, rangeWith: true }, live)[0];
    expect(run.now).toBe(5000);
  });

  it("leaves a source out of the totals when it's excluded, but projects it when picked", () => {
    const x: AppState = { ...s, sources: [a, { ...b, excluded: true }] };
    expect(netWorth(x, undefined, live).assets).toBe(5000);
    expect(netWorth(x, "2026-02-01").assets).toBe(4000);
    expect(netWorthSeries(x, 120, live).bySource.map((r) => r.source.id)).toEqual(["a"]);
    expect(runAll(x, null, 12, { real: false, range: false, rangeWith: true }, live).map((r) => r.source.id)).toEqual(["a"]);
    expect(runAll(x, ["b"], 12, { real: false, range: false, rangeWith: true }, live).map((r) => r.source.id)).toEqual(["b"]);
  });
});

describe("reading the answers", () => {
  it("reads Twelve Data quotes, one or several, with per-symbol errors", () => {
    const one = readTwelveQuotes(["SPY"], { symbol: "SPY", close: "600.5", previous_close: "598", currency: "USD", last_quote_at: 1796417940, is_market_open: false }, 5);
    expect(one.quotes.SPY).toEqual({ price: 600.5, prev: 598, currency: "USD", time: 1796417940_000, at: 5, open: false });
    const many = readTwelveQuotes(["SPY", "NOPE"], { SPY: { close: "1", currency: "USD" }, NOPE: { code: 404, message: "symbol not found", status: "error" } });
    expect(many.quotes.SPY.price).toBe(1);
    expect(many.errors.NOPE).toBe("symbol not found");
  });

  it("throws on a whole-request error", () => {
    expect(() => readTwelveQuotes(["SPY"], { code: 401, message: "bad key", status: "error" })).toThrow(QuoteError);
    expect(() => readTwelveQuotes(["SPY", "VOO"], { code: 429, message: "credits", status: "error" })).toThrow(QuoteError);
  });

  it("reads a close, CoinGecko's prices and its search", () => {
    expect(readTwelveClose({ values: [{ close: "333.69" }], status: "ok" })).toBe(333.69);
    expect(readTwelveClose({ status: "error", code: 400, message: "no data" })).toBeNull();
    expect(() => readTwelveClose({ status: "error", code: 429, message: "x" })).toThrow(QuoteError);
    const c = readCoinPrices(["bitcoin", "gone"], { bitcoin: { usd: 45_000, usd_24h_change: -10, last_updated_at: 2 } }, 9);
    expect(c["coin:bitcoin"].price).toBe(45_000);
    expect(c["coin:bitcoin"].prev).toBeCloseTo(50_000);
    expect(c["coin:gone"]).toBeUndefined();
    const search = { coins: [{ id: "tether", symbol: "USDT", name: "Tether" }, { id: "ethereum", symbol: "ETH", name: "Ethereum" }] };
    expect(pickCoin("eth", search)?.id).toBe("ethereum");
    expect(pickCoin("tether", search)?.id).toBe("tether");
    expect(pickCoin("xyz", search)).toBeNull();
  });
});

describe("the Twelve Data key in the sync", () => {
  it("survives a newer settings change from a device that hadn't seen it", () => {
    const base = seedState();
    const withKey: AppState = { ...base, settings: { ...base.settings, quotesKey: "k1", quotesKeyAt: 100, updatedAt: 100 } };
    const newerRate: AppState = { ...base, settings: { ...base.settings, usdIls: 3.3, updatedAt: 200 } };
    const m = merge(newerRate, withKey);
    expect(m.settings.usdIls).toBe(3.3);
    expect(m.settings.quotesKey).toBe("k1");
    // and a removal later wins
    const removed: AppState = { ...base, settings: { ...base.settings, quotesKeyAt: 300, updatedAt: 300 } };
    expect(merge(withKey, removed).settings.quotesKey).toBeUndefined();
  });
});
