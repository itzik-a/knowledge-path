/* Cross-device sync through the sync service (hub-sync's /x/finance, PLAN.md §43) or, before that, one private
   GitHub Gist (same pattern as piano-path, workout-path and feed-path), with the file encrypted (src/lib/crypto.ts):
   either only ever holds ciphertext. On the service the same envelope is kept as one versioned text: a write names
   the version it started from (a stale one gets 409, reads again and merges), and open devices hear of a change at
   once (whenExtraChanged). Move to the sync service switches a gist device; the others follow by themselves on their
   next sync when signed in to the service (followService), with the same passphrase and key. Delete the old gist
   removes it once every device moved.

   - The token (classic, `gist` scope only) is pasted once per device; the passphrase is typed once per device
     and turned into a key. Both are kept sealed with the PIN (src/finance/state/lock.ts: syncCfg / saveSyncCfg), in
     memory only while Finance is open, never the passphrase. Neither is ever in the code, the repo or the vault.
   - The gist and its file are Finance Path's own (finance-path.json, same format), so both apps can sync to it.
   - Connecting is two steps: probe(token) finds the gist by filename (or not); then unlock(passphrase) opens
     it (or creates it, encrypted with a new random salt).
   - Each sync: read the gist, decrypt, merge with local (src/lib/merge.ts), encrypt and write back if anything changed.
   - Runs on start, after a local change (2 s after the first, then at most once a minute while editing), when the app
     comes back into view, when the network returns, and every 2 minutes while visible. Reads send the last ETag,
     so an unchanged gist answers 304, which doesn't count toward GitHub's hourly limit. */
import { useSyncExternalStore } from "react";
import { cryptoReady, decrypt, deriveKey, encrypt, importKey, ITERATIONS, newSalt, readEnvelope, WrongKey } from "../lib/crypto";
import { merge, serialize } from "../lib/merge";
import { applyRecurring, onlyExamples } from "./actions";
import { getState, isStateOpen, normalize, onLocalChange, replaceState, type AppState } from "./store";
import { saveSyncCfg, syncCfg, type SyncCfg } from "./lock";
import { HubError, extraGet, extraPut, hubConfig, whenExtraChanged } from "../../state/hubsync";

/** Finance's name on the sync service. */
const NAME = "finance";

const FILE = "finance-path.json";
const DESC = "Finance Path data (encrypted)";
const API = "https://api.github.com";

export const TOKEN_URL =
  "https://github.com/settings/tokens/new?scopes=gist&description=" + encodeURIComponent("Knowledge Hub Finance");

type Cfg = SyncCfg;

export interface SyncStatus {
  kind: "off" | "busy" | "pending" | "ok" | "error" | "offline" | "locked";
  /** short, for the pill */
  text: string;
  /** what went wrong, in full (shown in the Data & settings sheet) */
  detail?: string;
  /** automatic syncs wait until then (GitHub asked us to back off) */
  retryAt?: number;
  last?: number;
  gistId?: string;
  quota?: { remaining: number; limit: number; reset: number };
}

// ── status store ──────────────────────────────────────────────

let cfg: Cfg | null = null;
let key: CryptoKey | null = null;
let status: SyncStatus = { kind: "off", text: "On this device" };
const listeners = new Set<() => void>();

function setStatus(s: Partial<SyncStatus>) {
  status = { ...status, ...s, gistId: cfg?.gistId };
  listeners.forEach((l) => l());
}

export function useSyncStatus() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => status);
}

function saveCfg() { void saveSyncCfg(cfg); }

const onHub = () => cfg?.via === "hub";
/** This device is signed in to the sync service (Vault & settings → Sync service). */
export const serviceAvailable = () => !!hubConfig()?.session;

/** Counts opens and locks, so a sync that started before a lock stops at its next step. */
let gen = 0;

