/* Cross-device sync through the sync service (hub-sync's /x/finance, PLAN.md §43): one versioned text holding
   Finance's data encrypted (src/lib/crypto.ts), so the service only ever holds ciphertext. A write names the version
   it started from (a stale one gets 409, reads again and merges), and open devices hear of a change at once
   (whenExtraChanged). Until 2026-12-18 it could also sync through a GitHub gist (Finance Path's); every device had
   moved, and that path was removed.

   - The passphrase is typed once per device and turned into a key, kept sealed with the PIN
     (src/finance/state/lock.ts: syncCfg / saveSyncCfg), in memory only while Finance is open, never the passphrase.
   - Connecting is two steps: connectService() (is there data already?), then unlock(passphrase) opens it (or
     starts it, encrypted with a new random salt).
   - Each sync: read, decrypt, merge with local (src/lib/merge.ts), encrypt and write back if anything changed.
   - Runs on start, 2 s after a local change, when the app comes back into view, when the network returns, when
     another device wrote, and every 2 minutes while visible. */
import { useSyncExternalStore } from "react";
import { cryptoReady, decrypt, deriveKey, encrypt, importKey, ITERATIONS, newSalt, readEnvelope, WrongKey } from "../lib/crypto";
import { merge, serialize } from "../lib/merge";
import { applyRecurring, onlyExamples } from "./actions";
import { getState, isStateOpen, normalize, onLocalChange, replaceState, type AppState } from "./store";
import { saveSyncCfg, syncCfg, type SyncCfg } from "./lock";
import { HubError, extraGet, extraPut, hubConfig, whenExtraChanged } from "../../state/hubsync";

/** Finance's name on the sync service. */
const NAME = "finance";

type Cfg = SyncCfg;

export interface SyncStatus {
  kind: "off" | "busy" | "pending" | "ok" | "error" | "offline" | "locked";
  /** short, for the pill */
  text: string;
  /** what went wrong, in full (shown in the Data & settings sheet) */
  detail?: string;
  last?: number;
}

// ── status store ──────────────────────────────────────────────

let cfg: Cfg | null = null;
let key: CryptoKey | null = null;
let status: SyncStatus = { kind: "off", text: "On this device" };
const listeners = new Set<() => void>();

function setStatus(s: Partial<SyncStatus>) {
  status = { ...status, ...s };
  listeners.forEach((l) => l());
}

export function useSyncStatus() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => status);
}

function saveCfg() { void saveSyncCfg(cfg); }

/** This device is signed in to the sync service (Vault & settings → Sync service). */
export const serviceAvailable = () => !!hubConfig()?.session;

/** Counts opens and locks, so a sync that started before a lock stops at its next step. */
let gen = 0;

/** The connection as the lock keeps it. One made for a GitHub gist (before 2026-12-18) isn't used any more, and a
    gist token left over from the move is dropped. */
function keptCfg(): Cfg | null {
  const c = syncCfg() as (Cfg & { token?: string; gistId?: string; old?: unknown }) | null;
  if (!c) return null;
  if (c.via !== "hub") { void saveSyncCfg(null); return null; }
  if ("token" in c || "gistId" in c || "old" in c) {
    const clean: Cfg = { key: c.key, salt: c.salt, iter: c.iter, via: "hub" };
    void saveSyncCfg(clean);
    return clean;
  }
  return c;
}

/** Finance opened: the connection comes out of the lock, and a sync starts. */
export function openSync() {
  gen++;
  cfg = keptCfg();
  key = null;
  hubLast = null;
  status = !cfg ? { kind: "off", text: "On this device" } : !cfg.key ? { kind: "locked", text: "Passphrase needed" } : { kind: "busy", text: "Connecting…" };
  setStatus({});
  if (cfg?.key) void syncNow();
  else if (cfg) void extraGet(NAME).then((r) => { hubFound = !!r.body; setStatus({}); }).catch(() => {});
}

/** Finance locked: forget the connection in memory (it stays sealed), stop syncing. */
export function closeSync() {
  gen++;
  cfg = null;
  key = null;
  hubLast = null;
  clearTimeout(debounce);
  dirty = false;
  setStatus({ kind: "off", text: "Locked", last: undefined, detail: undefined });
}

async function getKey(): Promise<CryptoKey> {
  if (!key) key = await importKey(cfg!.key!);
  return key;
}

// ── the sync service ──────────────────────────────────────────

/** The data there isn't what we expect (not encrypted by this app, or encrypted with another passphrase). */
class Locked extends Error {}

/** The service's version as last read or written, and its plain text. */
let hubLast: { ver: number; text: string } | null = null;
/** Another device wrote between this one's read and its write: read again and merge. */
class Conflict extends Error {}

