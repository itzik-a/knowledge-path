/* The vault key where WebKit can't keep a CryptoKey in IndexedDB (the Mac app's window: "The object can not be
   cloned"): src/state/hubsync.ts keeps the keys in memory, and a start makes them again from the wrapped key and the
   passphrase. With the storage and the service stood in. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  meta: new Map<string, unknown>(),
  wrapped: null as string | null,
  pass: "correct horse" as string | null,
  secrets: new Map<string, string>(),
  webkit: true, // like the Mac app: storing a CryptoKey throws
}));

vi.mock("../src/state/db", () => ({
  getMeta: async (k: string) => h.meta.get(k),
  setMeta: async (k: string, v: unknown) => {
    if (h.webkit && v && typeof v === "object" && Object.values(v).some((x) => x instanceof CryptoKey)) {
      throw new DOMException("The object can not be cloned.", "DataCloneError");
    }
    h.meta.set(k, v);
  },
}));
vi.mock("../src/lib/passphrase", () => ({ getPassphrase: () => h.pass }));
vi.mock("../src/lib/secrets", () => ({ getSecret: (n: string) => h.secrets.get(n) ?? null, setSecret: async (n: string, v: string | null) => { if (v == null) h.secrets.delete(n); else h.secrets.set(n, v); } }));

globalThis.fetch = (async (url: string, init?: RequestInit) => {
  const path = new URL(url).pathname;
  if (path === "/v/keys" && init?.method === "PUT") { h.wrapped = JSON.parse(String(init.body)).wrapped; return new Response("{}"); }
  if (path === "/v/keys") return new Response(JSON.stringify({ wrapped: h.wrapped }));
  return new Response("{}", { status: 404 });
}) as typeof fetch;

const fresh = async () => { vi.resetModules(); return import("../src/state/hubsync"); };

describe("the vault key where IndexedDB can't keep CryptoKeys", () => {
  beforeEach(() => { h.meta.clear(); h.secrets.clear(); h.wrapped = null; h.pass = "correct horse"; h.webkit = true; });

  it("makes the key without failing, and a new start opens it again from the passphrase", async () => {
    const a = await fresh();
    await a.createVaultKey();
    const before = a.vaultKeys();
    expect(before).toBeTruthy();
    expect(h.meta.get("vaultKeys")).toBeNull();
    expect(typeof h.meta.get("vaultWrapped")).toBe("string");

    const b = await fresh(); // the app started again
    expect(b.vaultKeys()).toBeNull();
    await b.loadVaultKeys();
    const after = b.vaultKeys()!;
    expect(after).toBeTruthy();
    // the same key: an id made before opens the same after
    const data = new TextEncoder().encode("Notes/A.md");
    const sig = async (k: CryptoKey) => new Uint8Array(await crypto.subtle.sign("HMAC", k, data)).join();
    expect(await sig(after.ids)).toBe(await sig(before!.ids));
  });

  it("opens nothing without the passphrase, or with a wrong one", async () => {
    const a = await fresh();
    await a.createVaultKey();
    h.pass = null;
    const b = await fresh();
    await b.loadVaultKeys();
    expect(b.vaultKeys()).toBeNull();
    h.pass = "wrong";
    const c = await fresh();
    await c.loadVaultKeys();
    expect(c.vaultKeys()).toBeNull();
  });

  it("with the PIN lock on, opens the vault without the passphrase from its copy with the other secrets, until it's off", async () => {
    const a = await fresh();
    await a.createVaultKey();
    const sig = async (k: CryptoKey) => new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode("Notes/A.md"))).join();
    const before = await sig(a.vaultKeys()!.ids);
    await a.keepVaultKeyCopy("correct horse");
    h.pass = null; // the notes are locked
    const b = await fresh();
    await b.loadVaultKeys();
    expect(await sig(b.vaultKeys()!.ids)).toBe(before);
    await b.dropVaultKeyCopy();
    const c = await fresh();
    await c.loadVaultKeys();
    expect(c.vaultKeys()).toBeNull();
    expect(h.secrets.size).toBe(0);
    // where the browser keeps the keys themselves there's no copy
    h.webkit = false; h.pass = "correct horse";
    const d = await fresh();
    await d.createVaultKey();
    await d.keepVaultKeyCopy("correct horse");
    expect(h.secrets.size).toBe(0);
  });

  it("keeps the keys themselves where the browser can", async () => {
    h.webkit = false;
    const a = await fresh();
    await a.createVaultKey();
    expect((h.meta.get("vaultKeys") as { enc: CryptoKey }).enc).toBeInstanceOf(CryptoKey);
  });

  it("tells a move that only made its key from a vault in use", async () => {
    const a = await fresh();
    expect(await a.serviceVault()).toBe("none");
    await a.createVaultKey();
    globalThis.fetch = ((orig) => (async (url: string, init?: RequestInit) =>
      new URL(url).pathname === "/v/changes" ? new Response(JSON.stringify({ seq: 0, changes: [], more: false })) : orig(url, init)))(globalThis.fetch) as typeof fetch;
    expect(await a.serviceVault()).toBe("started");
  });
});
