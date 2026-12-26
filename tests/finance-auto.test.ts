/* What Finance adds by itself (a recurring item's payments, a loan's, the day's dollar rate) on two devices that share
   its data: opening Finance on a device that hasn't synced yet undoes nothing done on the other (PLAN.md §55, findings
   9 and 13). Each device is the app started afresh with its own storage, against a fake /x/finance. */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { merge } from "../src/finance/lib/merge.ts";
import type { AppState, Loan, Settings, Txn } from "../src/finance/types.ts";

const noop = () => {};
let mem = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => { mem.set(k, String(v)); },
  removeItem: (k: string) => { mem.delete(k); },
});
vi.stubGlobal("window", { setTimeout, clearTimeout, setInterval, clearInterval, addEventListener: noop, removeEventListener: noop, matchMedia: () => ({ matches: false }) });
vi.stubGlobal("document", { addEventListener: noop, removeEventListener: noop, visibilityState: "visible" });
vi.stubGlobal("navigator", { onLine: true });

const svc = { ver: 0, body: null as string | null, puts: 0, gate: null as Promise<void> | null, rate: null as number | null };
const HUB = "https://hub.test";
const j = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
  const u = new URL(url);
  if (u.hostname === "api.frankfurter.dev" && svc.rate) return j({ rates: { ILS: svc.rate } });
  if (u.origin !== HUB || u.pathname !== "/x/finance") return j({ error: "not found" }, 404);
  if ((init.method ?? "GET") === "GET") {
    if (svc.gate) await svc.gate;
    return j(svc.body && u.searchParams.get("known") === String(svc.ver) ? { ver: svc.ver, at: 1 } : { ver: svc.ver, at: 1, body: svc.body });
  }
  const b = JSON.parse(String(init.body)) as { body: string; base: number };
  if (b.base !== svc.ver) return j({ error: "it changed", ver: svc.ver }, 409);
  svc.ver++; svc.puts++; svc.body = b.body;
  return j({ ver: svc.ver, at: 1 });
});

interface Dev {
  mem: Map<string, string>;
  lock: typeof import("../src/finance/state/lock.ts"); store: typeof import("../src/finance/state/store.ts");
  sync: typeof import("../src/finance/state/sync.ts"); act: typeof import("../src/finance/state/actions.ts");
}
const at = (s: string) => vi.setSystemTime(new Date(s));
/** The devices with Finance open. A test closes its own: one left running saves a moment later, into the next test. */
const running = new Set<Dev>();
/** The app started on this device (again, with its storage). */
async function load(m: Map<string, string>): Promise<Dev> {
  mem = m;
  vi.resetModules();
  const lock = await import("../src/finance/state/lock.ts"), store = await import("../src/finance/state/store.ts");
  const sync = await import("../src/finance/state/sync.ts"), act = await import("../src/finance/state/actions.ts");
  await import("../src/finance/state/boot.ts");
  const d = { mem: m, lock, store, sync, act };
  running.add(d);
  return d;
}
const settle = () => new Promise((r) => setTimeout(r, 40));
/** Synced, and Finance locked: the other device's turn. */
async function close(d: Dev) { running.delete(d); await d.sync.syncNow(); await d.store.saved(); await settle(); d.lock.lock(); await settle(); }
/** Finance opened with the PIN at a time, and synced. */
async function open(d: Dev, when: string): Promise<Dev> {
  at(when);
  const x = await load(d.mem);
  await x.lock.unlock("1234");
  await x.sync.syncNow();
  return x;
}
const PASS = "correct horse battery staple";
const txn = (d: Dev, id: string) => d.store.getState().txns.find((t) => t.id === id);

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); Object.assign(svc, { ver: 0, body: null, puts: 0, gate: null, rate: null }); });
afterEach(async () => { svc.gate = null; for (const d of [...running]) await close(d); });
afterAll(() => { vi.useRealTimers(); });

/** An iPhone and a Mac with the same data, as of 20 December. */
async function twoDevices(fill: (a: Dev["act"]) => void) {
  at("2026-12-20T10:00:00");
  const start = async (name: string) => {
    const d = await load(new Map([["knowledgePath.hubSync", JSON.stringify({ url: HUB, session: "s1", id: name, name, active: true })]]));
    await d.lock.setUp("1234");
    return d;
  };
  const connect = async (d: Dev) => { await d.sync.connectService(); await d.sync.unlock(PASS); await close(d); };
  const iphone = await start("iphone");
  iphone.act.removeExamples();
  fill(iphone.act);
  await connect(iphone);
  const mac = await start("mac");
  await connect(mac);
  return { iphone, mac };
}
const bill = (act: Dev["act"]) => act.addRecurring({ kind: "expense", amount: 100, currency: "ILS", categoryId: "c-bills", note: "Electricity", every: "month", day: 1, start: "2026-12-01" });