/** Finance opened: the connection comes out of the lock, and a sync starts. */
export function openSync() {
  gen++;
  cfg = syncCfg();
  key = null;
  lastRead = null;
  hubLast = null;
  checkedService = false;
  status = !cfg ? { kind: "off", text: "On this device" } : !cfg.key ? { kind: "locked", text: "Passphrase needed" } : { kind: "busy", text: "Connecting…" };
  setStatus({});
  if (cfg?.key) void syncNow();
  else if (cfg?.via === "hub") void extraGet(NAME).then((r) => { hubFound = !!r.body; setStatus({}); }).catch(() => {});
}

/** Finance locked: forget the connection in memory (it stays sealed), stop syncing. */
export function closeSync() {
  gen++;
  cfg = null;
  key = null;
  lastRead = null;
  hubLast = null;
  clearTimeout(debounce);
  dirty = false;
  setStatus({ kind: "off", text: "Locked", last: undefined, detail: undefined, retryAt: undefined });
}

async function getKey(): Promise<CryptoKey> {
  if (!key) key = await importKey(cfg!.key!);
  return key;
}

// ── GitHub API ────────────────────────────────────────────────

class HttpError extends Error {
  status: number; ghMessage: string; headers: Headers;
  constructor(status: number, ghMessage: string, headers: Headers) { super(`GitHub ${status}: ${ghMessage}`); this.status = status; this.ghMessage = ghMessage; this.headers = headers; }
}

/** The gist's file isn't what we expect (not encrypted by this app, or encrypted with another passphrase). */
class Locked extends Error {}

const num = (h: Headers, name: string) => { const v = h.get(name); return v == null || v === "" ? null : Number(v); };

function noteQuota(h: Headers) {
  const remaining = num(h, "x-ratelimit-remaining"), limit = num(h, "x-ratelimit-limit"), reset = num(h, "x-ratelimit-reset");
  if (remaining != null && limit != null && reset != null) status = { ...status, quota: { remaining, limit, reset: reset * 1000 } };
}

async function ghFetch(path: string, init: RequestInit = {}, extra: Record<string, string> = {}, token = cfg!.token): Promise<Response> {
  const res = await fetch(API + path, {
    ...init,
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...extra,
    },
  });
  noteQuota(res.headers);
  if (!res.ok && res.status !== 304) {
    let msg = res.statusText;
    try { msg = (await res.json()).message || msg; } catch { /* not JSON */ }
    throw new HttpError(res.status, msg, res.headers);
  }
  return res;
}

const gh = async <T,>(path: string, init: RequestInit = {}, token?: string): Promise<T> => (await ghFetch(path, init, {}, token)).json() as Promise<T>;

interface GistFile { content?: string; truncated?: boolean; raw_url?: string }
interface Gist { id: string; files: Record<string, GistFile | undefined> }

/** The gist holding FILE, found by filename (so every device finds the same one). */
async function findGist(token: string): Promise<string | undefined> {
  for (let page = 1; page <= 10; page++) {
    const list = await gh<Gist[]>(`/gists?per_page=100&page=${page}`, {}, token);
    const hit = list.find((g) => g.files[FILE]);
    if (hit) return hit.id;
    if (list.length < 100) break;
  }
  return undefined;
}

async function fileText(f: GistFile): Promise<string> {
  if (f.truncated && f.raw_url) return (await fetch(f.raw_url, { cache: "no-store" })).text();
  return f.content ?? "";
}

/** The gist as last read or written: its ETag and our file's *plain* text (after decrypting). */
let lastRead: { gistId: string; etag: string; text: string } | null = null;

