// RSUs (src/finance/lib/rsu.ts and the "rsu" case of lib/market.ts): pasted vesting dates, what's vested by a
// date, Section 102's tax estimate, the value at today's price, net worth after tax, and vests in the projection.
import { describe, expect, it } from "vitest";
import { netWorth, snapshotsOf } from "../src/finance/lib/finance";
import { emptyMarket, liveValue, liveValues, wants } from "../src/finance/lib/market";
import { project } from "../src/finance/lib/compound";
import { runAll, vestLumps } from "../src/finance/lib/projection";
import { date102, grantStatus, guessOrder, parseVests, sharesByYear, taxPerShare, vestMonths } from "../src/finance/lib/rsu";
import { seedState } from "../src/finance/seed";
import type { AppState, Grant, Source } from "../src/finance/types";

const grant = (p: Partial<Grant> = {}): Grant => ({
  id: "g1", symbol: "NVDA", granted: "2025-03-15",
  vests: [{ date: "2026-03-15", shares: 100 }, { date: "2026-09-15", shares: 50, sold: 20 }, { date: "2027-03-15", shares: 100 }, { date: "2028-03-15", shares: 100 }],
  ...p,
});
const rsu = (p: Partial<Source> = {}): Source => ({
  id: "r", name: "RSUs", kind: "rsu", currency: "USD", returnPct: 7, feeBalancePct: 0, feeDepositPct: 0, monthly: 0, raisePct: 0, color: 0, updatedAt: 1,
  grants: [grant()], ...p,
});
const quote = (price: number, prev?: number) => ({ price, prev, currency: "USD", time: 1, at: 1 });
const TODAY = "2026-12-05";
/** a grant with batches around the real today (for code that reads the clock) */
const Y = new Date().getFullYear();
const live = (p: Partial<Grant> = {}) => grant({ vests: [{ date: `${Y - 1}-03-15`, shares: 100 }, { date: `${Y + 1}-03-15`, shares: 100 }, { date: `${Y + 2}-03-15`, shares: 100 }], ...p });

describe("pasting vesting dates", () => {
  it("reads the usual formats, a batch a line, skipping headings", () => {
    const text = [
      "Vest date   Shares   Status",
      "2027-03-15  250",
      "15/06/2027\t1,250\tUnvested",
      "15.09.27 125",
      "15-Dec-2027  125",
      "Mar 15, 2028 100",
      "15 June 2028 — 100 shares",
    ].join("\n");
    const { vests, bad } = parseVests(text);
    expect(bad).toEqual([]);
    expect(vests).toEqual([
      { date: "2027-03-15", shares: 250 }, { date: "2027-06-15", shares: 1250 }, { date: "2027-09-15", shares: 125 },
      { date: "2027-12-15", shares: 125 }, { date: "2028-03-15", shares: 100 }, { date: "2028-06-15", shares: 100 },
    ]);
  });

  it("tells day/month from month/day, Israeli order when it can't tell", () => {
    expect(guessOrder("03/15/2027 10\n06/15/2027 10")).toBe("mdy");
    expect(guessOrder("15/03/2027 10")).toBe("dmy");
    expect(guessOrder("03/04/2027 10")).toBe("dmy");
    expect(parseVests("03/04/2027 10", "mdy").vests[0].date).toBe("2027-03-04");
    expect(parseVests("03/04/2027 10", "dmy").vests[0].date).toBe("2027-04-03");
  });

  it("adds batches on one date together and reports a date without shares", () => {
    const { vests, bad } = parseVests("2027-03-15 10\n2027-03-15 5\n2027-06-15 pending");
    expect(vests).toEqual([{ date: "2027-03-15", shares: 15 }]);
    expect(bad).toEqual(["2027-06-15 pending"]);
  });
});

