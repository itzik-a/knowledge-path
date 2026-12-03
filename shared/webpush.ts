/* Web Push payload encryption (RFC 8291: "aes128gcm", the RFC 8188 content coding), with WebCrypto only: no DOM or
   Node APIs beyond `crypto.subtle`, so it runs in the browser, a service worker and Vitest. The app seals each
   reminder on the device, for the device it's going to (its subscription's `p256dh` and `auth`), so the push Worker
   and the push services only ever pass sealed bytes along (PLAN.md §17).

   Written to be copied as is into the other apps (Piano Path, Language Path), like the template's shared files.

   The sealed body: salt (16) · record size (4, big-endian) · key id length (1) · the sender's public key (65) ·
   AES-128-GCM of the payload plus the last-record delimiter 0x02. One record: the payload must fit in it. */

/** A subscription's keys, as `PushSubscription.toJSON().keys` gives them (base64url). */
export interface PushKeys { p256dh: string; auth: string }

/** Push services take 4096 bytes of body; the header (86), the GCM tag (16) and the delimiter (1) leave this much. */
export const MAX_PAYLOAD = 4096 - 86 - 16 - 1;
const RECORD_SIZE = 4096;

const enc = new TextEncoder();
/** Bytes backed by a plain ArrayBuffer (what WebCrypto takes). */
type Bytes = Uint8Array<ArrayBuffer>;
const own = (b: Uint8Array): Bytes => new Uint8Array(b);

export function b64url(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromB64url(s: string): Bytes {
  const t = s.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(t + "=".repeat((4 - (t.length % 4)) % 4)), (c) => c.charCodeAt(0));
}

function concat(...parts: Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

/** HKDF-SHA-256 (extract and expand) to `bytes` bytes. */
async function hkdf(salt: Bytes, ikm: Bytes, info: Bytes, bytes: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, bytes * 8));
}

/** The content key and nonce, from the shared secret (RFC 8291 §3.3, RFC 8188 §2.2). */
async function keysFor(ecdh: Bytes, auth: Bytes, ua: Bytes, as: Bytes, salt: Bytes) {
  const ikm = await hkdf(auth, ecdh, concat(enc.encode("WebPush: info\0"), ua, as), 32);
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  return { key: await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt", "decrypt"]), nonce };
}

const P256 = { name: "ECDH", namedCurve: "P-256" } as const;

function checkKeys(keys: PushKeys): { ua: Bytes; auth: Bytes } {
  let ua: Bytes, auth: Bytes;
  try { ua = fromB64url(keys.p256dh); auth = fromB64url(keys.auth); } catch { throw new Error("The subscription's keys aren't base64url"); }
  if (ua.length !== 65 || ua[0] !== 4) throw new Error("p256dh isn't a P-256 public key");
  if (auth.length !== 16) throw new Error("auth isn't 16 bytes");
  return { ua, auth };
}

/** Seal a payload for one subscription. `salt` and `local` (the sender's key pair) are for tests: by default each
    seal gets a fresh random salt and a fresh key pair, as the RFC requires. */
export async function sealPush(payload: string | Uint8Array, keys: PushKeys, opts: { salt?: Uint8Array; local?: CryptoKeyPair } = {}): Promise<Uint8Array> {
  const data = typeof payload === "string" ? enc.encode(payload) : own(payload);
  if (data.length > MAX_PAYLOAD) throw new Error(`The payload is ${data.length} bytes; at most ${MAX_PAYLOAD} fit`);
  const { ua, auth } = checkKeys(keys);
  const local = opts.local ?? (await crypto.subtle.generateKey(P256, true, ["deriveBits"]) as CryptoKeyPair);
  const as = new Uint8Array(await crypto.subtle.exportKey("raw", local.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", ua, P256, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, local.privateKey, 256));
  const salt = opts.salt ? own(opts.salt) : crypto.getRandomValues(new Uint8Array(16));
  const { key, nonce } = await keysFor(ecdh, auth, ua, as, salt);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, concat(data, new Uint8Array([2]))));
  const head = new Uint8Array(21);
  head.set(salt, 0);
  new DataView(head.buffer).setUint32(16, RECORD_SIZE);
  head[20] = as.length;
  return concat(head, as, sealed);
}

/** Open a sealed body with the receiver's private key (what a browser does; here for tests and checks). */
export async function openPush(sealed: Uint8Array, receiver: { privateKey: CryptoKey } & PushKeys): Promise<Uint8Array> {
  const { ua, auth } = checkKeys(receiver);
  const body = own(sealed);
  if (body.length < 21) throw new Error("Too short");
  const salt = body.subarray(0, 16);
  const idLen = body[20];
  const as = body.subarray(21, 21 + idLen);
  const asKey = await crypto.subtle.importKey("raw", as, P256, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: asKey }, receiver.privateKey, 256));
  const { key, nonce } = await keysFor(ecdh, auth, ua, own(as), own(salt));
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, key, body.subarray(21 + idLen)));
  let end = plain.length - 1;
  while (end >= 0 && plain[end] === 0) end--; // padding
  if (end < 0 || plain[end] !== 2) throw new Error("No last-record delimiter");
  return plain.subarray(0, end);
}

// ── What a reminder says ──────────────────────────────────────

/** A notification as the app writes it. `navigate` is the full address a tap opens (the app at a route). */
export interface PushNote {
  title: string;
  body?: string;
  navigate: string;
  /** a repeat with the same tag replaces the one before */
  tag?: string;
  /** the number on the app's icon; absent leaves it as it is, 0 clears it */
  badge?: number;
}

/** The payload, in Safari's Declarative Web Push format (iOS and macOS 18.4+ show it even when the service worker
    doesn't run); the service worker reads the same JSON for Chrome and Firefox. */
export function pushPayload(n: PushNote): string {
  const notification: Record<string, unknown> = { title: n.title, navigate: n.navigate, dir: "auto" };
  if (n.body) notification.body = n.body;
  if (n.tag) notification.tag = n.tag;
  if (n.badge != null) notification.app_badge = String(Math.max(0, Math.round(n.badge)));
  return JSON.stringify({ web_push: 8030, notification });
}

/** Read a payload back (the service worker, and tests). */
export function readPayload(text: string): PushNote | null {
  try {
    const n = (JSON.parse(text) as { notification?: Record<string, unknown> }).notification;
    if (!n || typeof n.title !== "string" || typeof n.navigate !== "string") return null;
    const badge = n.app_badge != null ? Number(n.app_badge) : undefined;
    return {
      title: n.title, navigate: n.navigate,
      ...(typeof n.body === "string" ? { body: n.body } : {}),
      ...(typeof n.tag === "string" ? { tag: n.tag } : {}),
      ...(badge != null && Number.isFinite(badge) ? { badge } : {}),
    };
  } catch { return null; }
}
