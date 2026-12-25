/* The PIN lock for locked notes (PLAN.md §58), per device and off until it's turned on: what's kept, and the crypto. What
   it does to the notes is src/state/privacy.ts; the passphrase it guards is src/lib/passphrase.ts.

   IndexedDB meta "noteLock" (`Kept`):
   - `pass`: the passphrase, AES-256-GCM with a random **lock key**;
   - `pin`: the lock key, AES-GCM with a key from the PIN (PBKDF2-SHA256, 600k) and this device's own secret;
   - `face`: the lock key again, with a key from a passkey (its PRF output) and the same secret;
   - `check`: a word sealed with the passphrase, as notes are, to tell a typed passphrase from a wrong one.
   The device's secret is 32 random bytes kept with the other secrets (src/lib/secrets.ts: sealed by a key the browser
   doesn't hand out; the Keychain in the Mac app), so the record alone, copied off the device, can't be tried against the
   million PINs. MAX_TRIES wrong PINs in a row and both ways in are deleted: the passphrase is asked for, and a new PIN.
   While locked nothing that opens a note is in memory. */
import { useSyncExternalStore } from "react";
import { decryptText, encryptText } from "../../shared/private.ts";
import { getMeta, reopen, setMeta } from "../state/db";
import { getSecret, setSecret } from "./secrets";

export const PIN_LENGTH = 6;
export const PIN_ITER = 600_000;
export const MAX_TRIES = 10;
const META = "noteLock";
const SECRET = "knowledgePath.noteLock";
/** Told to other tabs of the app: the lock was turned on, off or changed. */
const MARK = "knowledgePath.noteLockAt";
const CHECK = "knowledge-path";

interface Box { iv: string; data: string }
interface PinBox extends Box { salt: string; iter: number }
interface FaceBox extends Box { id: string; salt: string }
interface Kept { v: 1; pass: Box; check: string; pin?: PinBox; face?: FaceBox; tries: number }

/** `off`: no PIN lock here; the notes open with the device, as before it. */
export type NoteLock = "off" | "locked" | "open";

let state: NoteLock = "off";
let kept: Kept | null = null;
/** While open: the lock key, to keep a changed passphrase. */
let lockKey: CryptoKey | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const sub = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
function set(s: NoteLock) { state = s; view = look(); emit(); }

export const noteLock = () => state;
export const notesLocked = () => state === "locked";
export const useNoteLock = () => useSyncExternalStore(sub, noteLock);

/** While the notes are being locked: a sync waits for it. */
let locking: Promise<void> | null = null;
export const lockingNow = () => locking;
export function setLocking(p: Promise<void> | null) { locking = p; }

/** What the PIN pad needs to know. */
export interface LockView { pin: boolean; face: boolean; left: number }
const look = (): LockView => ({ pin: !!kept?.pin, face: !!kept?.face, left: MAX_TRIES - (kept?.tries ?? 0) });
let view: LockView = look();
export const lockView = () => view;
export const useLockView = () => useSyncExternalStore(sub, lockView);

// ── the crypto ────────────────────────────────────────────────
const b64 = (b: ArrayBuffer | Uint8Array) => { let s = ""; for (const x of b instanceof Uint8Array ? b : new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const rnd = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const AAD = new TextEncoder().encode("knowledge-path:note-lock:v1");
const aes = (raw: BufferSource) => crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);

async function box(key: CryptoKey, bytes: Uint8Array): Promise<Box> {
  const iv = rnd(12);
  return { iv: b64(iv), data: b64(await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource, additionalData: AAD }, key, bytes as BufferSource)) };
}
async function unbox(key: CryptoKey, b: Box): Promise<Uint8Array | null> {
  try { return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(b.iv), additionalData: AAD }, key, unb64(b.data))); } catch { return null; }
}
/** A key from something only I have (the PIN's bits, a passkey's output) and this device's secret. */
async function mixed(bits: BufferSource): Promise<CryptoKey> {
  const mine = getSecret(SECRET);
  if (!mine) throw new NoDeviceSecret();
  const k = await crypto.subtle.importKey("raw", unb64(mine), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return aes(await crypto.subtle.sign("HMAC", k, bits));
}
async function pinKey(pin: string, salt: string, iter: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  return mixed(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unb64(salt), iterations: iter }, base, 256));
}
async function pinBox(pin: string, raw: Uint8Array): Promise<PinBox> {
  const salt = b64(rnd(16));
  return { salt, iter: PIN_ITER, ...(await box(await pinKey(pin, salt, PIN_ITER), raw)) };
}
const passBox = async (key: CryptoKey, pass: string) => ({ pass: await box(key, new TextEncoder().encode(pass)), check: await encryptText(CHECK, pass) });