describe("a recurring payment due while the other device is away", { timeout: 60_000 }, () => {
  it("corrected on one, it stays so when the other opens", async () => {
    let rid = "";
    const { iphone, mac } = await twoDevices((a) => { rid = bill(a); });
    const id = `r_${rid}_2027-01`;
    const a = await open(iphone, "2027-01-02T09:00:00");
    expect(txn(a, id)!.amount).toBe(100);
    a.act.editTxn(id, (t) => { t.amount = 143; });
    await close(a);
    const b = await open(mac, "2027-01-02T20:00:00");
    expect(txn(b, id)!.amount).toBe(143);
    await close(b);
    expect(txn(await open(iphone, "2027-01-02T21:00:00"), id)!.amount).toBe(143);
  });
  it("removed on one, it stays removed", async () => {
    let rid = "";
    const { iphone, mac } = await twoDevices((a) => { rid = bill(a); });
    const id = `r_${rid}_2027-01`;
    const a = await open(iphone, "2027-01-02T09:00:00");
    a.act.deleteTxn(id);
    await close(a);
    expect(txn(await open(mac, "2027-01-02T20:00:00"), id)!.deletedAt).toBeTruthy();
  });
  it("its item changed on one, the other's old amount doesn't win; then neither writes any more", async () => {
    let rid = "";
    const { iphone, mac } = await twoDevices((a) => { rid = bill(a); });
    const id = `r_${rid}_2027-01`;
    const a = await open(iphone, "2026-12-28T09:00:00");
    a.act.editRecurring(rid, (r) => { r.amount = 120; });
    expect(txn(a, `r_${rid}_2026-12`)!.amount).toBe(100); // what was due before the change stays
    await close(a);
    const b = await open(mac, "2027-01-02T20:00:00"); // it adds January from the old item, then hears of the change
    expect(txn(b, id)!.amount).toBe(120);
    expect(txn(b, `r_${rid}_2026-12`)!.amount).toBe(100);
    await close(b);
    const a2 = await open(iphone, "2027-01-02T21:00:00");
    expect(txn(a2, id)!.amount).toBe(120);
    await close(a2);
    const n = svc.puts;
    await close(await open(mac, "2027-01-02T22:00:00"));
    await close(await open(iphone, "2027-01-02T23:00:00"));
    expect(svc.puts).toBe(n);
  });
  it("its item removed on one, the other adds nothing for it", async () => {
    let rid = "";
    const { iphone, mac } = await twoDevices((a) => { rid = bill(a); });
    const a = await open(iphone, "2026-12-28T09:00:00");
    a.act.deleteRecurring(rid);
    await close(a);
    const b = await open(mac, "2027-01-02T20:00:00");
    expect(b.act.liveTxns(b.store.getState()).filter((t) => t.recurringId === rid).map((t) => t.date)).toEqual(["2026-12-01"]);
  });
});

describe("a loan's payments", { timeout: 60_000 }, () => {
  const loan: Omit<Loan, "id" | "updatedAt" | "deletedAt"> = {
    name: "Flat", principal: 120_000, currency: "ILS", rate: "fixed", ratePct: 4, months: 120, first: "2026-12-05", addFrom: "2026-12", categoryId: "c-loan",
  };
  it("removed from Cash flow on one device, it stays removed when the other opens", async () => {
    let lid = "";
    const { iphone, mac } = await twoDevices((a) => { lid = a.addLoan(loan); });
    const a = await open(iphone, "2027-01-06T09:00:00");
    const id = `l_${lid}_2027-01`;
    expect(txn(a, id)!.amount).toBeGreaterThan(0);
    a.act.deleteTxn(id);
    await close(a);
    expect(txn(await open(mac, "2027-01-06T20:00:00"), id)!.deletedAt).toBeTruthy();
  });
  it("added where the day has begun already, it isn't removed where it hasn't", async () => {
    let lid = "";
    const { iphone, mac } = await twoDevices((a) => { lid = a.addLoan(loan); });
    const a = await open(iphone, "2027-01-04T20:00:00");
    a.act.applyLoans("2027-01-05"); // this one is in Tokyo
    const id = `l_${lid}_2027-01`;
    expect(txn(a, id)).toBeTruthy();
    await close(a);
    const b = await open(mac, "2027-01-04T20:10:00");
    expect(txn(b, id)).toMatchObject({ date: "2027-01-05" });
    expect(txn(b, id)!.deletedAt).toBeUndefined();
  });
  it("follow a new prime rate on both devices", async () => {
    let lid = "";
    const { iphone, mac } = await twoDevices((a) => { a.setPrime("2026-01", 6); lid = a.addLoan({ ...loan, rate: "prime", ratePct: 1 }); });
    const a = await open(iphone, "2027-01-06T09:00:00");
    const id = `l_${lid}_2027-01`, before = txn(a, id)!.amount;
    a.act.setPrime("2027-01", 9);
    const after = txn(a, id)!.amount;
    expect(after).toBeGreaterThan(before);
    await close(a);
    const b = await open(mac, "2027-01-06T20:00:00");
    expect(txn(b, id)!.amount).toBe(after);
    await close(b);
    const n = svc.puts;
    await close(await open(iphone, "2027-01-06T21:00:00"));
    expect(svc.puts).toBe(n);
  });
});

