/* What the app takes for "signed out" of the sync service, and what for a wrong code (src/state/hubsync.ts, PLAN.md §55,
   finding 14). */
import { beforeEach, describe, expect, it, vi } from "vitest";

const noop = () => {};
const mem = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, String(v)); }, removeItem: (k: string) => { mem.delete(k); } });
vi.stubGlobal("window", { setTimeout, clearTimeout, addEventListener: noop, removeEventListener: noop, matchMedia: () => ({ matches: false }) });
vi.stubGlobal("document", { addEventListener: noop, removeEventListener: noop, visibilityState: "visible" });
let answer: () => Response = () => new Response("{}");
vi.stubGlobal("fetch", async () => answer());
const says = (status: number, error: string) => () => new Response(JSON.stringify({ error }), { status });

let hub: typeof import("../src/state/hubsync.ts");
beforeEach(async () => {
  vi.resetModules();
  mem.clear();
  mem.set("knowledgePath.hubSync", JSON.stringify({ url: "https://hub.test", session: "s1", id: "d1", name: "Test", active: true }));
  hub = await import("../src/state/hubsync.ts");
});

describe("rolling the vault back", () => {
  it("a wrong setup code is told, and the device stays signed in", async () => {
    for (const status of [401, 403]) { // the service until 2026-12-25, and since
      answer = says(status, "that setup code isn't right");
      await expect(hub.rollBackTo(1, "XXXX")).rejects.toThrow("that setup code isn't right");
      expect(hub.signedIn()).toBe(true);
    }
  });
  it("so is any other refusal", async () => {
    for (const status of [400, 429]) {
      answer = says(status, "no");
      await expect(hub.rollBackTo(1, "XXXX")).rejects.toThrow("no");
    }
  });
  it("the service restarting (no answer, or an error of its own) is it working", async () => {
    answer = () => { throw new TypeError("Failed to fetch"); };
    await hub.rollBackTo(1, "XXXX");
    answer = says(500, "something went wrong");
    await hub.rollBackTo(1, "XXXX");
  });
});

it("a passkey that couldn't be checked doesn't sign the device out; an ended session does", async () => {
  answer = says(401, "the passkey was made for another page");
  await expect(hub.hubApi()("POST", "/auth/register/finish", {})).rejects.toThrow("another page");
  expect(hub.signedIn()).toBe(true);
  answer = says(401, "signed out: sign in again");
  await expect(hub.hubApi()("GET", "/v/changes?since=0")).rejects.toThrow("signed out");
  expect(hub.signedIn()).toBe(false);
});
