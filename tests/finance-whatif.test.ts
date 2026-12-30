// Projection's "What if" (src/finance/lib/projection.ts: Tweaks in runAll, taxOn): other returns and
// contributions, an extra amount each month, inflation and the tax on the gains.
import { describe, expect, it } from "vitest";
import { project } from "../src/finance/lib/compound";
import { WHAT_DEFAULTS, changed, startOf, toTweaks } from "../src/finance/components/WhatIf";
import { convert } from "../src/finance/lib/money";
import type { LiveMap } from "../src/finance/lib/market";
import { EXTRA, runAll, taxOn, tweaked } from "../src/finance/lib/projection";
import { seedState } from "../src/finance/seed";
import type { AppState, Snapshot, Source } from "../src/finance/types";

const src = (p: Partial<Source>): Source => ({
  id: "a", name: "Fund", kind: "brokerage", currency: "ILS", returnPct: 6, feeBalancePct: 0, feeDepositPct: 0,
  monthly: 1000, raisePct: 0, color: 0, updatedAt: 1, ...p,
});
const snap = (sourceId: string, balance: number): Snapshot => ({ id: `${sourceId}-s`, sourceId, date: "2026-01-01", balance, updatedAt: 1 });
const state = (sources: Source[]): AppState => ({
  ...seedState(), sources, snapshots: sources.map((x) => snap(x.id, x.id === "a" ? 100_000 : 50_000)), recurring: [], txns: [], loans: [],
  settings: { ...seedState().settings, display: "ILS", inflationPct: 2 },
});
const opts = { real: false, range: false, rangeWith: true };
const close = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(0.01);

describe("what if", () => {
  const s = state([src({}), src({ id: "b", kind: "hishtalmut", returnPct: 4, monthly: 500 })]);

  it("changes or sets every return and scales the contributions", () => {
    expect(tweaked(src({}), { returnBy: -1.5 }).returnPct).toBe(4.5);
    expect(tweaked(src({}), { returnBy: 2, returnTo: 3 }).returnPct).toBe(3);
    expect(tweaked(src({}), { contribPct: 150 }).monthly).toBe(1500);
    const [a] = runAll(s, ["a"], 120, { ...opts, tweaks: { returnTo: 8, contribPct: 50 } });
    const want = project(src({ returnPct: 8, monthly: 500 }), 100_000, { months: 120, contributions: true });
    close(a.with.balance[120], want.balance[120]);
    const none = runAll(s, ["a"], 120, { ...opts, tweaks: { contribPct: 0 } })[0];
    close(none.with.balance[120], none.without.balance[120]);
  });

  it("puts an extra amount in each month, at the average return weighted by today's value", () => {
    const runs = runAll(s, null, 24, { ...opts, tweaks: { extraMonthly: 300 } });
    const x = runs.find((r) => r.source.id === EXTRA)!;
    expect(runs).toHaveLength(3);
    expect(x.now).toBe(0);
    expect(x.with.contributed[24]).toBe(300 * 24);
    close(x.source.returnPct, (6 * 100_000 + 4 * 50_000) / 150_000);
    expect(x.without.balance[24]).toBe(0);
  });

  it("taxes the gain only, not what was there or put in, and not a tax-free source", () => {
    const p = project(src({}), 100_000, { months: 12, contributions: true });
    expect(taxOn(p, 100_000, 25)[12]).toBeCloseTo((p.balance[12] - 100_000 - 12_000) * 0.25, 6);
    expect(taxOn({ balance: [10, 5], contributed: [0, 0], fees: [0, 0] }, 10, 25)[1]).toBe(0);
    const runs = runAll(s, null, 60, { ...opts, tweaks: { taxPct: 25, taxFree: ["b"] } });
    expect(runs.find((r) => r.source.id === "a")!.taxWith![60]).toBeGreaterThan(0);
    expect(runs.find((r) => r.source.id === "b")!.taxWith![60]).toBe(0);
  });

  it("starts one investment from the value typed instead of today's", () => {
    const [a] = runAll(s, ["a"], 120, { ...opts, tweaks: { startTotal: 40_000, taxPct: 25 } });
    const want = project(src({}), 40_000, { months: 120, contributions: true });
    expect(a.now).toBe(40_000);
    close(a.with.balance[120], want.balance[120]);
    close(a.taxWith![120], (want.balance[120] - 40_000 - want.contributed[120]) * 0.25);
    expect(runAll(s, ["a"], 12, { ...opts, tweaks: { startTotal: 0 } })[0].with.balance[0]).toBe(0);
    expect(runAll(s, ["a"], 12, opts)[0].now).toBe(100_000);
  });

  it("takes the place of the market's value too, and an RSU's future vests follow its price", () => {
    const rsu = state([src({ id: "a", kind: "rsu", monthly: 0, returnPct: 0 })]);
    const next = new Date(); next.setMonth(next.getMonth() + 2, 15);
    const grant = { vests: [{ date: next.toISOString().slice(0, 10), shares: 10 }], sales: [] };
    const live = new Map([["a", { value: 200_000, rsu: { grants: [{ grant, unvested: 10, unvestedValue: 5_000 }] } }]]) as unknown as LiveMap;
    const plan = runAll(rsu, ["a"], 12, opts, live)[0];
    const half = runAll(rsu, ["a"], 12, { ...opts, tweaks: { startTotal: 100_000 } }, live)[0];
    expect(plan.with.balance[12]).toBeCloseTo(205_000, 4);
    expect(half.with.balance[12]).toBeCloseTo(102_500, 4);
  });

  it("splits a starting value for several as they are today, across currencies, or evenly from nothing", () => {
    const mixed = state([src({}), src({ id: "b", currency: "USD" })]);
    const plan = runAll(mixed, null, 1, opts), runs = runAll(mixed, null, 1, { ...opts, tweaks: { startTotal: 60_000 } });
    close(runs[0].now + runs[1].now, 60_000);
    close(runs[0].now / runs[1].now, plan[0].now / plan[1].now);
    const empty = { ...mixed, snapshots: [] };
    const even = runAll(empty, null, 1, { ...opts, tweaks: { startTotal: 60_000 } });
    close(even[0].now, 30_000);
    close(even[1].now, 30_000);
  });

  it("keeps a starting value for what was picked when it was typed, in the currency it was typed in", () => {
    const w = { ...WHAT_DEFAULTS, starts: { a: { value: 40_000, currency: "ILS" as const } } };
    expect(startOf(w, s, ["a"])).toBe(40_000);
    expect(startOf(w, s, null)).toBeUndefined();
    expect(startOf(w, s, ["a", "b"])).toBeUndefined();
    expect(changed(w, s, ["a"])).toBe(true);
    expect(changed(w, s, null)).toBe(false);
    expect(toTweaks(w, s, ["a"], s.sources).startTotal).toBe(40_000);
    const usd = { ...s, settings: { ...s.settings, display: "USD" as const } };
    close(startOf(w, usd, ["a"])!, convert(40_000, "ILS", "USD", usd.settings));
  });

  it("uses the what-if inflation for today's money", () => {
    const own = runAll(s, ["a"], 120, { ...opts, real: true })[0];
    const hi = runAll(s, ["a"], 120, { ...opts, real: true, tweaks: { inflationPct: 4 } })[0];
    const nominal = runAll(s, ["a"], 120, opts)[0].with.balance[120];
    close(own.with.balance[120], nominal / Math.pow(1.02, 10));
    close(hi.with.balance[120], nominal / Math.pow(1.04, 10));
  });
});