async function keep(k: Kept | null) {
  await setMeta(META, k);
  kept = k;
  view = look();
  emit();
}
const mark = () => { try { localStorage.setItem(MARK, String(Date.now())); } catch { /* private mode */ } };

export const validPin = (pin: string) => /^\d+$/.test(pin) && pin.length === PIN_LENGTH;
/** One of the first PINs anybody tries: one digit over and over, or a run. */
export const weakPin = (pin: string) => /^(\d)\1*$/.test(pin) || "01234567890".includes(pin) || "09876543210".includes(pin);

export class WrongPin extends Error {
  left: number;
  constructor(left: number) { super(left > 0 ? `Wrong PIN · ${left} ${left === 1 ? "try" : "tries"} left` : "Too many wrong PINs: type your passphrase"); this.left = left; }
}
class NoDeviceSecret extends Error { constructor() { super("This device lost its part of the PIN: type your passphrase"); } }

// ── opening ───────────────────────────────────────────────────

/** At start, before the app itself: is there a lock here? It starts locked. */
export async function loadNoteLock(): Promise<void> {
  let k: Kept | undefined;
  // storage that fails for a moment isn't "no lock" (the store tries again too, src/state/store.ts init)
  for (const wait of [200, 800, 2000, 0]) {
    try { k = await getMeta<Kept>(META); break; } catch (e) { if (!wait) throw e; reopen(); await new Promise((r) => setTimeout(r, wait)); }
  }
  kept = k?.v === 1 && k.pass ? k : null;
  lockKey = null;
  set(kept ? "locked" : "off");
}

/** The lock key opened: the passphrase it holds. The caller opens the notes, then `opened()`. */
async function passFrom(raw: Uint8Array): Promise<string> {
  const key = await aes(raw as BufferSource);
  const pass = kept && (await unbox(key, kept.pass));
  if (!pass) throw new Error("The PIN lock's record on this device is damaged: type your passphrase");
  lockKey = key;
  return new TextDecoder().decode(pass);
}

let trying: Promise<unknown> = Promise.resolve();
/** The lock key, by the PIN. A wrong one counts, before it's tried, so closing the app in the middle doesn't save a try. */
function rawByPin(pin: string): Promise<Uint8Array> {
  const run = async () => {
    const p = kept?.pin;
    if (!kept || !p) throw new WrongPin(0);
    const key = await pinKey(pin, p.salt, p.iter);
    const tries = kept.tries + 1;
    await keep({ ...kept, tries });
    const raw = await unbox(key, p);
    if (!raw) {
      if (tries >= MAX_TRIES) await keep({ ...kept, pin: undefined, face: undefined });
      throw new WrongPin(MAX_TRIES - tries);
    }
    await keep({ ...kept, tries: 0 });
    return raw;
  };
  const p = trying.then(run, run);
  trying = p.catch(() => {});
  return p;
}
export const passByPin = async (pin: string): Promise<string> => passFrom(await rawByPin(pin));

/** Is it the passphrase the lock holds? */
export const isKeptPass = async (pass: string) => !!kept && (await decryptText(kept.check, pass)) === CHECK;

export function opened() { if (kept) set("open"); }
export function closed() { lockKey = null; if (kept) set("locked"); }

// ── turning it on, off, and changing it ───────────────────────

/** Make the lock for this passphrase and PIN, and check it opens again. The notes stay open. */
export async function makeNoteLock(pass: string, pin: string): Promise<void> {
  if (!validPin(pin)) throw new Error(`The PIN is ${PIN_LENGTH} digits`);
  const before = kept, mine = getSecret(SECRET);
  if (!mine) await setSecret(SECRET, b64(rnd(32)));
  const raw = rnd(32);
  const next: Kept = { v: 1, ...(await passBox(await aes(raw), pass)), pin: await pinBox(pin, raw), tries: 0 };
  raw.fill(0);
  await keep(next);
  const back = await getMeta<Kept>(META);
  try {
    if (JSON.stringify(back) !== JSON.stringify(next) || (await passByPin(pin)) !== pass) throw new Error("the PIN didn't open it again");
  } catch (e) {
    await keep(before);
    if (!before) await setSecret(SECRET, null);
    throw e;
  }
  set("open");
  mark();
}

/** Take the lock off this device; the caller has put the passphrase back first. */
export async function dropNoteLock(): Promise<void> {
  await keep(null);
  await setSecret(SECRET, null);
  lockKey = null;
  set("off");
  mark();
}

export async function changeNotePin(pin: string, next: string): Promise<void> {
  if (!validPin(next)) throw new Error(`The PIN is ${PIN_LENGTH} digits`);
  const raw = await rawByPin(pin);
  await keep({ ...kept!, pin: await pinBox(next, raw) });
  raw.fill(0);
}

