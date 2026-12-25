/* This device's secrets (PLAN.md §43, milestone 169): the Claude and Google keys, the push Worker's
   key, the watch's gist token and the sync service's session. They used to sit in localStorage as plain text; now
   they're sealed with a **device key**, a random AES-256-GCM key made here as a CryptoKey that can't be read out
   (non-extractable) and kept in IndexedDB. The sealed values are in IndexedDB meta "secrets". The app can still use
   them while it runs (it needs them to sign in), so this guards the copy at rest, not a script running in the page.

   Reads stay synchronous: `loadSecrets()` runs before the rest of the app is even imported (src/main.tsx), and
   opens them all into memory. Before that (tests, or a browser where IndexedDB fails) they're read from and written
   to localStorage as before. A plain value found in localStorage is moved in, and removed there only once the sealed
   copy has been read back and opened.

   The Mac app's window (WebKit, not Safari) can't keep a CryptoKey in IndexedDB: there the secrets are one item in
   the macOS Keychain instead (JSON; src/lib/native.ts keychainRead / keychainWrite, lib.rs), moved in the same way. */
import { getMeta, setMeta } from "../state/db";
import { keychainRead, keychainWrite } from "./native";

/** The localStorage names that hold secrets. */
export const SECRET_NAMES = [
  "knowledgePath.claudeKey",
  "knowledgePath.googleKey",
  "knowledgePath.push",
  "knowledgePath.watchGist",
  "knowledgePath.hubSync",
  // this device's part of the PIN lock (src/lib/notelock.ts), and with that lock, where the browser can't keep the
  // vault's keys itself (the Mac app), the vault key (src/state/hubsync.ts)
  "knowledgePath.noteLock",
  "knowledgePath.vaultKey",
] as const;
export type SecretName = (typeof SECRET_NAMES)[number];

interface Sealed { iv: Uint8Array; ct: ArrayBuffer }

let mem: Map<string, string> | null = null;
let deviceKey: CryptoKey | null = null;
let inKeychain = false;
let writing: Promise<void> = Promise.resolve();

const ls = (): Storage | null => (typeof localStorage === "undefined" ? null : localStorage);

async function seal(key: CryptoKey, value: string): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv, ct: await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, new TextEncoder().encode(value)) };
}
async function open(key: CryptoKey, s: Sealed): Promise<string> {
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: s.iv as BufferSource }, key, s.ct));
}

/** The device key: the one kept, or a new one (read back, so a browser that can't keep a CryptoKey is caught). */
async function theDeviceKey(): Promise<CryptoKey> {
  const kept = await getMeta<CryptoKey>("deviceKey");
  if (kept && typeof kept === "object" && "algorithm" in kept) return kept;
  const made = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  await setMeta("deviceKey", made);
  const back = await getMeta<CryptoKey>("deviceKey");
  if (!back || !("algorithm" in back)) throw new Error("this browser can't keep a CryptoKey in IndexedDB");
  return back;
}

async function writeAll(): Promise<void> {
  if (!mem) return;
  if (inKeychain) {
    if (!(await keychainWrite("secrets", JSON.stringify(Object.fromEntries(mem))))) throw new Error("couldn't keep the secrets in the Keychain");
    return;
  }
  if (!deviceKey) return;
  const out: Record<string, Sealed> = {};
  for (const [n, v] of mem) out[n] = await seal(deviceKey, v);
  await setMeta("secrets", out);
}

/** Open every secret into memory; move plain ones out of localStorage. Never throws: on failure the secrets stay
    in localStorage as before. */
export async function loadSecrets(): Promise<void> {
  if (await loadFromKeychain()) return;
  if (typeof indexedDB === "undefined" || !globalThis.crypto?.subtle) return;
  try {
    const key = await theDeviceKey();
    const m = new Map<string, string>();
    const stored = (await getMeta<Record<string, Sealed>>("secrets")) ?? {};
    for (const [n, s] of Object.entries(stored)) {
      try { m.set(n, await open(key, s)); } catch { /* sealed with a key that's gone: dropped */ }
    }
    const plain = SECRET_NAMES.filter((n) => ls()?.getItem(n) != null);
    for (const n of plain) if (!m.has(n)) m.set(n, ls()!.getItem(n)!);
    mem = m;
    deviceKey = key;
    if (plain.length) {
      await writeAll();
      // remove the plain copies only once the sealed ones open again
      const back = (await getMeta<Record<string, Sealed>>("secrets")) ?? {};
      for (const n of plain) {
        if (back[n] && (await open(key, back[n])) === m.get(n)) ls()?.removeItem(n);
      }
    }
  } catch (e) {
    console.warn("Secrets stay in localStorage:", e);
    mem = null;
    deviceKey = null;
  }
}

/** The Mac app: the secrets from the Keychain, and plain ones in localStorage moved there. False: no Keychain here. */
async function loadFromKeychain(): Promise<boolean> {
  const kept = await keychainRead("secrets");
  if (!kept) return false;
  try {
    const m = new Map<string, string>(Object.entries(kept.value ? (JSON.parse(kept.value) as Record<string, string>) : {}));
    const plain = SECRET_NAMES.filter((n) => ls()?.getItem(n) != null);
    for (const n of plain) if (!m.has(n)) m.set(n, ls()!.getItem(n)!);
    mem = m;
    inKeychain = true;
    if (plain.length) {
      await writeAll();
      // remove the plain copies only once the Keychain gives them back
      const back = await keychainRead("secrets");
      const got = back?.value ? (JSON.parse(back.value) as Record<string, string>) : {};
      for (const n of plain) if (got[n] === m.get(n)) ls()?.removeItem(n);
    }
    return true;
  } catch (e) {
    console.warn("Secrets stay in localStorage:", e);
    mem = null;
    inKeychain = false;
    return false;
  }
}

/** Where this device keeps its secrets (Vault & settings). */
export const secretsWhere = (): "keychain" | "sealed" | "plain" => (inKeychain ? "keychain" : mem ? "sealed" : "plain");

/** A secret, or null. */
export function getSecret(name: SecretName): string | null {
  if (mem) return mem.get(name) ?? null;
  try { return ls()?.getItem(name) ?? null; } catch { return null; }
}

/** Keep (or with null, remove) a secret. In memory at once; sealed into IndexedDB right after. */
export function setSecret(name: SecretName, value: string | null): Promise<void> {
  if (!mem) {
    try { if (value == null) ls()?.removeItem(name); else ls()?.setItem(name, value); } catch { /* private mode */ }
    return Promise.resolve();
  }
  if (value == null) mem.delete(name); else mem.set(name, value);
  writing = writing.then(writeAll, writeAll).catch((e) => console.error("Couldn't keep a secret:", e));
  return writing;
}

