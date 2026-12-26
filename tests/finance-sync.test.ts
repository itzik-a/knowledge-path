// Finance's sync (src/finance/state/sync.ts) against a fake sync service (hub-sync's /x/finance): a new device
// connecting, a write that lost a race merging, a lock in the middle of a sync never writing, a device with only the
// examples taking the synced data as it is, and an old GitHub gist connection being dropped.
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

/** The sync service's /x/finance; `race`: run once on the next write, before it lands (another device's write);
    `gate` holds reads until released (to lock Finance mid-sync). */
const svc = { ver: 0, body: null as string | null, puts: 0, race: null as null | (() => Promise<void>), gate: null as Promise<void> | null, waiting: false };
const HUB = "https://hub.test";
const signedIn = () => mem.set("knowledgePath.hubSync", JSON.stringify({ url: HUB, session: "s1", id: "d1", name: "Test", active: true }));
async function hubAnswer(u: URL, init: RequestInit): Promise<Response> {
  const j = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
  if ((init.headers as Record<string, string>)?.Authorization !== "Bearer s1") return j({ error: "sign in first" }, 401);
  if (u.pathname !== "/x/finance") return j({ error: "not found" }, 404);
  if ((init.method ?? "GET") === "GET") {
    if (svc.gate) { svc.waiting = true; await svc.gate; }
    if (svc.body && u.searchParams.get("known") === String(svc.ver)) return j({ ver: svc.ver, at: 1 });
    return j({ ver: svc.ver, at: 1, body: svc.body });
  }
  if (svc.race) { const r = svc.race; svc.race = null; await r(); }
  const b = JSON.parse(String(init.body)) as { body: string; base: number };
  if (b.base !== svc.ver) return j({ error: "it changed on another device meanwhile", ver: svc.ver }, 409);
  svc.ver++; svc.body = b.body; svc.puts++;
  return j({ ver: svc.ver, at: 1 });
}

vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
  const u = new URL(url);
  if (u.origin === HUB) return hubAnswer(u, init);
  return new Response("no", { status: 404 }); // the rate service
});

type Lock = typeof import("../src/finance/state/lock.ts");
type Store = typeof import("../src/finance/state/store.ts");
type Sync = typeof import("../src/finance/state/sync.ts");
type Actions = typeof import("../src/finance/state/actions.ts");
let lock: Lock, store: Store, sync: Sync, act: Actions;

