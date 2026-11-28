// Finance's sync (src/finance/state/sync.ts) against a fake GitHub gist API: the hub and Finance Path share one
// encrypted file, a lock in the middle of a sync never writes, and Finance Path's connection is taken over as is.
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
vi.stubGlobal("navigator", { onLine: true });

/** One account's gists; `gate` holds reads until released (to lock Finance mid-sync). */
const gh = { gists: new Map<string, { files: Record<string, { content: string }> }>(), n: 0, writes: 0, gate: null as Promise<void> | null, waiting: false };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", etag: `"${gh.n}"` } });
vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
  const u = new URL(url);
  if (u.host !== "api.github.com") return new Response("no", { status: 404 }); // the rate service
  if ((init.headers as Record<string, string>)?.Authorization !== "Bearer ghp_test") return json({ message: "Bad credentials" }, 401);
  const m = init.method ?? "GET";
  if (u.pathname === "/gists" && m === "GET") return json([...gh.gists].map(([id, g]) => ({ id, files: g.files })));
  if (u.pathname === "/gists" && m === "POST") {
    const id = "g" + ++gh.n;
    gh.gists.set(id, { files: JSON.parse(String(init.body)).files });
    gh.writes++;
    return json({ id, files: gh.gists.get(id)!.files }, 201);
  }
  const id = u.pathname.split("/")[2];
  const g = gh.gists.get(id);
  if (!g) return json({ message: "Not Found" }, 404);
  if (m === "GET") { if (gh.gate) { gh.waiting = true; await gh.gate; } return json({ id, files: g.files }); }
  if (m === "PATCH") { Object.assign(g.files, JSON.parse(String(init.body)).files); gh.n++; gh.writes++; return json({ id, files: g.files }); }
  return json({ message: "?" }, 400);
});

type Lock = typeof import("../src/finance/state/lock.ts");
type Store = typeof import("../src/finance/state/store.ts");
type Sync = typeof import("../src/finance/state/sync.ts");
type Actions = typeof import("../src/finance/state/actions.ts");
let lock: Lock, store: Store, sync: Sync, act: Actions;

async function freshDevice() {
  // the last device stops first: its scheduled syncs would otherwise write to the next test's gist (ids restart at g1)
  if (lock) lock.lock();
  mem.clear();
  vi.resetModules();
  lock = await import("../src/finance/state/lock.ts");
  store = await import("../src/finance/state/store.ts");
  sync = await import("../src/finance/state/sync.ts");
  act = await import("../src/finance/state/actions.ts");
  await import("../src/finance/state/boot.ts");
}

const PASS = "correct horse battery staple";
const FILE = "finance-path.json";
const gistText = () => [...gh.gists.values()][0]?.files[FILE]?.content ?? "";

/** What Finance Path on another device does: open the file with the passphrase, change it, seal it again. */
async function financePathEdits(fn: (s: Record<string, unknown> & { txns: unknown[] }) => void) {
  const c = await import("../src/finance/lib/crypto.ts");
  const env = c.readEnvelope(gistText())!;
  const { key } = await c.deriveKey(PASS, env.salt, env.iter);
  const s = JSON.parse(await c.decrypt(key, env));
  fn(s);
  const next = await c.encrypt(key, env.salt, env.iter, JSON.stringify(s));
  const g = [...gh.gists.values()][0];
  g.files[FILE] = { content: JSON.stringify(next) };
  gh.n++;
}

beforeEach(async () => {
  gh.gists.clear(); gh.n = 0; gh.writes = 0; gh.gate = null;
  await freshDevice();
});

describe("Finance's gist", { timeout: 60_000 }, () => {
  it("creates the encrypted gist, then takes in what Finance Path wrote", async () => {
    await lock.setUp("2468");
    act.addTxn({ kind: "expense", date: "2026-11-02", amount: 77, currency: "ILS", categoryId: "c-food", note: "Falafel" });
    expect(await sync.probe("ghp_test")).toEqual({ found: false });
    await sync.unlock(PASS);
    expect(gistText()).toContain('"app":"finance-path"');
    expect(gistText()).not.toContain("Falafel");

    await financePathEdits((s) => { s.txns.push({ id: "fp1", kind: "income", date: "2026-11-20", amount: 900, currency: "ILS", categoryId: "c-salary", note: "From Finance Path", updatedAt: Date.now() + 1000 }); });
    await sync.syncNow(true);
    expect(store.getState().txns.some((t) => t.id === "fp1")).toBe(true);
    expect(store.getState().txns.some((t) => t.note === "Falafel")).toBe(true);
  });

  it("a second device finds the gist and needs the passphrase", async () => {
    await lock.setUp("2468");
    await sync.probe("ghp_test");
    await sync.unlock(PASS);
    act.addTxn({ kind: "expense", date: "2026-11-02", amount: 77, currency: "ILS", categoryId: "c-food", note: "Falafel" });
    await sync.syncNow(true);

    await freshDevice();
    await lock.setUp("1357");
    expect(await sync.probe("ghp_test")).toEqual({ found: true });
    await expect(sync.unlock("wrong passphrase!")).rejects.toThrow(/doesn't open/);
    await sync.unlock(PASS);
    expect(store.getState().txns.some((t) => t.note === "Falafel")).toBe(true);
    // the connection survives a lock, sealed with the PIN
    lock.lock();
    await lock.unlock("1357");
    expect(lock.syncCfg()?.gistId).toBeTruthy();
  });

  it("never writes when Finance locks in the middle of a sync", async () => {
    await lock.setUp("2468");
    await sync.probe("ghp_test");
    await sync.unlock(PASS);
    act.addTxn({ kind: "expense", date: "2026-11-02", amount: 77, currency: "ILS", categoryId: "c-food", note: "Falafel" });
    const before = gistText();
    const writes = gh.writes;
    let release!: () => void;
    gh.gate = new Promise((r) => { release = r; });
    gh.waiting = false;
    const running = sync.syncNow(true);
    for (let i = 0; i < 100 && !gh.waiting; i++) await new Promise((r) => setTimeout(r, 5));
    expect(gh.waiting).toBe(true); // the sync is reading the gist
    lock.lock();
    gh.gate = null; release();
    await running;
    expect(gh.writes).toBe(writes);
    expect(gistText()).toBe(before);
  });

  it("takes over Finance Path's connection from the same browser, with no passphrase", async () => {
    await lock.setUp("2468");
    await sync.probe("ghp_test");
    await sync.unlock(PASS);
    const cfg = lock.syncCfg()!;

    await freshDevice();
    mem.set("financePath.gist", JSON.stringify(cfg));
    const fp = await import("../src/finance/state/finpath.ts");
    await lock.setUp("2468", { sync: fp.financePathSync() });
    await sync.syncNow(true);
    expect(sync.hasGist()).toBe(true);
    await financePathEdits((s) => { s.txns.push({ id: "fp2", kind: "income", date: "2026-11-21", amount: 5, currency: "ILS", categoryId: "c-salary", updatedAt: Date.now() + 1000 }); });
    await sync.syncNow(true);
    expect(store.getState().txns.some((t) => t.id === "fp2")).toBe(true);
  });
});