async function readHub(): Promise<AppState | null> {
  const r = await extraGet(NAME, hubLast?.ver);
  let text: string;
  if (r.body === undefined && hubLast && r.ver === hubLast.ver) text = hubLast.text;
  else if (!r.body) { hubLast = { ver: r.ver, text: "" }; hubFound = false; return null; }
  else {
    hubFound = true; // the form asks for its passphrase, not for a new one
    const env = readEnvelope(r.body);
    if (!env) throw new Locked("The data on the sync service isn't Finance's encrypted data.");
    if (env.salt !== cfg!.salt) throw new Locked("Finance's data on the sync service was encrypted with another passphrase (it was changed on another device). Enter the passphrase again.");
    text = await decrypt(await getKey(), env);
    hubLast = { ver: r.ver, text };
  }
  try { return normalize(JSON.parse(text)); } catch { return null; }
}

/** `by`: encrypted with this key instead of the connection's (a passphrase being changed). */
async function writeHub(s: AppState, by?: { key: CryptoKey; salt: string }) {
  const text = serialize(s);
  const env = by ? await encrypt(by.key, by.salt, ITERATIONS, text) : await encrypt(await getKey(), cfg!.salt!, cfg!.iter ?? ITERATIONS, text);
  try {
    const r = await extraPut(NAME, JSON.stringify(env), hubLast?.ver ?? 0);
    hubLast = { ver: r.ver, text };
  } catch (e) {
    if (e instanceof HubError && e.status === 409) { hubLast = null; throw new Conflict(); }
    throw e;
  }
}

// ── sync loop ─────────────────────────────────────────────────

let chain: Promise<void> = Promise.resolve();
let dirty = false;
let debounce: ReturnType<typeof setTimeout> | undefined;

export function syncNow(): Promise<void> {
  const run = () => doSync();
  chain = chain.then(run, run);
  return chain;
}

async function doSync() {
  if (!cfg?.key) return;
  if (!navigator.onLine) { setStatus({ kind: "offline", text: "Offline · saved here" }); return; }
  setStatus({ kind: "busy", text: "Syncing…" });
  const g = gen;
  const wasDirty = dirty;
  dirty = false;
  try {
    for (let attempt = 0; ; attempt++) {
      try {
        const remote = await readHub();
        if (g !== gen || !isStateOpen()) return; // Finance locked meanwhile: its state isn't in memory, never write it
        const local = getState();
        const merged = remote ? (takeRemote ? joined(local, remote) : merge(local, remote)) : local;
        if (remote) takeRemote = false;
        if (serialize(merged) !== serialize(local)) { replaceState(merged); applyRecurring(); }
        const now = getState();
        if (!remote || serialize(now) !== serialize(remote)) await writeHub(now);
        break;
      } catch (e) {
        if (e instanceof Conflict && attempt < 3) continue; // another device wrote meanwhile: read it and merge
        throw e;
      }
    }
    if (g !== gen) return;
    setStatus({ kind: "ok", text: "Synced", detail: undefined, last: Date.now() });
  } catch (e) {
    if (g !== gen) return;
    if (wasDirty) dirty = true;
    if (e instanceof Locked || e instanceof WrongKey) {
      if (cfg) { delete cfg.key; key = null; saveCfg(); }
      setStatus({ kind: "locked", text: "Passphrase needed", detail: e instanceof WrongKey ? "The saved key no longer opens Finance's data. Enter the passphrase again." : e.message });
    } else if (e instanceof HubError) {
      console.warn("[sync]", e.message);
      if (e.status === 0) setStatus({ kind: "offline", text: "Can't reach the sync service · saved here", detail: "Changes are saved on this device and sync when it's reachable again." });
      else if (e.status === 401) setStatus({ kind: "error", text: "Signed out of the sync service", detail: "Sign in again in Vault & settings → Sync service; Finance syncs again after that. Everything is saved here meanwhile." });
      else setStatus({ kind: "error", text: `Sync failed (${e.status})`, detail: `The sync service says: "${e.message}".` });
    } else {
      console.warn("[sync]", e);
      setStatus({ kind: "offline", text: "Can't reach the sync service · saved here", detail: "Couldn't reach it (offline, or the connection dropped). Changes are saved on this device and sync when it's reachable again." });
    }
  }
}

function schedule(ms: number) {
  clearTimeout(debounce);
  debounce = setTimeout(() => { void syncNow(); }, ms);
}

let started = false;
export function startSync() {
  if (started) return;
  started = true;

  onLocalChange(() => {
    if (!cfg?.key) return;
    dirty = true;
    setStatus({ kind: "pending", text: "Saved here · syncing soon" });
    schedule(2000);
  });

  document.addEventListener("visibilitychange", () => {
    if (!cfg?.key) return;
    if (document.visibilityState === "hidden") {
      if (dirty) { clearTimeout(debounce); void syncNow(); }
    } else if (dirty || !status.last || Date.now() - status.last > 10_000) {
      void syncNow();
    }
  });
  window.addEventListener("online", () => { if (cfg?.key) void syncNow(); });
  // another device changed Finance on the service (or the connection came back): sync now
  whenExtraChanged((name) => {
    if ((name === NAME || name === "*") && cfg?.key && document.visibilityState === "visible" && status.kind !== "busy") void syncNow();
  });
  setInterval(() => {
    if (cfg?.key && document.visibilityState === "visible" && status.kind !== "busy") void syncNow();
  }, 120_000);

}

// ── connecting ────────────────────────────────────────────────

