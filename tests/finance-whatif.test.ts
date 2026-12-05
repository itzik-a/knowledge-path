// Projection's "What if" (src/finance/lib/projection.ts: Tweaks in runAll, taxOn): other returns and
// contributions, an extra amount each month, inflation and the tax on the gains.
import { describe, expect, it } from "vitest";
import { project } from "../src/finance/lib/compound";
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

  it("uses the what-if inflation for today's money", () => {
    const own = runAll(s, ["a"], 120, { ...opts, real: true })[0];
    const hi = runAll(s, ["a"], 120, { ...opts, real: true, tweaks: { inflationPct: 4 } })[0];
    const nominal = runAll(s, ["a"], 120, opts)[0].with.balance[120];
    close(own.with.balance[120], nominal / Math.pow(1.02, 10));
    close(hi.with.balance[120], nominal / Math.pow(1.04, 10));
  });
});
