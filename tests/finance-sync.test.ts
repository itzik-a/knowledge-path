// Finance's sync (src/finance/state/sync.ts) against a fake GitHub gist API: the hub and Finance Path share one
// encrypted file, a lock in the middle of a sync never writes, and Finance Path's connection is taken over as is.
// And against a fake sync service (hub-sync's /x/finance): the move from the gist, a device following by itself, a
// write that lost a race merging, a new device connecting there, the old gist deleted.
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
/** The sync service's /x/finance; `race`: run once on the next write, before it lands (another device's write). */
const svc = { ver: 0, body: null as string | null, puts: 0, race: null as null | (() => Promise<void>) };
const HUB = "https://hub.test";
const signedIn = () => mem.set("knowledgePath.hubSync", JSON.stringify({ url: HUB, session: "s1", id: "d1", name: "Test", active: true }));
async function hubAnswer(u: URL, init: RequestInit): Promise<Response> {
  const j = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
  if ((init.headers as Record<string, string>)?.Authorization !== "Bearer s1") return j({ error: "sign in first" }, 401);
  if (u.pathname !== "/x/finance") return j({ error: "not found" }, 404);
  if ((init.method ?? "GET") === "GET") {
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
  if (m === "DELETE") { gh.gists.delete(id); return new Response(null, { status: 204 }); }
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
  svc.ver = 0; svc.body = null; svc.puts = 0; svc.race = null;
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
    expect(sync.hasRemote()).toBe(true);
    await financePathEdits((s) => { s.txns.push({ id: "fp2", kind: "income", date: "2026-11-21", amount: 5, currency: "ILS", categoryId: "c-salary", updatedAt: Date.now() + 1000 }); });
    await sync.syncNow(true);
    expect(store.getState().txns.some((t) => t.id === "fp2")).toBe(true);
  });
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
  it("moves from the gist; another device follows by itself; then the gist can go", async () => {
    signedIn();
    await lock.setUp("2468");
    await sync.probe("ghp_test");
    await sync.unlock(PASS);
    act.addTxn({ kind: "expense", date: "2026-11-02", amount: 77, currency: "ILS", categoryId: "c-food", note: "Falafel" });
    await sync.syncNow(true);
    expect(sync.syncsVia()).toBe("gist");

    await sync.moveToService();
    expect(sync.syncsVia()).toBe("hub");
    expect(svc.body).toContain('"app":"finance-path"');
    expect(svc.body).not.toContain("Falafel");
    expect(lock.syncCfg()?.token).toBe("");
    expect(sync.oldGist()?.gistId).toBeTruthy();

    // a second device, still on the gist, signed in to the service
    await freshDevice();
    signedIn();
    await lock.setUp("1357");
    await sync.probe("ghp_test");
    await sync.unlock(PASS);
    expect(sync.syncsVia()).toBe("hub");
    expect(notes()).toContain("Falafel");
    act.addTxn({ kind: "expense", date: "2026-11-03", amount: 12, currency: "ILS", categoryId: "c-food", note: "Coffee" });
    await sync.syncNow(true);
    expect(svc.ver).toBeGreaterThanOrEqual(2);

    await sync.deleteOldGist();
    expect(gh.gists.size).toBe(0);
    expect(sync.oldGist()).toBeNull();
  });

  it("merges when another device wrote between this one's read and its write", async () => {
    signedIn();
    await lock.setUp("2468");
    expect(await sync.connectService()).toEqual({ found: false });
    await sync.unlock(PASS);
    act.addTxn({ kind: "expense", date: "2026-11-02", amount: 77, currency: "ILS", categoryId: "c-food", note: "Mine" });
    svc.race = () => serviceEdits("Theirs");
    await sync.syncNow(true);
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

  it("a device on a deleted gist, not signed in to the service, says so and makes no new gist", async () => {
    await lock.setUp("2468");
    await sync.probe("ghp_test");
    await sync.unlock(PASS);
    gh.gists.clear();
    await sync.syncNow(true);
    expect(gh.gists.size).toBe(0);
    expect(lock.syncCfg()?.gistId).toBeTruthy();
  });

  it("a device with only the examples takes the synced data as it is, without them", async () => {
    await lock.setUp("2468");
    act.removeExamples();
    act.addTxn({ kind: "expense", date: "2026-11-02", amount: 77, currency: "ILS", categoryId: "c-food", note: "Falafel" });
    await sync.probe("ghp_test");
    await sync.unlock(PASS);

    await freshDevice();
    signedIn();
    await lock.setUp("1357");
    const acts = await import("../src/finance/state/actions.ts");
    expect(acts.hasExamples(store.getState())).toBe(true);
    await sync.probe("ghp_test");
    await sync.unlock(PASS);
    expect(notes()).toContain("Falafel");
    expect(acts.hasExamples(store.getState())).toBe(false);
    expect(gistText()).toBeTruthy();
  });

  it("won't move over Finance data the passphrase doesn't open, unless told to replace it", async () => {
    // data started on the service with another passphrase (the examples, from "Sync through the sync service")
    signedIn();
    await lock.setUp("1111");
    await sync.connectService();
    await sync.unlock("another passphrase here");
    const mock = svc.body;

    await freshDevice();
    signedIn();
    await lock.setUp("2468");
    act.removeExamples();
    act.addTxn({ kind: "expense", date: "2026-11-02", amount: 77, currency: "ILS", categoryId: "c-food", note: "Real" });
    await sync.probe("ghp_test");
    await sync.unlock(PASS);
    await expect(sync.moveToService()).rejects.toBeInstanceOf(sync.ServiceHasOther);
    expect(svc.body).toBe(mock);
    expect(sync.syncsVia()).toBe("gist");
    await sync.moveToService(true);
    expect(sync.syncsVia()).toBe("hub");
    const c = await import("../src/finance/lib/crypto.ts");
    const env = c.readEnvelope(svc.body!)!;
    const { key } = await c.deriveKey(PASS, env.salt, env.iter);
    expect(await c.decrypt(key, env)).toContain("Real");
  });
});
