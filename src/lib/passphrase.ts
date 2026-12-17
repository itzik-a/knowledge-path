/* This device's passphrase for locked notes and files (shared/private.ts). Since PLAN.md §43 (milestone 169) the
   passphrase itself is never kept: what's kept is a pair of CryptoKeys made from it (PBKDF2 for the notes' keys,
   HMAC for locked names) that can be used but not read out, in IndexedDB meta "passKeys". A passphrase still in
   localStorage from before is moved in, and removed there once the keys are read back and work. */
import { useSyncExternalStore } from "react";
import { passKeysOf, type PassKeys } from "../../shared/private.ts";
import { getMeta, setMeta } from "../state/db";

const LS = "knowledgePath.passphrase";
const ls = new Set<() => void>();
let current: PassKeys | null = null;
const emit = () => ls.forEach((l) => l());

const isKeys = (k: unknown): k is PassKeys =>
  !!k && typeof k === "object" && typeof (k as PassKeys).id === "string" && !!(k as PassKeys).pbkdf2 && !!(k as PassKeys).hmac;

/** Do these keys still work (a browser could hand back something it can't use)? */
async function works(k: PassKeys): Promise<boolean> {
  try {
    await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new Uint8Array(16), iterations: 1 }, k.pbkdf2, 256);
    await crypto.subtle.sign("HMAC", k.hmac, new Uint8Array(1));
    return true;
  } catch { return false; }
}

/** At start (src/main.tsx): the kept keys, or the old plain passphrase moved into keys. */
export async function loadPassphrase(): Promise<void> {
  let plain: string | null = null;
  try { plain = localStorage.getItem(LS); } catch { /* none */ }
  try {
    const kept = await getMeta<PassKeys>("passKeys");
    if (isKeys(kept) && (await works(kept))) current = kept;
  } catch { /* no IndexedDB: the plain one below */ }
  if (plain) {
    if (!current) current = await passKeysOf(plain);
    try {
      await setMeta("passKeys", current);
      const back = await getMeta<PassKeys>("passKeys");
      if (isKeys(back) && (await works(back))) { current = back; localStorage.removeItem(LS); }
    } catch { /* can't keep keys here: the passphrase stays where it was */ }
  }
  emit();
}

/** This device's passphrase keys, or null when it has none. */
export function getPassphrase(): PassKeys | null {
  return current;
}

/** Use this passphrase on this device (kept only as keys), or with null forget it. */
export async function savePassphrase(pass: string | null): Promise<void> {
  current = pass ? await passKeysOf(pass) : null;
  try {
    await setMeta("passKeys", current);
    try { localStorage.removeItem(LS); } catch { /* none */ }
  } catch {
    // IndexedDB can't keep the keys: fall back to the old way so the passphrase isn't asked for on every start
    try { if (pass) localStorage.setItem(LS, pass); else localStorage.removeItem(LS); } catch { /* private mode */ }
  }
  emit();
}

export function useHasPassphrase() {
  return useSyncExternalStore((l) => { ls.add(l); return () => { ls.delete(l); }; }, () => !!current);
}
