/* "To Language Path" (Language Path's PLAN.md §7h M8): the word drawer adds a sealed word to /x/lp-inbox. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const box: { ver: number; body: string | null; beat: boolean } = { ver: 0, body: null, beat: false };
vi.mock("../src/state/hubsync", () => {
  class HubError extends Error { status: number; constructor(m: string, s: number) { super(m); this.status = s; } }
  return {
    HubError,
    hubActive: () => true,
    signedIn: () => true,
    extraGet: async () => ({ ver: box.ver, at: 1, body: box.body }),
    extraPut: async (_n: string, body: string, base: number) => {
      if (box.beat) { box.beat = false; box.ver++; throw new HubError("conflict", 409); }
      if (base !== box.ver) throw new HubError("conflict", 409);
      box.ver++; box.body = body; return { ver: box.ver, at: 2 };
    },
  };
});
const { canSendToLp, LpInboxOff, sendToLp } = await import("../src/lib/lpInbox");

const KEY = async () => {
  const k = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const j = await crypto.subtle.exportKey("jwk", k.publicKey);
  return { kty: "EC", crv: "P-256", x: j.x, y: j.y };
};

describe("To Language Path", () => {
  beforeEach(() => { box.ver = 0; box.body = null; box.beat = false; });

  it("shows only for Language Path's languages", () => {
    expect(canSendToLp("pl")).toBe(true);
    expect(canSendToLp("pt-PT")).toBe(true);
    expect(canSendToLp("en")).toBe(false);
  });

  it("says to turn the inbox on when Language Path hasn't", async () => {
    await expect(sendToLp({ word: "kot", lang: "pl", sentence: "", gloss: "", book: "" })).rejects.toBeInstanceOf(LpInboxOff);
  });

  it("adds a sealed word, reading again after a conflict", async () => {
    const key = await KEY();
    box.body = JSON.stringify({ v: 1, key, items: [] }); box.ver = 3; box.beat = true;
    await sendToLp({ word: "kotem", lang: "pl", sentence: "Mieszkam z kotem.", gloss: "cat", book: "B" });
    const b = JSON.parse(box.body!);
    expect(b.key).toEqual(key);
    expect(b.items).toHaveLength(1);
    expect(box.body).not.toContain("kotem");
  });
});