async function readGist(): Promise<AppState | null> {
  const gistId = cfg!.gistId!;
  const known = lastRead?.gistId === gistId ? lastRead : null;
  const res = await ghFetch(`/gists/${gistId}`, {}, known ? { "If-None-Match": known.etag } : {});
  let text: string;
  if (res.status === 304 && known) {
    text = known.text;
  } else {
    const g = (await res.json()) as Gist;
    const f = g.files[FILE];
    if (!f) { lastRead = null; return null; }
    const env = readEnvelope(await fileText(f));
    if (!env) throw new Locked("The file in the gist isn't Finance Path's encrypted data.");
    if (env.salt !== cfg!.salt) throw new Locked("The data in the gist was encrypted with another passphrase (it was changed on another device). Enter the passphrase again.");
    text = await decrypt(await getKey(), env);
    const etag = res.headers.get("etag");
    lastRead = etag ? { gistId, etag, text } : null;
  }
  try { return normalize(JSON.parse(text)); } catch { return null; }
}

async function writeGist(s: AppState) {
  const gistId = cfg!.gistId!;
  const text = serialize(s);
  const env = await encrypt(await getKey(), cfg!.salt!, cfg!.iter ?? ITERATIONS, text);
  const res = await ghFetch(`/gists/${gistId}`, { method: "PATCH", body: JSON.stringify({ files: { [FILE]: { content: JSON.stringify(env) } } }) });
  const etag = res.headers.get("etag");
  lastRead = etag ? { gistId, etag, text } : null;
}

// ── the sync service ──────────────────────────────────────────

/** The service's version as last read or written, and its plain text. */
let hubLast: { ver: number; text: string } | null = null;
/** Another device wrote between this one's read and its write: read again and merge. */
class Conflict extends Error {}

async function readHub(): Promise<AppState | null> {
  const r = await extraGet(NAME, hubLast?.ver);
  let text: string;
  if (r.body === undefined && hubLast && r.ver === hubLast.ver) text = hubLast.text;
  else if (!r.body) { hubLast = { ver: r.ver, text: "" }; return null; }
  else {
    const env = readEnvelope(r.body);
    if (!env) throw new Locked("The data on the sync service isn't Finance's encrypted data.");
    if (env.salt !== cfg!.salt) throw new Locked("Finance's data on the sync service was encrypted with another passphrase (it was changed on another device). Enter the passphrase again.");
    text = await decrypt(await getKey(), env);
    hubLast = { ver: r.ver, text };
  }
  try { return normalize(JSON.parse(text)); } catch { return null; }
}

async function writeHub(s: AppState) {
  const text = serialize(s);
  const env = await encrypt(await getKey(), cfg!.salt!, cfg!.iter ?? ITERATIONS, text);
  try {
    const r = await extraPut(NAME, JSON.stringify(env), hubLast?.ver ?? 0);
    hubLast = { ver: r.ver, text };
  } catch (e) {
    if (e instanceof HubError && e.status === 409) { hubLast = null; throw new Conflict(); }
    throw e;
  }
}

const readRemote = () => (onHub() ? readHub() : readGist());
const writeRemote = (s: AppState) => (onHub() ? writeHub(s) : writeGist(s));

/** A gist device signed in to the sync service, where Finance's data already is (another device moved it) and
    this device's passphrase opens it: switch to it, keeping the key. Data it doesn't open (another passphrase, or
    examples started there) isn't followed: Move to the sync service says so and offers to replace it. Once per opening
    unless `force` (the gist is gone). */
let checkedService = false;
async function followService(force = false): Promise<boolean> {
  if (!cfg?.key || onHub() || (checkedService && !force) || !serviceAvailable()) return false;
  checkedService = true;
  const r = await extraGet(NAME).catch(() => null);
  const env = r?.body ? readEnvelope(r.body) : null;
  if (!env || env.salt !== cfg.salt) return false;
  cfg = { token: "", key: cfg.key, salt: cfg.salt, iter: cfg.iter, via: "hub", old: cfg.gistId ? { token: cfg.token, gistId: cfg.gistId } : cfg.old };
  key = null; hubLast = null; lastRead = null;
  saveCfg();
  return true;
}

// ── sync loop ─────────────────────────────────────────────────