async function freshDevice() {
  // the last device stops first: its scheduled syncs would otherwise write in the next test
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

beforeEach(async () => {
  svc.ver = 0; svc.body = null; svc.puts = 0; svc.race = null; svc.gate = null; svc.waiting = false;
  await freshDevice();
});

/** Another device's change on the service: open with the passphrase, add a transaction, seal, write. */
async function serviceEdits(note: string) {
  const c = await import("../src/finance/lib/crypto.ts");
  const env = c.readEnvelope(svc.body!)!;
  const { key } = await c.deriveKey(PASS, env.salt, env.iter);
  const s = JSON.parse(await c.decrypt(key, env));
  s.txns.push({ id: "other-" + note, kind: "expense", date: "2026-12-17", amount: 3, currency: "ILS", categoryId: "c-food", note, updatedAt: Date.now() + 1000 });
  svc.body = JSON.stringify(await c.encrypt(key, env.salt, env.iter, JSON.stringify(s)));
  svc.ver++;
}
const notes = () => store.getState().txns.map((t) => t.note);

describe("Finance on the sync service", { timeout: 60_000 }, () => {
  it("merges when another device wrote between this one's read and its write", async () => {
    signedIn();
    await lock.setUp("2468");
    expect(await sync.connectService()).toEqual({ found: false });
    await sync.unlock(PASS);
    act.addTxn({ kind: "expense", date: "2026-11-02", amount: 77, currency: "ILS", categoryId: "c-food", note: "Mine" });
    svc.race = () => serviceEdits("Theirs");
    await sync.syncNow();
    expect(svc.race).toBeNull(); // the write was refused once (409), read again and merged
    expect(notes()).toEqual(expect.arrayContaining(["Mine", "Theirs"]));
    // what's on the service has both too
    await freshDevice();
    signedIn();
    await lock.setUp("1357");
    expect(await sync.connectService()).toEqual({ found: true });
    await expect(sync.unlock("wrong passphrase!")).rejects.toThrow(/doesn't open/);
    await sync.unlock(PASS);
    expect(notes()).toEqual(expect.arrayContaining(["Mine", "Theirs"]));
  });

  it("never writes when Finance locks in the middle of a sync", async () => {
    signedIn();
    await lock.setUp("2468");
    await sync.connectService();
    await sync.unlock(PASS);
    act.addTxn({ kind: "expense", date: "2026-11-02", amount: 77, currency: "ILS", categoryId: "c-food", note: "Falafel" });
    const before = svc.body;
    const puts = svc.puts;
    let release!: () => void;
    svc.gate = new Promise((r) => { release = r; });
    svc.waiting = false;
    const running = sync.syncNow();
    for (let i = 0; i < 100 && !svc.waiting; i++) await new Promise((r) => setTimeout(r, 5));
    expect(svc.waiting).toBe(true); // the sync is reading
    lock.lock();
    svc.gate = null; release();
    await running;
    expect(svc.puts).toBe(puts);
    expect(svc.body).toBe(before);
  });

  it("a device with only the examples takes the synced data as it is, without them", async () => {
    signedIn();
    await lock.setUp("2468");
    act.removeExamples();
    act.addTxn({ kind: "expense", date: "2026-11-02", amount: 77, currency: "ILS", categoryId: "c-food", note: "Falafel" });
    await sync.connectService();
    await sync.unlock(PASS);

    await freshDevice();
    signedIn();
    await lock.setUp("1357");
    const acts = await import("../src/finance/state/actions.ts");
    expect(acts.hasExamples(store.getState())).toBe(true);
    acts.addCategory({ name: "Piano", kind: "expense", emoji: "🎹" });
    await sync.connectService();
    await sync.unlock(PASS);
    expect(notes()).toContain("Falafel");
    expect(acts.hasExamples(store.getState())).toBe(false);
    expect(store.getState().categories.some((c) => c.name === "Piano")).toBe(true); // mine, made before connecting
  });

  it("drops a GitHub gist connection, and the token a moved one kept", async () => {
    signedIn();
    const old = { token: "ghp_secret", gistId: "g1", key: "a2V5", salt: "c2FsdA==", iter: 600000 } as never;
    await lock.setUp("2468", { sync: old });
    expect(lock.syncCfg()).toBeNull();

    await freshDevice();
    signedIn();
    const moved = { token: "", key: "a2V5", salt: "c2FsdA==", iter: 600000, via: "hub", old: { token: "ghp_secret", gistId: "g1" } } as never;
    await lock.setUp("2468", { sync: moved });
    await store.saved();
    expect(lock.syncCfg()).toEqual({ key: "a2V5", salt: "c2FsdA==", iter: 600000, via: "hub" });
    lock.lock();
    await lock.unlock("2468");
    expect(JSON.stringify(lock.syncCfg())).not.toContain("ghp_secret");
  });

  it("a new passphrase that couldn't be written changes nothing here or there, and one that was opens the data", async () => {
    signedIn();
    await lock.setUp("2468");
    act.addTxn({ kind: "expense", date: "2026-11-02", amount: 77, currency: "ILS", categoryId: "c-food", note: "Falafel" });
    await sync.connectService();
    await sync.unlock(PASS);
    const before = { body: svc.body, cfg: JSON.stringify(lock.syncCfg()) };
    const NEW = "a brand new passphrase";
    // another device writes in between: refused
    svc.race = async () => { svc.ver++; };
    await expect(sync.changePassphrase(NEW)).rejects.toThrow(/Another device changed Finance/);
    expect({ body: svc.body, cfg: JSON.stringify(lock.syncCfg()) }).toEqual(before);
    // this device goes on syncing with the old one
    act.addTxn({ kind: "expense", date: "2026-11-03", amount: 12, currency: "ILS", categoryId: "c-food", note: "Coffee" });
    await sync.syncNow();
    expect(svc.body).not.toBe(before.body);

    await sync.changePassphrase(NEW);
    await freshDevice();
    signedIn();
    await lock.setUp("1357");
    await sync.connectService();
    await expect(sync.unlock(PASS)).rejects.toThrow(/doesn't open/);
    await sync.unlock(NEW);
    expect(notes()).toEqual(expect.arrayContaining(["Falafel", "Coffee"]));
  });
});
