/* The sync service's client (src/state/hubsync.ts): wrapping the vault key with a new passphrase says when it couldn't,
   and the live connection is one at a time. With the storage and the service stood in. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { newMaster, unwrapMaster, wrapMaster } from "../shared/sealed.ts";

const h = vi.hoisted(() => ({ cfg: null as null | object, meta: new Map<string, unknown>(), wrapped: null as string | null, puts: 0, offline: false, ticket: null as null | Promise<void>, sockets: [] as FakeSocket[] }));
vi.mock("../src/state/db", () => ({ getMeta: async (k: string) => h.meta.get(k), setMeta: async (k: string, v: unknown) => void h.meta.set(k, v) }));
vi.mock("../src/lib/passphrase", () => ({ getPassphrase: () => null }));
vi.mock("../src/lib/secrets", () => ({ getSecret: () => JSON.stringify(h.cfg), setSecret: async () => {} }));

class FakeSocket {
  static OPEN = 1;
  readyState = 1;
  closed = false;
  sent: string[] = [];
  onopen?: () => void; onclose?: (e: { code: number }) => void; onmessage?: (e: { data: string }) => void;
  constructor() { h.sockets.push(this); }
  send(t: string) { this.sent.push(t); }
  close() { this.closed = true; setTimeout(() => this.onclose?.({ code: 1000 }), 0); }
}
const doc = { visibilityState: "visible", addEventListener: () => {}, removeEventListener: () => {} };
const SIGNED_IN = { url: "https://hub.test", session: "s", id: "d1", name: "Mac", active: true };
let hub: typeof import("../src/state/hubsync");
beforeEach(async () => {
  vi.resetModules();
  Object.assign(h, { cfg: SIGNED_IN, wrapped: null, puts: 0, offline: false, ticket: null, sockets: [] });
  h.meta.clear();
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", { setTimeout, clearTimeout, setInterval, clearInterval });
  vi.stubGlobal("WebSocket", FakeSocket);
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (h.offline) throw new TypeError("Failed to fetch");
    const path = new URL(url).pathname;
    if (path === "/v/ticket") { await h.ticket; return new Response(JSON.stringify({ ticket: "t" })); }
    if (path === "/v/keys" && init?.method === "PUT") { h.wrapped = JSON.parse(String(init.body)).wrapped; h.puts++; return new Response("{}"); }
    if (path === "/v/keys") return new Response(JSON.stringify({ wrapped: h.wrapped }));
    return new Response("{}", { status: 404 });
  });
  hub = await import("../src/state/hubsync");
});

describe("the vault key and a new passphrase", () => {
  it("is wrapped with the new one, which then opens it", async () => {
    const m = newMaster();
    h.wrapped = await wrapMaster(m, "old one");
    await hub.rewrapVaultKey("old one", "new one");
    expect(await unwrapMaster(h.wrapped, "new one")).toEqual(m);
    expect(await unwrapMaster(h.wrapped, "old one")).toBeNull();
  });
  it("says so when it can't be: offline, signed out, or changed on another device", async () => {
    h.wrapped = await wrapMaster(newMaster(), "old one");
    h.offline = true;
    await expect(hub.rewrapVaultKey("old one", "new one")).rejects.toThrow();
    h.offline = false;
    await expect(hub.rewrapVaultKey("not it", "new one")).rejects.toThrow(/changed on another device/);
    await hub.setHubConfig({ ...SIGNED_IN, session: "" });
    await expect(hub.rewrapVaultKey("old one", "new one")).rejects.toThrow(/signed out/);
    expect(h.puts).toBe(0);
  });
  it("is done already when the new one opens it, and there's nothing to do off the service", async () => {
    h.wrapped = await wrapMaster(newMaster(), "new one");
    await hub.rewrapVaultKey("old one", "new one");
    await hub.setHubConfig(null);
    await hub.rewrapVaultKey("old one", "new one");
    expect(h.puts).toBe(0);
  });
});

describe("the live connection", () => {
  const settle = () => new Promise((r) => setTimeout(r, 20));
  const open = () => h.sockets.filter((s) => !s.closed).length;
  it("is one, however many times it's started while the first is on its way", async () => {
    let go!: () => void;
    h.ticket = new Promise((r) => { go = r; });
    void hub.startLive(); void hub.startLive(); void hub.startLive();
    go(); await settle();
    expect(h.sockets).toHaveLength(1);
  });
  it("isn't opened after a stop, and a start right after a stop opens one that stays", async () => {
    let go!: () => void;
    h.ticket = new Promise((r) => { go = r; });
    void hub.startLive(); hub.stopLive();
    go(); await settle();
    expect(h.sockets).toHaveLength(0);
    await hub.startLive(); hub.stopLive(); await hub.startLive();
    await settle(); // the first one's close comes in late
    await hub.startLive();
    expect([h.sockets.length, open()]).toEqual([2, 1]);
    hub.stopLive();
    expect(open()).toBe(0);
  });
  it("is opened again when it died without closing: no answer to a ping by the next one", async () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal("window", { setTimeout, clearTimeout, setInterval, clearInterval });
      await hub.startLive();
      const [first] = h.sockets;
      await vi.advanceTimersByTimeAsync(50_000);
      first.onmessage!({ data: '{"type":"pong"}' });
      await vi.advanceTimersByTimeAsync(50_000);
      expect([first.sent, h.sockets.length]).toEqual([["ping", "ping"], 1]);
      await vi.advanceTimersByTimeAsync(50_000); // no answer to the second
      expect([h.sockets.length, open(), first.closed]).toEqual([2, 1, true]);
      hub.stopLive();
    } finally { vi.useRealTimers(); }
  });
});