let chain: Promise<void> = Promise.resolve();
let dirty = false;
let debounce: ReturnType<typeof setTimeout> | undefined;
const PUSH_GAP_MS = 60_000;
let lastPush = 0;
let slowDowns = 0;

const hhmm = (t: number) => new Date(t).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });

export function syncNow(manual = false): Promise<void> {
  const run = () => doSync(manual);
  chain = chain.then(run, run);
  return chain;
}

function explain(e: HttpError): Pick<SyncStatus, "text" | "detail" | "retryAt"> {
  const said = `GitHub says: "${e.ghMessage}".`;
  const h = e.headers;
  const remaining = num(h, "x-ratelimit-remaining");
  const reset = num(h, "x-ratelimit-reset");
  const retryAfter = num(h, "retry-after");
  const scopes = h.get("x-oauth-scopes");
  if (e.status === 401) {
    return { text: "Sync token rejected", detail: `${said} The token may have expired or been revoked. Disconnect, then connect again with a new token.` };
  }
  if ((e.status === 403 || e.status === 429) && remaining === 0 && reset) {
    const at = reset * 1000;
    return {
      text: `GitHub limit hit · back at ${hhmm(at)}`,
      detail: `${said} This hour's GitHub requests are used up. They're shared by every app using your GitHub account (the hub's vault, Training's watch files, Finance Path and Piano Path too). Sync starts again by itself at ${hhmm(at)}; everything is saved on this device meanwhile.`,
      retryAt: at,
    };
  }
  if (e.status === 429 || (e.status === 403 && (retryAfter != null || /rate limit|abuse/i.test(e.ghMessage)))) {
    const wait = retryAfter != null ? retryAfter * 1000 : Math.min(15, 2 ** slowDowns) * 60_000;
    if (retryAfter == null) slowDowns++;
    const at = Date.now() + wait;
    return {
      text: `GitHub asked to slow down · retry at ${hhmm(at)}`,
      detail: `${said} This is GitHub's short-term limit on how often an account can write, not the hourly one. Sync tries again at ${hhmm(at)}; everything is saved on this device meanwhile.`,
      retryAt: at,
    };
  }
  if (e.status === 403 && scopes != null && !scopes.split(",").map((x) => x.trim()).includes("gist")) {
    return { text: "Token can't use gists", detail: `${said} This token's permissions are: ${scopes || "none"}. Make a classic token with the gist scope, then disconnect and connect again with it.` };
  }
  if (e.status >= 500) return { text: `GitHub is having trouble (${e.status})`, detail: `${said} Sync tries again in a couple of minutes.` };
  return { text: `Sync failed (${e.status})`, detail: said };
}