/** The passphrase changed while the notes are open. False: opened by typing it, so a new PIN has to be chosen. */
export async function keepNewPass(pass: string): Promise<boolean> {
  if (!kept || !lockKey) return false;
  await keep({ ...kept, ...(await passBox(lockKey, pass)) });
  return true;
}
/** Opened by typing the passphrase (the PIN was forgotten, or tried too often): one must be chosen. */
export const needsPin = () => state === "open" && (!lockKey || !kept?.pin);

// ── Face ID, Touch ID ─────────────────────────────────────────
// A passkey's PRF extension gives 32 bytes that only it can make, after Face ID or Touch ID; nothing goes to a server.
const prfAsk = (salt: Uint8Array) => ({ prf: { eval: { first: salt } } }) as unknown as AuthenticationExtensionsClientInputs;
const prfOf = (c: PublicKeyCredential) => {
  const first = (c.getClientExtensionResults() as { prf?: { results?: { first?: ArrayBuffer } } }).prf?.results?.first;
  return first ? new Uint8Array(first) : null;
};
const unb64u = (s: string) => unb64(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));

/** Can this browser do it? (Not the Mac app's window; whether its passkeys can is only known by making one.) */
export async function faceWorks(): Promise<boolean> {
  if (typeof window === "undefined" || !window.PublicKeyCredential || "__TAURI_INTERNALS__" in window) return false;
  try { return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch { return false; }
}

function faceError(e: unknown): Error {
  const name = (e as DOMException)?.name;
  if (name === "NotAllowedError") return new Error("Cancelled, or it took too long. Try again, or use the PIN.");
  if (name === "SecurityError") return new Error("This works only at the app's own address (minervault-hub.pages.dev).");
  return e instanceof Error ? e : new Error(String(e));
}
async function faceOutput(id: string, salt: Uint8Array): Promise<Uint8Array | null> {
  const cred = (await navigator.credentials.get({ publicKey: {
    challenge: rnd(32) as BufferSource, rpId: location.hostname, userVerification: "required", timeout: 60_000,
    allowCredentials: [{ type: "public-key", id: unb64u(id) as BufferSource, transports: ["internal"] }], extensions: prfAsk(salt),
  } })) as PublicKeyCredential | null;
  return cred && prfOf(cred);
}

/** Step one, straight from a tap: a passkey for the lock. */
export async function makeFace(): Promise<{ id: string; salt: Uint8Array; out: Uint8Array | null }> {
  const salt = rnd(32);
  try {
    const cred = (await navigator.credentials.create({ publicKey: {
      challenge: rnd(32) as BufferSource, rp: { name: "Knowledge Hub", id: location.hostname },
      user: { id: rnd(16) as BufferSource, name: "Locked notes on this device", displayName: "Locked notes on this device" },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "preferred", userVerification: "required" },
      attestation: "none", timeout: 60_000, extensions: prfAsk(salt),
    } })) as PublicKeyCredential | null;
    if (!cred) throw new Error("No passkey was made");
    const can = (cred.getClientExtensionResults() as { prf?: { enabled?: boolean } }).prf;
    if (!can?.enabled && !prfOf(cred)) throw new Error("This device's passkeys can't open locked notes (iOS 18 or macOS 15 is needed). The PIN stays the way in.");
    return { id: cred.id, salt, out: prfOf(cred) };
  } catch (e) { throw faceError(e); }
}
/** Step two: used once (its own tap, when making it gave no output), and the lock key kept with it too. Asks the PIN for that key. */
export async function keepFace(made: { id: string; salt: Uint8Array; out: Uint8Array | null }, pin: string): Promise<void> {
  let out = made.out;
  try { out ??= await faceOutput(made.id, made.salt); } catch (e) { throw faceError(e); }
  if (!out) throw new Error("This device's passkeys can't open locked notes. The PIN stays the way in.");
  const raw = await rawByPin(pin);
  await keep({ ...kept!, face: { id: made.id, salt: b64(made.salt), ...(await box(await mixed(out as BufferSource), raw)) } });
  raw.fill(0);
}
export async function dropFace(): Promise<void> { if (kept?.face) await keep({ ...kept, face: undefined }); }

export async function passByFace(): Promise<string> {
  const f = kept?.face;
  if (!f) throw new Error("Face ID isn't set up here");
  let out: Uint8Array | null;
  try { out = await faceOutput(f.id, unb64(f.salt)); } catch (e) { throw faceError(e); }
  const raw = out && (await unbox(await mixed(out as BufferSource), f));
  if (!raw) throw new Error("That didn't open the locked notes: use the PIN");
  return passFrom(raw);
}

// another tab turned it on or off, or changed it: this one's copy of the notes and the record is out of date
if (typeof window !== "undefined") window.addEventListener("storage", (e) => { if (e.key === MARK) location.reload(); });