describe("a grant", () => {
  it("counts what's vested and held by a date, and the next batch", () => {
    const st = grantStatus(grant(), TODAY);
    expect(st.vested).toBe(100 + 30);
    expect(st.unvested).toBe(200);
    expect(st.sold).toBe(20);
    expect(st.next?.date).toBe("2027-03-15");
    expect(sharesByYear([grant()], TODAY)).toEqual([{ year: "2026", vested: 130, unvested: 0 }, { year: "2027", vested: 0, unvested: 100 }, { year: "2028", vested: 0, unvested: 100 }]);
  });

  it("has its 102 date 24 months after the grant", () => {
    expect(date102("2025-03-15")).toBe("2027-03-15");
    expect(date102("2024-02-29")).toBe("2026-02-28");
  });

  it("estimates 102 tax: the grant price as income, the rise as capital gains", () => {
    const g = grant({ grantPrice: 100, incomePct: 50, capitalPct: 25 });
    expect(taxPerShare(g, 180)).toBeCloseTo(100 * 0.5 + 80 * 0.25);
    expect(taxPerShare(g, 60)).toBeCloseTo(60 * 0.5); // below the grant price: all of it as income
    expect(taxPerShare(grant(), 180)).toBeNull();
  });

  it("puts future vests in their months", () => {
    expect([...vestMonths(grant(), 24, TODAY)]).toEqual([[3, 100], [15, 100]]);
    expect([...vestMonths(grant(), 12, TODAY)]).toEqual([[3, 100]]);
  });
});

describe("the value at today's price", () => {
  const m = { ...emptyMarket(), quotes: { NVDA: quote(200, 190) } };

  it("counts vested shares only, with the rest as still vesting", () => {
    const v = liveValue(rsu(), [], m, 3.7, TODAY)!;
    expect(v.how).toBe("rsu");
    expect(v.value).toBe(130 * 200);
    expect(v.rsu!.unvested).toBe(200 * 200);
    expect(v.day).toBe(130 * 10);
    expect(v.rsu!.tax).toBeNull();
    expect(liveValue(rsu({ currency: "ILS" }), [], m, 3.5, TODAY)!.value).toBeCloseTo(130 * 200 * 3.5);
    expect(liveValue(rsu(), [], emptyMarket(), 3.7, TODAY)).toBeNull();
  });

  it("gives the tax, and net worth after it", () => {
    expect(liveValue(rsu({ grants: [grant({ grantPrice: 100 })] }), [], m, 3.7, TODAY)!.rsu!.tax).toBeCloseTo(130 * (100 * 0.47 + 100 * 0.25));
    const src = rsu({ grants: [live({ grantPrice: 100 })] });
    const v = liveValue(src, [], m, 3.7)!;
    expect(v.rsu!.tax).toBeCloseTo(100 * (100 * 0.47 + 100 * 0.25));
    const s: AppState = { ...seedState(), sources: [src], snapshots: [], settings: { ...seedState().settings, display: "USD" } };
    const lv = liveValues(s, m, (id) => snapshotsOf(s, id));
    const nw = netWorth(s, undefined, lv);
    expect(nw.assets).toBe(lv.get("r")!.value);
    expect(nw.rsuTax).toBeCloseTo(v.rsu!.tax!);
    expect(wants(s, () => []).stocks).toEqual(["NVDA"]);
  });

  it("brings future vests into the projection with the contributions", () => {
    const v = liveValue(rsu({ grants: [live()] }), [], m, 3.7)!;
    const lumps = vestLumps(v, 120);
    const total = [...(lumps?.values() ?? [])].reduce((a, x) => a + x, 0);
    expect(total).toBeCloseTo(v.rsu!.unvested);
    const p = project({ returnPct: 0, feeBalancePct: 0, feeDepositPct: 0, monthly: 0, raisePct: 0 }, 1000, { months: 3, contributions: true, lumps: new Map([[2, 500]]) });
    expect(p.balance).toEqual([1000, 1000, 1500, 1500]);
    expect(p.contributed[3]).toBe(500);
    expect(project({ returnPct: 0, feeBalancePct: 0, feeDepositPct: 0, monthly: 0, raisePct: 0 }, 1000, { months: 3, contributions: false, lumps: new Map([[2, 500]]) }).balance[3]).toBe(1000);
    const s: AppState = { ...seedState(), sources: [rsu({ grants: [live()] })], snapshots: [] };
    const lv = liveValues(s, m, () => []);
    const run = runAll(s, ["r"], 120, { real: false, range: false, rangeWith: true }, lv)[0];
    expect(run.with.balance[120]).toBeGreaterThan(run.without.balance[120]);
  });
});
