/* "To Language Path" in the word drawer (Language Path's PLAN.md §7h M8): a word met in a reader goes to Language
   Path's inbox on the sync service (/x/lp-inbox), sealed for Language Path's public key, which Language Path puts
   there when its "Words from Knowledge Hub" is on. Only Language Path can open it. The sealing is a copy of
   language-path/src/lib/inbox.ts `sealFor` (ECDH P-256 with a fresh key → HKDF-SHA-256 → AES-256-GCM): change both
   together. */
import { extraGet, extraPut, HubError, hubActive, signedIn } from "../state/hubsync";

const INBOX = "lp-inbox";
const INFO = new TextEncoder().encode("language-path inbox v1");
const ECDH = { name: "ECDH", namedCurve: "P-256" } as const;
/** Language Path's languages (ISO 639-1) */
export const LP_LANGS = ["ja", "pl", "ar", "el", "pt", "ru", "es", "fr", "it", "de", "nl"];
const MAX_ITEMS = 300;

export interface InboxWord { word: string; lang: string; sentence: string; gloss: string; book: string; at: number }
interface InboxItem { id: string; at: number; e: { x: string; y: string }; iv: string; ct: string }

const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b))));

export async function sealFor(key: JsonWebKey, w: InboxWord): Promise<InboxItem> {
  const them = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: key.x, y: key.y }, ECDH, false, []);
  const mine = await crypto.subtle.generateKey(ECDH, true, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "ECDH", public: them }, mine.privateKey, 256);
  const hk = await crypto.subtle.importKey("raw", bits, "HKDF", false, ["deriveKey"]);
  const k = await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: INFO }, hk, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, new TextEncoder().encode(JSON.stringify(w)));
  const e = await crypto.subtle.exportKey("jwk", mine.publicKey);
  return { id: b64(crypto.getRandomValues(new Uint8Array(9))).replace(/[+/=]/g, "x"), at: w.at, e: { x: e.x!, y: e.y! }, iv: b64(iv), ct: b64(ct) };
}

/** The button shows for a word in one of Language Path's languages on a device signed in to the sync service. */
export const canSendToLp = (code: string) => hubActive() && signedIn() && LP_LANGS.includes(code.split("-")[0]);

export class LpInboxOff extends Error {}

export async function sendToLp(w: Omit<InboxWord, "at">): Promise<void> {
  const word: InboxWord = { ...w, lang: w.lang.split("-")[0], at: Date.now() };
  for (let i = 0; i < 4; i++) {
    const cur = await extraGet(INBOX);
    let box: { v: 1; key: JsonWebKey; items: InboxItem[] } | null = null;
    try { box = cur.body ? JSON.parse(cur.body) : null; } catch { box = null; }
    if (!box?.key?.x || !Array.isArray(box.items)) throw new LpInboxOff("Turn on “Words from Knowledge Hub” in Language Path first (Settings → Sync), on a device signed in to the sync service.");
    if (box.items.length >= MAX_ITEMS) throw new Error("Language Path's inbox is full: open Language Path to take the words in.");
    const item = await sealFor(box.key, word);
    try { await extraPut(INBOX, JSON.stringify({ v: 1, key: box.key, items: [...box.items, item] }), cur.ver); return; }
    catch (e) { if (!(e instanceof HubError && e.status === 409)) throw e; } // Language Path or another device wrote meanwhile
  }
  throw new Error("The inbox kept changing; try again.");
}
