// Finance (src/finance/): the PIN, the sealed copy on the device, and the merge with the gist's copy.
import { beforeEach, describe, expect, it, vi } from "vitest";

const noop = () => {};
const mem = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => { mem.set(k, String(v)); },
  removeItem: (k: string) => { mem.delete(k); },
});
vi.stubGlobal("window", { setTimeout, clearTimeout, setInterval, clearInterval, addEventListener: noop, removeEventListener: noop, matchMedia: () => ({ matches: false }) });
vi.stubGlobal("document", { addEventListener: noop, removeEventListener: noop, visibilityState: "visible" });
vi.stubGlobal("navigator", { onLine: false }); // no gist, no rate service

type Lock = typeof import("../src/finance/state/lock.ts");
type Store = typeof import("../src/finance/state/store.ts");
type Actions = typeof import("../src/finance/state/actions.ts");
let lock: Lock, store: Store, act: Actions;

beforeEach(async () => {
  mem.clear();
  vi.resetModules();
  lock = await import("../src/finance/state/lock.ts");
  store = await import("../src/finance/state/store.ts");
  act = await import("../src/finance/state/actions.ts");
  await import("../src/finance/state/boot.ts");
});

const NOTE = "Rent for the flat on Herzl";
const addRent = () => act.addTxn({ kind: "expense", date: "2026-11-01", amount: 5400, currency: "ILS", categoryId: "c-home", note: NOTE });

describe("Finance's PIN", { timeout: 60_000 }, () => {
  it("seals the copy on the device and opens it with the PIN", async () => {
    expect(lock.lockState()).toBe("none");
    await lock.setUp("2468");
    expect(lock.lockState()).toBe("open");
    addRent();
    await store.saved();
    const stored = [...mem.values()].join("\n");
    expect(stored).not.toContain(NOTE);
    expect(stored).not.toContain("5400");

    lock.lock();
    expect(lock.lockState()).toBe("locked");
    expect(store.getState().txns.some((t) => t.note === NOTE)).toBe(false);
    addRent(); // ignored while locked
    expect(store.isStateOpen()).toBe(false);

    await lock.unlock("2468");
    expect(lock.lockState()).toBe("open");
    expect(store.getState().txns.filter((t) => t.note === NOTE)).toHaveLength(1);
  });

  it("counts wrong PINs, and a right one starts the count again", async () => {
    await lock.setUp("2468");
    lock.lock();
    await expect(lock.unlock("1111")).rejects.toMatchObject({ left: lock.MAX_TRIES - 1 });
    await expect(lock.unlock("2222")).rejects.toMatchObject({ left: lock.MAX_TRIES - 2 });
    expect(lock.triesLeft()).toBe(lock.MAX_TRIES - 2);
    await lock.unlock("2468");
    expect(lock.triesLeft()).toBe(lock.MAX_TRIES);
  });

  it("forgets Finance after the last wrong PIN", async () => {
    await lock.setUp("2468");
    addRent();
    await store.saved();
    lock.lock();
    mem.set("knowledgePath.finance.tries", String(lock.MAX_TRIES - 1));
    await expect(lock.unlock("0000")).rejects.toMatchObject({ left: 0 });
    expect(lock.lockState()).toBe("none");
    expect(mem.has("knowledgePath.finance.data")).toBe(false);
    expect(mem.has("knowledgePath.finance.lock")).toBe(false);
  });

  it("changes the PIN, keeping the data", async () => {
    await lock.setUp("2468");
    addRent();
    await lock.changePin("135790");
    await store.saved();
    lock.lock();
    expect(lock.pinLength()).toBe(6);
    await expect(lock.unlock("2468")).rejects.toBeInstanceOf(lock.WrongPin);
    await lock.unlock("135790");
    expect(store.getState().txns.some((t) => t.note === NOTE)).toBe(true);
  });

  it("starts from Finance Path's copy and keeps its gist connection sealed", async () => {
    const fp = { ...store.defaults(), txns: [{ id: "t1", kind: "income", date: "2026-11-10", amount: 20000, currency: "ILS", categoryId: "c-salary", note: "Salary", updatedAt: 5 }] };
    const sync = { token: "ghp_secretsecret", gistId: "g1", key: "a2V5", salt: "c2FsdA==", iter: 600000 };
    await lock.setUp("2468", { state: fp, sync });
    expect(store.getState().txns.find((t) => t.id === "t1")?.note).toBe("Salary");
    expect(lock.syncCfg()).toEqual(sync);
    await store.saved();
    expect([...mem.values()].join("\n")).not.toContain("ghp_secretsecret");
    lock.lock();
    expect(lock.syncCfg()).toBeNull();
    await lock.unlock("2468");
    expect(lock.syncCfg()?.token).toBe("ghp_secretsecret");
  });

  it("refuses PINs that aren't 4 to 8 digits", async () => {
    await expect(lock.setUp("12")).rejects.toThrow();
    await expect(lock.setUp("12a4")).rejects.toThrow();
    expect(lock.lockState()).toBe("none");
  });
});

describe("Finance's merge", () => {
  it("keeps the newer copy of each item, and serializes the same content the same way", async () => {
    const { merge, serialize } = await import("../src/finance/lib/merge.ts");
    const base = store.defaults();
    const t = (id: string, amount: number, updatedAt: number) => ({ id, kind: "expense" as const, date: "2026-11-01", amount, currency: "ILS" as const, categoryId: "c-food", updatedAt });
    const a = { ...base, txns: [t("x", 10, 1), t("y", 20, 9)] };
    const b = { ...base, txns: [t("y", 25, 5), t("x", 15, 3), t("z", 30, 2)] };
    const m = merge(a, b);
    expect(Object.fromEntries(m.txns.map((x) => [x.id, x.amount]))).toEqual({ x: 15, y: 20, z: 30 });
    expect(serialize(merge(a, b))).toBe(serialize(merge(b, a)));
  });
});