async function doSync(manual = false) {
  if (!cfg?.key || (!cfg.gistId && !onHub())) return;
  if (!manual && status.retryAt && Date.now() < status.retryAt) { schedule(status.retryAt - Date.now() + 1000); return; }
  if (!navigator.onLine) { setStatus({ kind: "offline", text: "Offline · saved here" }); return; }
  setStatus({ kind: "busy", text: "Syncing…" });
  const g = gen;
  const wasDirty = dirty;
  dirty = false;
  try {
    await followService();
    for (let attempt = 0; ; attempt++) {
      try {
        let remote: AppState | null;
        try {
          remote = await readRemote();
        } catch (e) {
          // the gist was deleted: Finance moved to the sync service (follow it), else say so; never a new gist, which
          // would split the data in two
          if (!onHub() && e instanceof HttpError && e.status === 404) {
            if (await followService(true)) remote = await readRemote();
            else throw new Gone();
          } else throw e;
        }
        if (g !== gen || !isStateOpen()) return; // Finance locked meanwhile: its state isn't in memory, never write it
        const local = getState();
        const merged = remote ? (takeRemote ? remote : merge(local, remote)) : local;
        if (remote) takeRemote = false;
        if (serialize(merged) !== serialize(local)) { replaceState(merged); applyRecurring(); }
        const now = getState();
        if (!remote || serialize(now) !== serialize(remote)) { await writeRemote(now); lastPush = Date.now(); }
        break;
      } catch (e) {
        if (e instanceof Conflict && attempt < 3) continue; // another device wrote meanwhile: read it and merge
        throw e;
      }
    }
    slowDowns = 0;
    if (g !== gen) return;
    setStatus({ kind: "ok", text: "Synced", detail: undefined, retryAt: undefined, last: Date.now() });
  } catch (e) {
    if (g !== gen) return;
    if (wasDirty) dirty = true;
    if (e instanceof Locked || e instanceof WrongKey) {
      if (cfg) { delete cfg.key; key = null; saveCfg(); }
      setStatus({ kind: "locked", text: "Passphrase needed", detail: e instanceof WrongKey ? "The saved key no longer opens Finance's data. Enter the passphrase again." : e.message, retryAt: undefined });
    } else if (e instanceof Gone) {
      setStatus({ kind: "error", text: "The gist is gone", detail: "Finance's gist was deleted: it syncs through your sync service now. Sign in to it on this device (Vault & settings → Sync service), and Finance follows. Everything is saved here meanwhile.", retryAt: undefined });
    } else if (e instanceof HubError) {
      console.warn("[sync]", e.message);
      if (e.status === 0) setStatus({ kind: "offline", text: "Can't reach the sync service · saved here", detail: "Changes are saved on this device and sync when it's reachable again.", retryAt: undefined });
      else if (e.status === 401) setStatus({ kind: "error", text: "Signed out of the sync service", detail: "Sign in again in Vault & settings → Sync service; Finance syncs again after that. Everything is saved here meanwhile.", retryAt: undefined });
      else setStatus({ kind: "error", text: `Sync failed (${e.status})`, detail: `The sync service says: "${e.message}".`, retryAt: undefined });
    } else if (e instanceof HttpError) {
      console.warn("[sync]", e.message);
      const x = explain(e);
      setStatus({ kind: "error", detail: undefined, retryAt: undefined, ...x });
      if (x.retryAt) schedule(x.retryAt - Date.now() + 1000);
    } else {
      console.warn("[sync]", e);
      setStatus({ kind: "offline", text: onHub() ? "Can't reach the sync service · saved here" : "Can't reach GitHub · saved here", retryAt: undefined, detail: "Couldn't reach it (offline, or the connection dropped). Changes are saved on this device and sync when it's reachable again." });
    }
  }
}

/** The gist was deleted and this device isn't signed in to the sync service. */
class Gone extends Error {}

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
    if (status.retryAt && Date.now() < status.retryAt) { schedule(status.retryAt - Date.now() + 1000); return; }
    setStatus({ kind: "pending", text: "Saved here · syncing soon" });
    // GitHub limits how often an account writes; the service doesn't
    schedule(onHub() ? 2000 : Math.max(2000, lastPush + PUSH_GAP_MS - Date.now()));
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
    if ((name === NAME || name === "*") && cfg?.key && onHub() && document.visibilityState === "visible" && status.kind !== "busy") void syncNow();
  });
  setInterval(() => {
    if (cfg?.key && document.visibilityState === "visible" && status.kind !== "busy") void syncNow();
  }, 120_000);

}

// ── connecting ────────────────────────────────────────────────

async function createGist(): Promise<string> {
  const env = await encrypt(await getKey(), cfg!.salt!, cfg!.iter ?? ITERATIONS, serialize(getState()));
  const g = await gh<Gist>("/gists", { method: "POST", body: JSON.stringify({ description: DESC, public: false, files: { [FILE]: { content: JSON.stringify(env) } } }) });
  return g.id;
}

const tokenError = (e: unknown) =>
  e instanceof HttpError && e.status === 401 ? new Error("GitHub didn't accept that token. Check it was copied in full and has the gist scope.")
  : e instanceof HttpError ? new Error(explain(e).detail ?? e.message)
  : new Error("Couldn't reach GitHub. Check the connection and try again.");

