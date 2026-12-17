/* Finance's PIN (PLAN.md §13). Everything Finance keeps on this device is sealed:
   - localStorage `knowledgePath.finance.data`: the state, AES-GCM with a random key of this device's (`local`);
   - localStorage `knowledgePath.finance.lock`: that key, the gist token and the sync key (`Secrets`), AES-GCM with a
     key from the PIN (PBKDF2-SHA256, its own salt).
   After the PIN they're in memory only, until Finance locks: when the app opens, AUTO_LOCK_MS after going away,
   or from Lock. MAX_TRIES wrong PINs in a row and the device forgets Finance (the gist and passphrase bring it back).
   The store and the sync hook in with onOpen / onClose (src/finance/state/boot.ts wires them). */
import { useSyncExternalStore } from "react";
import { b64, unb64 } from "../lib/crypto";
import { inMacApp, mac } from "../../lib/native";

const LOCK = "knowledgePath.finance.lock";
const TRIES = "knowledgePath.finance.tries";
export const DATA = "knowledgePath.finance.data";
/** market prices fetched on this device (src/finance/state/market.ts), sealed with the same device key */
export const MARKET = "knowledgePath.finance.market";
export const PIN_ITER = 600_000;
export const MAX_TRIES = 10;
export const AUTO_LOCK_MS = 5 * 60_000;
const AAD = new TextEncoder().encode("knowledge-path:finance-lock:v1");

/** The gist connection, as Finance Path keeps it in `financePath.gist` (the token and the derived key, never the passphrase). */
/** Where Finance syncs: a gist (`token`, `gistId`), or with `via: "hub"` the sync service (signed in for the vault;
    `token` empty), and `old`, the gist it moved from, until it's deleted. `key` / `salt` / `iter`: the passphrase's. */
export interface SyncCfg { token: string; gistId?: string; key?: string; salt?: string; iter?: number; via?: "hub"; old?: { token: string; gistId: string } }
export interface Secrets { local: string; sync?: SyncCfg | null }
interface Sealed { v: 1; len: number; salt: string; iter: number; iv: string; data: string }

export type LockState = "none" | "locked" | "open";

let pinKey: CryptoKey | null = null;
let pinSalt = "";
let pinLen = 0;
let secrets: Secrets | null = null;
let localKey: CryptoKey | null = null;
let state: LockState = readSealed() ? "locked" : "none";
const listeners = new Set<() => void>();
const opens: ((init?: unknown) => Promise<void> | void)[] = [];
const closes: (() => void)[] = [];

function set(s: LockState) { state = s; listeners.forEach((l) => l()); }
export const lockState = () => state;
export function useLock(): LockState {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => state);
}
/** Run when Finance opens (awaited before it shows) and when it locks or is forgotten. */
export function onOpen(f: (init?: unknown) => Promise<void> | void) { opens.push(f); }
export function onClose(f: () => void) { closes.push(f); }

function readSealed(): Sealed | null {
  try {
    const x = JSON.parse(localStorage.getItem(LOCK) || "null") as Sealed | null;
    return x && x.v === 1 && typeof x.data === "string" ? x : null;
  } catch { return null; }
}

export const validPin = (pin: string) => /^\d{4,8}$/.test(pin);
/** How many digits the PIN has, so the pad can go on by itself at the last one. */
export const pinLength = () => readSealed()?.len ?? 0;
export function triesLeft() {
  const n = Number(localStorage.getItem(TRIES) || 0);
  return MAX_TRIES - (Number.isFinite(n) ? n : 0);
}

async function keyFromPin(pin: string, salt: string, iter: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: unb64(salt), iterations: iter }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

let sealing: Promise<void> = Promise.resolve();
/** Write the secrets again with the PIN key in memory (after a change). */
function seal(): Promise<void> {
  const run = async () => {
    if (!pinKey || !secrets) return;
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: AAD }, pinKey, new TextEncoder().encode(JSON.stringify(secrets)));
    const out: Sealed = { v: 1, len: pinLen, salt: pinSalt, iter: PIN_ITER, iv: b64(iv), data: b64(data) };
    localStorage.setItem(LOCK, JSON.stringify(out));
  };
  sealing = sealing.then(run, run);
  return sealing;
}

