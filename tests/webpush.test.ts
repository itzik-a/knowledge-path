import { createECDH } from "node:crypto";
import { describe, expect, it } from "vitest";
import { encrypt } from "web-push";
// @ts-expect-error: no types; the reference implementation web-push itself uses
import ece from "http_ece";
import { MAX_PAYLOAD, b64url, fromB64url, openPush, pushPayload, readPayload, sealPush } from "../shared/webpush.ts";

/** A browser's side: a P-256 key pair and an auth secret, like a PushSubscription. */
async function receiver() {
  const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair;
  const p256dh = b64url(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)));
  const auth = b64url(crypto.getRandomValues(new Uint8Array(16)));
  const d = (await crypto.subtle.exportKey("jwk", pair.privateKey)).d!;
  return { privateKey: pair.privateKey, p256dh, auth, d };
}

const text = (b: Uint8Array) => new TextDecoder().decode(b);

describe("sealPush", () => {
  it("opens again with the receiver's key", async () => {
    const r = await receiver();
    const sealed = await sealPush("Meditation · not done yet today", r);
    expect(text(await openPush(sealed, r))).toBe("Meditation · not done yet today");
  });

  it("writes the aes128gcm header: salt, record size 4096, the sender's 65-byte key", async () => {
    const r = await receiver();
    const salt = new Uint8Array(16).fill(7);
    const sealed = await sealPush("x", r, { salt });
    expect([...sealed.subarray(0, 16)]).toEqual([...salt]);
    expect(new DataView(sealed.buffer, sealed.byteOffset).getUint32(16)).toBe(4096);
    expect(sealed[20]).toBe(65);
    expect(sealed[21]).toBe(4); // an uncompressed point
    expect(sealed.length).toBe(86 + 1 + 1 + 16); // header, the byte, the delimiter, the tag
  });

  it("is different every time (fresh salt and key pair)", async () => {
    const r = await receiver();
    const a = await sealPush("same", r), b = await sealPush("same", r);
    expect(b64url(a)).not.toBe(b64url(b));
  });

  it("is opened by the reference implementation (http_ece, what web-push uses)", async () => {
    const r = await receiver();
    const node = createECDH("prime256v1");
    node.setPrivateKey(Buffer.from(r.d, "base64url"));
    expect(node.getPublicKey("base64url")).toBe(r.p256dh);
    const msg = "12 cards to review · בדיקה ✓";
    const sealed = await sealPush(msg, r);
    const plain: Buffer = ece.decrypt(Buffer.from(sealed), { version: "aes128gcm", privateKey: node, authSecret: r.auth });
    expect(plain.toString("utf8")).toBe(msg);
  });

  it("opens what web-push seals", async () => {
    const r = await receiver();
    const out = encrypt(r.p256dh, r.auth, "16 h fast reached", "aes128gcm");
    expect(text(await openPush(new Uint8Array(out.cipherText), r))).toBe("16 h fast reached");
  });

  it("refuses a payload too big for one record, and bad keys", async () => {
    const r = await receiver();
    await expect(sealPush("x".repeat(MAX_PAYLOAD + 1), r)).rejects.toThrow(/at most/);
    const sealed = await sealPush("x".repeat(MAX_PAYLOAD), r);
    expect(sealed.length).toBe(4096);
    await expect(sealPush("x", { p256dh: b64url(new Uint8Array(33)), auth: r.auth })).rejects.toThrow(/P-256/);
    await expect(sealPush("x", { p256dh: r.p256dh, auth: b64url(new Uint8Array(8)) })).rejects.toThrow(/16 bytes/);
  });

  it("a wrong key can't open it", async () => {
    const r = await receiver(), other = await receiver();
    const sealed = await sealPush("secret", r);
    await expect(openPush(sealed, { ...other, p256dh: r.p256dh, auth: r.auth })).rejects.toThrow();
  });
});

describe("base64url", () => {
  it("round-trips without padding", () => {
    for (const n of [0, 1, 2, 3, 16, 65, 1000]) {
      const b = crypto.getRandomValues(new Uint8Array(n));
      const s = b64url(b);
      expect(s).not.toMatch(/[+/=]/);
      expect([...fromB64url(s)]).toEqual([...b]);
    }
  });
});

describe("the payload", () => {
  it("is Declarative Web Push JSON, read back the same", () => {
    const p = pushPayload({ title: "Flashcards", body: "12 cards to review", navigate: "https://itzik-a.github.io/knowledge-path/#review", tag: "c.x", badge: 12 });
    const j = JSON.parse(p);
    expect(j.web_push).toBe(8030);
    expect(j.notification).toMatchObject({ title: "Flashcards", body: "12 cards to review", navigate: "https://itzik-a.github.io/knowledge-path/#review", tag: "c.x", app_badge: "12", dir: "auto" });
    expect(readPayload(p)).toEqual({ title: "Flashcards", body: "12 cards to review", navigate: "https://itzik-a.github.io/knowledge-path/#review", tag: "c.x", badge: 12 });
  });
  it("leaves out what isn't there, and rejects junk", () => {
    expect(JSON.parse(pushPayload({ title: "T", navigate: "https://a/" })).notification).toEqual({ title: "T", navigate: "https://a/", dir: "auto" });
    expect(readPayload("nope")).toBeNull();
    expect(readPayload(JSON.stringify({ notification: { title: "no navigate" } }))).toBeNull();
  });
});
