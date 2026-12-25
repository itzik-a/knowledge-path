/* This device's passphrase for locked notes and files (shared/private.ts). Since PLAN.md §43 (milestone 169) the
   passphrase itself is never kept: what's kept is a CryptoKey made from it (PBKDF2, for the notes' keys) that can be
   used but not read out, in IndexedDB meta "passKeys". A passphrase still in localStorage from before is moved in, and
   removed there once the key is read back and works.
   The Mac app's window can't keep a CryptoKey in IndexedDB: there the passphrase is kept in the macOS Keychain (item
   "passphrase") and made into keys at each start; before that build it sat in localStorage, and is moved over.
   With the PIN lock on (src/lib/notelock.ts, PLAN.md §58) none of these is kept: the keys are made from the passphrase the
   PIN opens, live in memory only, and go when the notes lock. */
import { useSyncExternalStore } from "react";
import { passKeysOf, type PassKeys } from "../../shared/private.ts";
import { getMeta, setMeta } from "../state/db";
import { keychainRead, keychainWrite } from "./native";
import { keepNewPass, loadNoteLock, noteLock } from "./notelock";

const LS = "knowledgePath.passphrase";
const ls = new Set<() => void>();
let current: PassKeys | null = null;
const emit = () => ls.forEach((l) => l());

const isKeys = (k: unknown): k is PassKeys =>
  !!k && typeof k === "object" && typeof (k as PassKeys).id === "string" && !!(k as PassKeys).pbkdf2;

/** Do these keys still work (a browser could hand back something it can't use)? */
async function works(k: PassKeys): Promise<boolean> {
  try {
    await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new Uint8Array(16), iterations: 1 }, k.pbkdf2, 256);
    return true;
  } catch { return false; }
}

/** At start (src/main.tsx): the kept keys, or the old plain passphrase moved into keys. */
export async function loadPassphrase(): Promise<void> {
  try { await loadNoteLock(); } catch { /* no IndexedDB: no lock either */ }
  if (noteLock() !== "off") { await dropKept(); emit(); return; } // (left behind if turning the lock on was cut short)
  let plain: string | null = null;
  try { plain = localStorage.getItem(LS); } catch { /* none */ }
  try {
    const kept = await getMeta<PassKeys>("passKeys");
    if (isKeys(kept) && (await works(kept))) {
      current = { id: kept.id, pbkdf2: kept.pbkdf2 };
      if (Object.keys(kept).length > 2) await setMeta("passKeys", current); // the key for locked names, from before 2026-12-25
    }
  } catch { /* no IndexedDB: the plain one below */ }
  const chain = current ? null : await keychainRead("passphrase");
  if (chain?.value) current = await passKeysOf(chain.value);
  if (plain) {
    if (chain?.value) localStorage.removeItem(LS); // a leftover: the Keychain's is the one in use
    else {
      if (!current) current = await passKeysOf(plain);
      let kept = false;
      try {
        await setMeta("passKeys", current);
        const back = await getMeta<PassKeys>("passKeys");
        if (isKeys(back) && (await works(back))) { current = back; kept = true; }
      } catch { /* can't keep keys here: the Keychain, below */ }
      if (!kept && chain && (await keychainWrite("passphrase", plain))) kept = (await keychainRead("passphrase"))?.value === plain;
      if (kept) localStorage.removeItem(LS);
    }
  }
  emit();
}

/** Take away what opens the notes without a PIN. */
async function dropKept(): Promise<void> {
  try { if (await getMeta("passKeys")) await setMeta("passKeys", null); } catch { /* none kept */ }
  if ((await keychainRead("passphrase"))?.value) await keychainWrite("passphrase", null);
  try { localStorage.removeItem(LS); } catch { /* none */ }
}
/** The PIN lock is on now: the keys in use stay in memory only. */
export const keepInMemoryOnly = dropKept;

/** Use this passphrase until the notes lock, or with null no more (the PIN lock's own: nothing is written). */
export async function usePassphraseNow(pass: string | null): Promise<void> {
  current = pass ? await passKeysOf(pass) : null;
  emit();
}

/** This device's passphrase keys, or null when it has none, or the PIN lock is locked. */
export function getPassphrase(): PassKeys | null {
  return current;
}

/** Use this passphrase on this device (kept only as keys), or with null forget it. */
export async function savePassphrase(pass: string | null): Promise<void> {
  current = pass ? await passKeysOf(pass) : null;
  if (noteLock() !== "off") { if (pass) await keepNewPass(pass); emit(); return; } // the lock keeps it
  if (!pass) await keychainWrite("passphrase", null);
  try {
    await setMeta("passKeys", current);
    try { localStorage.removeItem(LS); } catch { /* none */ }
  } catch {
    // IndexedDB can't keep the keys (the Mac app's window): the Keychain, else the old way, so the passphrase isn't
    // asked for on every start
    if (pass && (await keychainWrite("passphrase", pass))) { try { localStorage.removeItem(LS); } catch { /* none */ } }
    else { try { if (pass) localStorage.setItem(LS, pass); else localStorage.removeItem(LS); } catch { /* private mode */ } }
  }
  emit();
}

export function useHasPassphrase() {
  return useSyncExternalStore((l) => { ls.add(l); return () => { ls.delete(l); }; }, () => !!current);
}
