/* The Mac app keeps its secrets and passphrase in the macOS Keychain (src/lib/secrets.ts, src/lib/passphrase.ts,
   lib.rs keychain_get / keychain_set), because its WebKit window can't keep a CryptoKey in IndexedDB. With a stand-in
   Keychain, localStorage and IndexedDB. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  chain: new Map<string, string>(),
  hasChain: true,
  meta: new Map<string, unknown>(),
  ls: new Map<string, string>(),
}));

vi.mock("../src/lib/native", () => ({
  keychainRead: async (name: string) => (h.hasChain ? { value: h.chain.get(name) ?? null } : null),
  keychainWrite: async (name: string, value: string | null) => {
    if (!h.hasChain) return false;
    if (value == null) h.chain.delete(name); else h.chain.set(name, value);
    return true;
  },
}));
vi.mock("../src/state/db", () => ({
  getMeta: async (k: string) => h.meta.get(k),
  setMeta: async (k: string, v: unknown) => {
    // the Mac app's WebKit: a CryptoKey can't be stored
    if (v && typeof v === "object" && Object.values(v).some((x) => x instanceof CryptoKey)) throw new DOMException("The object can not be cloned.", "DataCloneError");
    h.meta.set(k, v);
  },
}));

globalThis.localStorage = {
  getItem: (k: string) => h.ls.get(k) ?? null,
  setItem: (k: string, v: string) => void h.ls.set(k, v),
  removeItem: (k: string) => void h.ls.delete(k),
  clear: () => h.ls.clear(),
  key: (i: number) => [...h.ls.keys()][i] ?? null,
  get length() { return h.ls.size; },
} as Storage;
// IndexedDB "exists", so the browser path would be tried without a Keychain
(globalThis as { indexedDB?: unknown }).indexedDB ??= {};

const start = async () => {
  vi.resetModules();
  const secrets = await import("../src/lib/secrets");
  const pass = await import("../src/lib/passphrase");
  await secrets.loadSecrets();
  await pass.loadPassphrase();
  return { ...secrets, ...pass };
};

describe("the Mac app's Keychain", () => {
  beforeEach(() => { h.chain.clear(); h.meta.clear(); h.ls.clear(); h.hasChain = true; });

  it("moves plain secrets and the passphrase out of localStorage into the Keychain", async () => {
    h.ls.set("knowledgePath.watchGist", '{"token":"ghp_x"}');
    h.ls.set("knowledgePath.claudeKey", "sk-ant-x");
    h.ls.set("knowledgePath.passphrase", "correct horse");
    h.ls.set("knowledgePath.theme", "dark"); // not a secret: stays
    const a = await start();
    expect(a.secretsWhere()).toBe("keychain");
    expect(a.getSecret("knowledgePath.watchGist")).toBe('{"token":"ghp_x"}');
    expect(JSON.parse(h.chain.get("secrets")!)).toEqual({ "knowledgePath.watchGist": '{"token":"ghp_x"}', "knowledgePath.claudeKey": "sk-ant-x" });
    expect(h.chain.get("passphrase")).toBe("correct horse");
    expect([...h.ls.keys()]).toEqual(["knowledgePath.theme"]);
    expect(a.getPassphrase()).toBeTruthy();
  });

  it("opens them again after a restart, and keeps changes in the Keychain", async () => {
    h.ls.set("knowledgePath.passphrase", "correct horse");
    await start();
    const b = await start();
    expect(b.getPassphrase()).toBeTruthy();
    await b.setSecret("knowledgePath.hubSync", '{"session":"s"}');
    expect(JSON.parse(h.chain.get("secrets")!)["knowledgePath.hubSync"]).toBe('{"session":"s"}');
    expect(h.ls.has("knowledgePath.hubSync")).toBe(false);
    await b.savePassphrase("new one");
    expect(h.chain.get("passphrase")).toBe("new one");
    await b.savePassphrase(null);
    expect(h.chain.has("passphrase")).toBe(false);
    expect(h.ls.has("knowledgePath.passphrase")).toBe(false);
  });

  it("drops a leftover plain passphrase when the Keychain has one", async () => {
    h.chain.set("passphrase", "the real one");
    h.ls.set("knowledgePath.passphrase", "an old one");
    await start();
    expect(h.chain.get("passphrase")).toBe("the real one");
    expect(h.ls.has("knowledgePath.passphrase")).toBe(false);
  });

  it("without a Keychain (a browser, an older app) keeps the old ways", async () => {
    h.hasChain = false;
    h.ls.set("knowledgePath.passphrase", "correct horse");
    const a = await start();
    expect(a.secretsWhere()).not.toBe("keychain");
    expect(a.getPassphrase()).toBeTruthy();
    expect(h.ls.get("knowledgePath.passphrase")).toBe("correct horse"); // IndexedDB refused the keys here
  });
});