/** Step 1: check the token and look for the gist. `found`: there is encrypted data already (another device). */
export async function probe(token: string): Promise<{ found: boolean }> {
  if (!cryptoReady()) throw new Error("Encryption isn't available on this page. Open the app from its https address (not the local network one).");
  const t = token.trim();
  let gistId: string | undefined;
  try { gistId = await findGist(t); } catch (e) { throw tokenError(e); }
  cfg = { token: t, gistId };
  saveCfg();
  setStatus({ kind: "locked", text: "Passphrase needed", detail: undefined });
  return { found: !!gistId };
}

/** Whether the sync service has Finance's data already (set by connectService and followService). */
let hubFound = false;
/** The next sync takes the synced data as it is instead of merging: this device had only examples when it connected
    to data that was there already (so they don't join the real data everywhere). */
let takeRemote = false;

/** The sync service has Finance data this device's passphrase doesn't open (another passphrase, or data started
    there by mistake): moveToService(true) replaces it. */
export class ServiceHasOther extends Error {}

/** Sync through the sync service (this device is signed in to it): step one, like probe. `found`: another device's
    data is there, opened with its passphrase next; else the passphrase chosen next encrypts this device's. */
export async function connectService(): Promise<{ found: boolean }> {
  if (!cryptoReady()) throw new Error("Encryption isn't available on this page. Open the app from its https address (not the local network one).");
  if (!serviceAvailable()) throw new Error("Sign in to the sync service first (Vault & settings → Sync service).");
  const r = await extraGet(NAME);
  hubFound = !!r.body;
  cfg = { token: "", via: "hub" };
  hubLast = null;
  saveCfg();
  setStatus({ kind: "locked", text: "Passphrase needed", detail: undefined });
  return { found: hubFound };
}

/** Step 2: open the data with the passphrase (or start it, encrypted with it). Resolves after the first sync. */
export async function unlock(passphrase: string) {
  if (!cfg) throw new Error("Connect with a token first.");
  // Status stays "locked" until the key works, so the passphrase form (and its error) stays on screen.
  try {
    if (cfg.via === "hub") {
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
    } else if (cfg.gistId) {
      const g = await gh<Gist>(`/gists/${cfg.gistId}`);
      const f = g.files[FILE];
      const env = f ? readEnvelope(await fileText(f)) : null;
      if (!env) throw new Error("The gist's file isn't Finance Path's encrypted data.");
      const d = await deriveKey(passphrase, env.salt, env.iter);
      await decrypt(d.key, env); // throws WrongKey
      cfg.key = d.raw; cfg.salt = env.salt; cfg.iter = env.iter; key = d.key;
      takeRemote = onlyExamples(getState());
      saveCfg();
    } else {
      const salt = newSalt();
      const d = await deriveKey(passphrase, salt);
      cfg.key = d.raw; cfg.salt = salt; cfg.iter = ITERATIONS; key = d.key;
      cfg.gistId = await createGist();
      saveCfg();
    }
  } catch (e) {
    if (e instanceof WrongKey) throw new Error("That passphrase doesn't open your data. Check it and try again.");
    if (e instanceof HttpError) throw tokenError(e);
    if (e instanceof Conflict) throw new Error("Another device started Finance's sync on the service meanwhile: enter the passphrase you chose there.");
    if (e instanceof HubError) throw new Error(e.status === 0 ? "Couldn't reach the sync service. Check the connection and try again." : e.message);
    throw e;
  }
  lastRead = null;
  await syncNow(true);
}

/** Move this device's sync from the gist to the sync service, with the same passphrase and key: the gist's latest
    comes in first, then everything goes to the service (merged with what's there, if another device moved first).
    The gist stays until Delete the old gist; other devices follow by themselves (followService). */