/** `init`: the state to start from when this device has none yet (set up from Finance Path's copy). */
async function open(init?: unknown) {
  // opened while away (the launcher's PIN, the main window hidden): the time away starts now
  if (awayAt) { awayAt = 0; away(); }
  localKey = await crypto.subtle.importKey("raw", unb64(secrets!.local), { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
  for (const f of opens) await f(init);
  set("open");
}

/** First time on this device: a new device key, sealed with the PIN; `sync` and `state` carry Finance Path's over. */
export async function setUp(pin: string, init: { sync?: SyncCfg | null; state?: unknown } = {}) {
  if (!validPin(pin)) throw new Error("A PIN is 4 to 8 digits.");
  const raw = crypto.getRandomValues(new Uint8Array(32));
  secrets = { local: b64(raw), sync: init.sync ?? null };
  pinSalt = b64(crypto.getRandomValues(new Uint8Array(16)));
  pinLen = pin.length;
  pinKey = await keyFromPin(pin, pinSalt, PIN_ITER);
  localStorage.removeItem(DATA);
  localStorage.removeItem(MARKET);
  localStorage.removeItem(TRIES);
  await seal();
  await open(init.state);
}

export class WrongPin extends Error {
  left: number;
  constructor(left: number) { super(left > 0 ? `Wrong PIN · ${left} ${left === 1 ? "try" : "tries"} left` : "Wrong PIN"); this.left = left; }
}

/** Open Finance with the PIN. A wrong one counts; the last wrong one forgets Finance on this device. */
export async function unlock(pin: string) {
  const s = readSealed();
  if (!s) { set("none"); throw new Error("Finance isn't set up on this device."); }
  const k = await keyFromPin(pin, s.salt, s.iter);
  let text: string;
  try {
    text = new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(s.iv), additionalData: AAD }, k, unb64(s.data)));
  } catch {
    const left = triesLeft() - 1;
    if (left <= 0) { forget(); throw new WrongPin(0); }
    localStorage.setItem(TRIES, String(MAX_TRIES - left));
    throw new WrongPin(left);
  }
  localStorage.removeItem(TRIES);
  secrets = JSON.parse(text) as Secrets;
  pinKey = k; pinSalt = s.salt; pinLen = s.len;
  await open();
}

/** Lock now: the keys and the state leave memory. */
export function lock() {
  if (state !== "open") return;
  pinKey = null; secrets = null; localKey = null;
  closes.forEach((f) => f());
  set(readSealed() ? "locked" : "none");
}

/** Forget Finance on this device (forgot the PIN, or too many wrong ones). The gist is untouched. */
export function forget() {
  pinKey = null; secrets = null; localKey = null;
  localStorage.removeItem(LOCK);
  localStorage.removeItem(DATA);
  localStorage.removeItem(MARKET);
  localStorage.removeItem(TRIES);
  closes.forEach((f) => f());
  set("none");
}

export async function changePin(pin: string) {
  if (state !== "open") throw new Error("Unlock Finance first.");
  if (!validPin(pin)) throw new Error("A PIN is 4 to 8 digits.");
  pinSalt = b64(crypto.getRandomValues(new Uint8Array(16)));
  pinLen = pin.length;
  pinKey = await keyFromPin(pin, pinSalt, PIN_ITER);
  await seal();
}

/** The device key the state is sealed with (null while locked). */
export const deviceDataKey = () => localKey;
export const syncCfg = (): SyncCfg | null => (secrets?.sync ? { ...secrets.sync } : null);
export function saveSyncCfg(c: SyncCfg | null): Promise<void> {
  if (!secrets) return Promise.resolve();
  secrets.sync = c ? { ...c } : null;
  return seal();
}

// ── locking by itself ─────────────────────────────────────────
// Away is the page hidden, the window losing the focus (a Mac window left visible behind other apps), or the Mac
// app hiding its window (a hidden WKWebView doesn't always say so: lib.rs tells the page with kp:hidden). Locks
// AUTO_LOCK_MS after going away (a timer, so numbers left on screen go too), or on coming back if that's later.
let awayAt = 0;
let awayTimer: ReturnType<typeof setTimeout> | undefined;
function away() {
  if (awayAt) return;
  awayAt = Date.now();
  clearTimeout(awayTimer);
  awayTimer = setTimeout(() => { if (awayAt) lock(); }, AUTO_LOCK_MS);
}
function back() {
  clearTimeout(awayTimer);
  if (awayAt && Date.now() - awayAt > AUTO_LOCK_MS) lock();
  awayAt = 0;
}
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => (document.visibilityState === "hidden" ? away() : back()));
  window.addEventListener("blur", away);
  window.addEventListener("focus", back);
  if (inMacApp()) void mac().then(({ listen }) => { void listen("kp:hidden", away); void listen("kp:shown", back); }).catch(() => {});
}
if (typeof window !== "undefined") {
  // another tab of the hub changed the PIN or forgot Finance: this one locks too
  window.addEventListener("storage", (e) => {
    if (e.key !== LOCK) return;
    if (!e.newValue) { if (state !== "none") { lock(); set("none"); } }
    else if (state === "open") lock();
    else if (state === "none") set("locked");
  });
}