/** Whether the sync service has Finance's data already (set by connectService). */
let hubFound = false;
/** The next sync takes the synced data as it is instead of merging: this device had only examples when it connected
    to data that was there already (so they don't join the real data everywhere). */
let takeRemote = false;
/** That data, with what was made here meanwhile that isn't an example: my own categories and loans. */
function joined(local: AppState, remote: AppState): AppState {
  const mine = <T extends { example?: boolean }>(xs: T[]) => xs.filter((x) => !x.example);
  return { ...merge({ ...local, sources: mine(local.sources), snapshots: mine(local.snapshots), txns: mine(local.txns), recurring: mine(local.recurring) }, remote), settings: remote.settings };
}

/** Sync through the sync service (this device is signed in to it): step one. `found`: another device's
    data is there, opened with its passphrase next; else the passphrase chosen next encrypts this device's. */
export async function connectService(): Promise<{ found: boolean }> {
  if (!cryptoReady()) throw new Error("Encryption isn't available on this page. Open the app from its https address (not the local network one).");
  if (!serviceAvailable()) throw new Error("Sign in to the sync service first (Vault & settings → Sync service).");
  const r = await extraGet(NAME);
  hubFound = !!r.body;
  cfg = { via: "hub" };
  hubLast = null;
  saveCfg();
  setStatus({ kind: "locked", text: "Passphrase needed", detail: undefined });
  return { found: hubFound };
}

/** Step 2: open the data with the passphrase (or start it, encrypted with it). Resolves after the first sync. */
export async function unlock(passphrase: string) {
  if (!cfg) throw new Error("Connect to the sync service first.");
  // Status stays "locked" until the key works, so the passphrase form (and its error) stays on screen.
  try {
    const r = await extraGet(NAME);
    const env = r.body ? readEnvelope(r.body) : null;
    if (r.body && !env) throw new Error("The data on the sync service isn't Finance's encrypted data.");
    if (env) {
      const d = await deriveKey(passphrase, env.salt, env.iter);
      await decrypt(d.key, env); // throws WrongKey
      cfg.key = d.raw; cfg.salt = env.salt; cfg.iter = env.iter; key = d.key;
      takeRemote = onlyExamples(getState());
    } else {
      const salt = newSalt();
      const d = await deriveKey(passphrase, salt);
      cfg.key = d.raw; cfg.salt = salt; cfg.iter = ITERATIONS; key = d.key;
      hubLast = { ver: r.ver, text: "" };
      await writeHub(getState());
    }
    saveCfg();
  } catch (e) {
    if (e instanceof WrongKey) throw new Error("That passphrase doesn't open your data. Check it and try again.");
    if (e instanceof Conflict) throw new Error("Another device started Finance's sync on the service meanwhile: enter the passphrase you chose there.");
    if (e instanceof HubError) throw new Error(e.status === 0 ? "Couldn't reach the sync service. Check the connection and try again." : e.message);
    throw e;
  }
  await syncNow();
}

/** Encrypt everything again with a new passphrase (new salt). Other devices will ask for it on their next sync. This
    device takes the new key only once the data is on the service with it: a write that fails changes nothing. */
export async function changePassphrase(passphrase: string) {
  if (!cfg?.key) throw new Error("Not connected.");
  await syncNow(); // bring in what's there first
  const salt = newSalt();
  const d = await deriveKey(passphrase, salt);
  const g = gen;
  // in the queue with the syncs, so none runs between the write and the new key
  const run = async () => {
    if (g !== gen || !cfg?.key || !isStateOpen()) throw new Error("Finance was locked meanwhile, so the passphrase hasn't changed.");
    try {
      await writeHub(getState(), { key: d.key, salt });
    } catch (e) {
      if (e instanceof Conflict) throw new Error("Another device changed Finance just now, so the passphrase hasn't changed. Try again.");
      if (e instanceof HubError && e.status === 0) throw new Error("Couldn't reach the sync service, so the passphrase hasn't changed. Try again when you're online.");
      throw e;
    }
    if (g !== gen || !cfg) return; // locked while it was written: Finance asks for the new passphrase next time
    cfg = { ...cfg, key: d.raw, salt, iter: ITERATIONS };
    key = d.key;
    saveCfg();
    setStatus({ kind: "ok", text: "Synced", last: Date.now(), detail: undefined });
  };
  const done = chain.then(run, run);
  chain = done.catch(() => {});
  await done;
}

export function disconnect() {
  cfg = null;
  key = null;
  hubLast = null;
  saveCfg();
  clearTimeout(debounce);
  dirty = false;
  setStatus({ kind: "off", text: "On this device", last: undefined, detail: undefined });
}

/** This device's sync key, salt and rounds (for sealing backups), or null when it isn't unlocked. */
export async function deviceKey(): Promise<{ key: CryptoKey; salt: string; iter: number } | null> {
  if (!cfg?.key || !cfg.salt) return null;
  return { key: await getKey(), salt: cfg.salt, iter: cfg.iter ?? ITERATIONS };
}

/** There's data to open with the passphrase (not a first device). */
export const hasRemote = () => hubFound;