export async function moveToService(replace = false): Promise<void> {
  if (!cfg?.key || !cfg.gistId) throw new Error("Finance isn't syncing with a gist on this device.");
  if (!serviceAvailable()) throw new Error("Sign in to the sync service first (Vault & settings → Sync service).");
  await syncNow(true);
  if (status.kind !== "ok") throw new Error(`The gist didn't sync first: ${status.detail ?? status.text}`);
  const there = await extraGet(NAME);
  const env = there.body ? readEnvelope(there.body) : null;
  const other = !!there.body && (!env || env.salt !== cfg.salt);
  if (other && !replace) throw new ServiceHasOther("The sync service already has Finance data that your passphrase doesn't open (another passphrase, or data started there with \"Sync through the sync service\").");
  cfg = { token: "", key: cfg.key, salt: cfg.salt, iter: cfg.iter, via: "hub", old: { token: cfg.token, gistId: cfg.gistId } };
  key = null; hubLast = null; lastRead = null;
  saveCfg();
  if (other) { hubLast = { ver: there.ver, text: "" }; await writeHub(getState()); } // replaced: this device's data, from the gist
  await syncNow(true);
  if (status.kind !== "ok") throw new Error(status.detail ?? status.text);
}

/** The gist Finance moved from, while it's kept. */
export const oldGist = () => (onHub() ? cfg?.old ?? null : null);

/** Delete the gist Finance moved from (every device should have synced once since the move). */
export async function deleteOldGist(): Promise<void> {
  const o = cfg?.old;
  if (!o) return;
  try { await ghFetch(`/gists/${o.gistId}`, { method: "DELETE" }, {}, o.token); }
  catch (e) { if (!(e instanceof HttpError && e.status === 404)) throw tokenError(e); }
  delete cfg!.old;
  saveCfg();
  setStatus({});
}

/** Encrypt everything again with a new passphrase (new salt). Other devices will ask for it on their next sync. */
export async function changePassphrase(passphrase: string) {
  if (!cfg?.key || (!cfg.gistId && !onHub())) throw new Error("Not connected.");
  await syncNow(true); // bring in what's there first
  const salt = newSalt();
  const d = await deriveKey(passphrase, salt);
  cfg.key = d.raw; cfg.salt = salt; cfg.iter = ITERATIONS; key = d.key;
  saveCfg();
  await writeRemote(getState());
  setStatus({ kind: "ok", text: "Synced", last: Date.now(), detail: undefined });
}

export function disconnect() {
  cfg = null;
  key = null;
  lastRead = null;
  saveCfg();
  clearTimeout(debounce);
  dirty = false;
  setStatus({ kind: "off", text: "On this device", last: undefined, detail: undefined, retryAt: undefined, quota: undefined });
}

/** This device's sync key, salt and rounds (for sealing backups), or null when it isn't unlocked. */
export async function deviceKey(): Promise<{ key: CryptoKey; salt: string; iter: number } | null> {
  if (!cfg?.key || !cfg.salt) return null;
  return { key: await getKey(), salt: cfg.salt, iter: cfg.iter ?? ITERATIONS };
}

export const hasToken = () => !!cfg;
/** There's data to open with the passphrase (not a first device). */
export const hasRemote = () => (onHub() ? hubFound : !!cfg?.gistId);
/** Where this device syncs Finance. */
export const syncsVia = (): "hub" | "gist" | null => (!cfg ? null : onHub() ? "hub" : "gist");

/** Use a connection Finance Path already has in this browser: with its key no passphrase is asked; with only the
    token it's like pasting it (the passphrase comes next). */
export async function adopt(c: Cfg) {
  if (!c.key || !c.gistId || !c.salt) { await probe(c.token); return; }
  if (!cryptoReady()) throw new Error("Encryption isn't available on this page. Open the app from its https address (not the local network one).");
  gen++;
  cfg = { ...c };
  key = null;
  lastRead = null;
  saveCfg();
  setStatus({ kind: "busy", text: "Connecting…", detail: undefined });
  await syncNow(true);
}