describe("a loan's month that comes back", { timeout: 60_000 }, () => {
  it("has its payment again, unless it was removed by hand", async () => {
    const mem = new Map<string, string>();
    at("2027-03-10T09:00:00");
    const a = await load(mem);
    await a.lock.setUp("1234");
    const lid = a.act.addLoan({ name: "Flat", principal: 120_000, currency: "ILS", rate: "fixed", ratePct: 4, months: 120, first: "2026-12-05", addFrom: "2026-12", categoryId: "c-loan" });
    const live = () => a.store.getState().txns.filter((t) => t.loanId === lid && !t.deletedAt).map((t) => t.date).sort();
    expect(live()).toEqual(["2026-12-05", "2027-01-05", "2027-02-05", "2027-03-05"]);
    a.act.deleteTxn(`l_${lid}_2027-01`);
    a.act.editLoan(lid, (l) => { l.addFrom = "2027-03"; });
    expect(live()).toEqual(["2027-03-05"]);
    a.act.editLoan(lid, (l) => { l.addFrom = "2026-12"; });
    expect(live()).toEqual(["2026-12-05", "2027-02-05", "2027-03-05"]);
    await close(a);
  });
});

describe("the day's dollar rate", { timeout: 60_000 }, () => {
  it("fetched before the first sync, it takes nothing set on the other device with it", async () => {
    const { iphone, mac } = await twoDevices(noop);
    svc.rate = 3.61;
    const a = await open(iphone, "2027-01-02T09:00:00");
    a.act.setPrime("2027-01", 5.25);
    a.act.setSettings((s) => { s.display = "USD"; });
    await close(a);
    at("2027-01-02T23:00:00");
    svc.rate = 3.7;
    const b = await load(mac.mem);
    let answer = noop;
    svc.gate = new Promise((r) => { answer = r; }); // the sync service answers after the rate service
    await b.lock.unlock("1234");
    await vi.waitFor(() => expect(b.store.getState().settings.usdIls).toBe(3.7));
    answer(); svc.gate = null;
    await b.sync.syncNow();
    expect(b.store.getState().settings).toMatchObject({ prime: [{ from: "2027-01", pct: 5.25 }], display: "USD", usdIls: 3.7 });
  });

  const state = (s: Partial<Settings>, txns: Txn[] = []) => ({ v: 1, sources: [], snapshots: [], txns, categories: [], recurring: [], loans: [], updatedAt: 0, settings: { display: "ILS", usdIls: 3.5, rateAuto: true, inflationPct: 2, spreadPct: 2, updatedAt: 0, ...s } }) as AppState;
  const both = (a: AppState, b: AppState) => [merge(a, b).settings, merge(b, a).settings];
  it("the later one is kept, whichever settings are newer", () => {
    const set = state({ updatedAt: 9, display: "USD", rateAt: 1, usdIls: 3.5 }), fetched = state({ updatedAt: 5, rateAt: 7, usdIls: 3.6 });
    for (const s of both(set, fetched)) expect(s).toMatchObject({ display: "USD", usdIls: 3.6, rateAt: 7 });
  });
  it("one I set myself isn't replaced by a fetched one, nor taken for one", () => {
    const mine = state({ updatedAt: 9, rateAuto: false, usdIls: 4, rateAt: 1 });
    for (const s of both(mine, state({ updatedAt: 5, rateAt: 7, usdIls: 3.6 }))) expect(s).toMatchObject({ rateAuto: false, usdIls: 4 });
    const auto = state({ updatedAt: 12, rateAt: 0, usdIls: 3.55 });
    for (const s of both(mine, auto)) expect(s).toMatchObject({ rateAuto: true, usdIls: 3.55 });
  });
});
