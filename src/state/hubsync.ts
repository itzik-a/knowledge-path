/* The vault through Knowledge Hub's own sync service, hub-sync (PLAN.md §43, milestones 171–174; the service is
   ~/Documents/Projects/hub-sync). Everything leaves this device sealed (shared/sealed.ts); the service sees ids,
   sizes and times.

   - **Signing in**: a passkey (Face ID / Touch ID), or a short code from a device that's signed in (the Mac app's
     window can't use passkeys). The session is a secret on this device (src/lib/secrets.ts, "knowledgePath.hubSync").
   - **The vault key**: wrapped with the passphrase on the service; opened once per device into two keys kept in
     IndexedDB that can't be read out (meta "vaultKeys").
   - **The mirror** (meta "hubMirror"): what this device knows of the service: the last change number and, per
     file id, its version and path (and a big file's manifest). `serviceRemote` puts it behind the sync engine's
     `Remote` (src/lib/vaultsync.ts), so merges, conflict copies and `sent` work as they did with GitHub: the change
     number is the "head", the mirror the "tree", a file's "sha" is `<id>.<version>`.
   - **Big files**: a manifest in the vault and sealed chunks in R2.
   - **Live**: while the app is in front, a WebSocket says when another device changed something. */
import { useSyncExternalStore } from "react";
import { getSecret, setSecret } from "../lib/secrets";
import { getPassphrase } from "../lib/passphrase";
import { patientFetch } from "../lib/patient";
import { getMeta, setMeta } from "./db";
import { isSynced } from "../../shared/vault.ts";
import type { Pass } from "../../shared/private.ts";
import {
  CHUNK, fileIdOf, keysFrom, manifestText, newFid, newMaster, openChunk, openFileBody, readManifest, sealChunk, sealFileBody, unwrapMaster, wrapMaster,
  type VaultKeys,
} from "../../shared/sealed.ts";
import { Moved, type Head, type Remote, type TreeEntry } from "../lib/vaultsync";

/** The biggest file the sync service takes (sent in 8 MiB chunks; R2's free 10 GB is the real bound). */
export const HUB_FILE_LIMIT = 512 * 1024 * 1024;
export const HUB_SYNC_URL = "https://hub-sync.knowledge-hub-worker-ia.workers.dev";
const LS = "knowledgePath.hubSync";

// ── this device's connection ──────────────────────────────────
export interface HubCfg {
  url: string;
  session: string;
  /** this session's id (to tell my own changes from others' on the live connection) */
  id: string;
  name: string;
  /** this device keeps its vault here (not on GitHub) */
  active?: boolean;
}
const ls = new Set<() => void>();
let cfgCache: HubCfg | null | undefined;
export function hubConfig(): HubCfg | null {
  if (cfgCache === undefined) {
    try { cfgCache = JSON.parse(getSecret(LS) || "null") as HubCfg | null; } catch { cfgCache = null; }
  }
  return cfgCache;
}
export async function setHubConfig(c: HubCfg | null) {
  cfgCache = c;
  await setSecret(LS, c ? JSON.stringify(c) : null);
  ls.forEach((l) => l());
}
export const useHubConfig = () => useSyncExternalStore((l) => { ls.add(l); return () => { ls.delete(l); }; }, hubConfig);
/** This device syncs through the service. */
export const hubActive = () => !!hubConfig()?.active;

export function deviceName(): string {
  if ("__TAURI_INTERNALS__" in window) return "Mac app";
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "iPad";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : "Safari";
  return /Macintosh/.test(ua) ? `Mac (${browser})` : browser;
}

// ── calling the service ───────────────────────────────────────
export class HubError extends Error {
  status: number;
  constructor(msg: string, status: number) { super(msg); this.status = status; }
}

/** Where a 401 is about what was given (a wrong code or passkey), not about this device's sign-in. The service says 403
    there since 2026-12-25; until then a wrong setup code for a roll-back signed the device out. */
const ABOUT_CODE = ["/auth/pair/finish", "/auth/register/finish", "/auth/restore-to"];

export type Api = <T = any>(method: string, path: string, body?: unknown, opts?: { raw?: boolean; keepalive?: boolean }) => Promise<T>;

export function hubApi(cfg: Pick<HubCfg, "url"> & { session?: string } = hubConfig() ?? { url: HUB_SYNC_URL }): Api {
  return async (method, path, body, opts = {}) => {
    const headers: Record<string, string> = {};
    if (cfg.session) headers.Authorization = `Bearer ${cfg.session}`;
    let payload: BodyInit | undefined;
    if (body instanceof Uint8Array) payload = body as unknown as BodyInit;
    else if (body !== undefined) { headers["Content-Type"] = "application/json"; payload = JSON.stringify(body); }
    let got: Awaited<ReturnType<typeof patientFetch>>;
    try {
      got = await patientFetch(cfg.url + path, { method, headers, body: payload, cache: "no-store", keepalive: opts.keepalive });
    } catch {
      throw new HubError("Can't reach the sync service", 0);
    }
    const { res, bytes } = got;
    if (opts.raw && res.ok) return bytes as never;
    const text = new TextDecoder().decode(bytes);
    let data: any = null;
    try { data = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
    if (!res.ok) {
      if (res.status === 401 && cfg.session && !ABOUT_CODE.includes(path)) signedOut();
      const err = new HubError(data?.error ?? `The sync service answered ${res.status}`, res.status);
      (err as HubError & { data?: unknown }).data = data;
      throw err;
    }
    return data;
  };
}

let onSignedOut: () => void = () => {};
export function whenSignedOut(f: () => void) { onSignedOut = f; }
function signedOut() {
  const c = hubConfig();
  if (c?.session) { void setHubConfig({ ...c, session: "" }); onSignedOut(); }
}
export const signedIn = () => !!hubConfig()?.session;

// ── passkeys ──────────────────────────────────────────────────
const b64u = (b: ArrayBuffer | Uint8Array) => {
  const bytes = b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

export const passkeysWork = () => typeof window !== "undefined" && !!window.PublicKeyCredential && !("__TAURI_INTERNALS__" in window);

async function makePasskey(begin: { challenge: string; user?: string; exclude?: string[] }) {
  let cred: PublicKeyCredential | null;
  try {
    cred = (await navigator.credentials.create({
      publicKey: {
        challenge: unb64u(begin.challenge) as BufferSource,
        rp: { name: "Knowledge Hub", id: location.hostname },
        user: { id: unb64u(begin.user ?? "") as BufferSource, name: "Knowledge Hub", displayName: "Knowledge Hub" },
        pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
        authenticatorSelection: { residentKey: "required", userVerification: "required" },
        attestation: "none",
        excludeCredentials: (begin.exclude ?? []).map((id) => ({ type: "public-key" as const, id: unb64u(id) as BufferSource })),
        timeout: 120_000,
      },
    })) as PublicKeyCredential | null;
  } catch (e) { throw passkeyError(e, "made"); }
  if (!cred) throw new Error("No passkey was made");
  const r = cred.response as AuthenticatorAttestationResponse;
  return { id: cred.id, clientDataJSON: b64u(r.clientDataJSON), attestationObject: b64u(r.attestationObject) };
}

async function usePasskey(challenge: string) {
  let cred: PublicKeyCredential | null;
  try {
    cred = (await navigator.credentials.get({
      publicKey: { challenge: unb64u(challenge) as BufferSource, rpId: location.hostname, userVerification: "required", timeout: 120_000 },
    })) as PublicKeyCredential | null;
  } catch (e) { throw passkeyError(e, "used"); }
  if (!cred) throw new Error("No passkey was chosen");
  const r = cred.response as AuthenticatorAssertionResponse;
  return { id: cred.id, clientDataJSON: b64u(r.clientDataJSON), authenticatorData: b64u(r.authenticatorData), signature: b64u(r.signature) };
}

/** The browser's passkey errors in words. */
function passkeyError(e: unknown, what: "made" | "used"): Error {
  const name = (e as DOMException)?.name;
  if (name === "NotAllowedError") return new Error(`No passkey was ${what}: it was cancelled, took too long, or the browser wanted it straight from a tap. Try again.`);
  if (name === "InvalidStateError") return new Error("This device already has a passkey for your vault: sign in with it.");
  if (name === "SecurityError") return new Error("Passkeys work only at the app's own address (minervault-hub.pages.dev).");
  return e instanceof Error ? e : new Error(String(e));
}

async function startSession(s: { session: string; id: string }, name: string) {
  const prev = hubConfig();
  await setHubConfig({ url: prev?.url ?? HUB_SYNC_URL, session: s.session, id: s.id, name, active: prev?.active });
}

/** A challenge from the service, fetched one tap before the passkey: Safari wants a passkey asked for straight from
 *  a tap, and a request to the service in between can lose it. The service keeps a challenge 5 minutes. */
export interface Begun { challengeId: string; challenge: string; user?: string; exclude?: string[]; at: number }
const CHALLENGE_MS = 4 * 60_000;
export const freshChallenge = (b: Begun | null): b is Begun => !!b && Date.now() - b.at < CHALLENGE_MS;

/** Step one of a new passkey: with the setup code (the first passkey), the recovery code, or (null) this signed-in
 *  device's session (another passkey). Checks the code. */
export async function beginRegister(how: { setupCode: string } | { recoveryCode: string } | null): Promise<Begun> {
  const api = how ? hubApi({ url: HUB_SYNC_URL }) : hubApi();
  return { ...(await api<Omit<Begun, "at">>("POST", "/auth/register/begin", how ?? {})), at: Date.now() };
}

/** Step two, called straight from the tap: makes the passkey first, then tells the service. With the setup or
 *  recovery code this signs the device in, and the new recovery code is shown (`useNewRecoveryCode`) before the
 *  section changes to signed in. */
export async function finishRegister(begin: Begun, how: "code" | "add"): Promise<void> {
  const credential = await makePasskey(begin);
  const name = deviceName();
  if (how === "add") {
    await hubApi()("POST", "/auth/register/finish", { challengeId: begin.challengeId, credential, passkeyName: name });
    return;
  }
  const r = await hubApi({ url: HUB_SYNC_URL })<{ session: string; id: string; recoveryCode: string }>("POST", "/auth/register/finish", { challengeId: begin.challengeId, credential, name, passkeyName: name });
  showRecoveryCode(r.recoveryCode);
  await startSession(r, name);
}

export async function beginLogin(): Promise<Begun> {
  return { ...(await hubApi({ url: HUB_SYNC_URL })<Omit<Begun, "at">>("POST", "/auth/login/begin", {})), at: Date.now() };
}

/** Signs in with a passkey: the passkey is asked for first thing, so call it straight from the tap. */
export async function finishLogin(begin: Begun): Promise<void> {
  const credential = await usePasskey(begin.challenge);
  const name = deviceName();
  await startSession(await hubApi({ url: HUB_SYNC_URL })("POST", "/auth/login/finish", { challengeId: begin.challengeId, credential, name }), name);
}

export async function signInWithCode(code: string): Promise<void> {
  const name = deviceName();
  await startSession(await hubApi({ url: HUB_SYNC_URL })("POST", "/auth/pair/finish", { code, name }), name);
}

// The recovery code just made, until "I've kept it": outside the component, which unmounts when the device signs in.
let recoveryCode: string | null = null;
const recoveryListeners = new Set<() => void>();
export function showRecoveryCode(code: string | null) { recoveryCode = code; recoveryListeners.forEach((f) => f()); }
export const useNewRecoveryCode = () => useSyncExternalStore((f) => { recoveryListeners.add(f); return () => { recoveryListeners.delete(f); }; }, () => recoveryCode);

/** What a code signs in to: this app (null), or one of the others, which gets only its own data (hub-sync's `APPS`).
    A code works on the page it was made for and nowhere else. */
export type PairApp = "piano" | "language" | null;
export const PAIR_APPS: { id: PairApp; label: string; where: string }[] = [
  { id: null, label: "Knowledge Hub", where: "Vault & sync → Sync service" },
  { id: "piano", label: "Piano Path", where: "its sync settings" },
  { id: "language", label: "Language Path", where: "its sync settings" },
];
export const pairCode = (app: PairApp) => hubApi()<{ code: string; minutes: number }>("POST", "/auth/pair/begin", app ? { app } : {});
export const newRecoveryCode = async () => (await hubApi()<{ recoveryCode: string }>("POST", "/auth/recovery", {})).recoveryCode;
export interface SessionInfo { id: string; name: string; created: number; used: number; current: boolean }
export const listSessions = async () => (await hubApi()<{ sessions: SessionInfo[] }>("GET", "/auth/sessions")).sessions;
export const signOutSession = (id: string) => hubApi()("DELETE", `/auth/sessions/${encodeURIComponent(id)}`);
export interface PasskeyInfo { id: string; name: string; created: number; used: number }
export const listPasskeys = async () => (await hubApi()<{ passkeys: PasskeyInfo[] }>("GET", "/auth/passkeys")).passkeys;
export const removePasskey = (id: string) => hubApi()("DELETE", `/auth/passkeys/${encodeURIComponent(id)}`);
/** Roll the whole vault back to `at` (hub-sync's point-in-time recovery; the setup code too). The service restarts,
    so the request itself fails; whether it worked shows in the next sync. An answer from the service means it didn't
    happen (a wrong code, a time too long ago, too many tries, or it couldn't), and is told. */
export async function rollBackTo(at: number, setupCode: string): Promise<void> {
  try { await hubApi()("POST", "/auth/restore-to", { at, setupCode }); }
  catch (e) { if (e instanceof HubError && ((e as HubError & { data?: { error?: string } }).data?.error || (e.status >= 400 && e.status < 500))) throw e; }
}

/** Sign out here: the session ends on the service too; the device's copy of the vault stays. */
export async function signOutHere() {
  try { await hubApi()("DELETE", "/auth/sessions/me"); } catch { /* offline or already out */ }
  stopLive();
  await setHubConfig(null);
  await forgetVaultKeys();
}

// ── the vault key ─────────────────────────────────────────────
// Kept as two CryptoKeys in IndexedDB meta "vaultKeys". WebKit outside Safari (the Mac app's window) can't keep a
// CryptoKey there ("The object can not be cloned"): then the keys stay in memory only and are made again at each
// start from the vault key as wrapped by the passphrase (meta "vaultWrapped", a copy of the service's, so a start
// offline works too) and this device's passphrase.
let keys: VaultKeys | null = null;
let loading: Promise<void> | null = null;
let fetchedAt = 0;

export function loadVaultKeys(): Promise<void> {
  if (keys) return Promise.resolve();
  return (loading ??= (async () => {
    try {
      try {
        const k = await getMeta<VaultKeys>("vaultKeys");
        if (k?.enc && k.ids) { keys = k; return; }
      } catch { /* none */ }
      const copy = getSecret(KEY_COPY);
      if (copy) { keys = await keysFrom(unb64u(copy)); return; }
      const pass = getPassphrase();
      if (!pass) return;
      const kept = await getMeta<string>("vaultWrapped").catch(() => null);
      let master = kept ? await unwrapMaster(kept, pass).catch(() => null) : null;
      if (!master && signedIn() && Date.now() - fetchedAt > 60_000) {
        fetchedAt = Date.now();
        const r = await hubApi()<{ wrapped: string | null }>("GET", "/v/keys").catch(() => null);
        if (r?.wrapped) {
          master = await unwrapMaster(r.wrapped, pass).catch(() => null);
          if (master) await setMeta("vaultWrapped", r.wrapped).catch(() => {});
        }
      }
      if (master) { keys = await keysFrom(master); master.fill(0); }
    } finally { loading = null; }
  })());
}
export const vaultKeys = () => keys;
/** With the PIN lock on, where the browser can't keep the keys themselves (the Mac app's window): the vault key in the
    Keychain, so the vault syncs while the locked notes are locked (PLAN.md §58). It opens no locked note. */
const KEY_COPY = "knowledgePath.vaultKey";
const keysStay = async () => !!(await getMeta<VaultKeys>("vaultKeys").catch(() => null))?.enc;
export async function keepVaultKeyCopy(pass: Pass): Promise<void> {
  if (await keysStay()) return;
  const wrapped = await getMeta<string>("vaultWrapped").catch(() => null);
  const master = wrapped ? await unwrapMaster(wrapped, pass) : null;
  if (master) { await setSecret(KEY_COPY, b64u(master)); master.fill(0); }
}
export const dropVaultKeyCopy = () => setSecret(KEY_COPY, null);
async function keepKeys(k: VaultKeys, wrapped: string, master?: Uint8Array) {
  keys = k;
  await setMeta("vaultWrapped", wrapped);
  if (getSecret(KEY_COPY) && master) await setSecret(KEY_COPY, b64u(master)); // another vault's now
  try { await setMeta("vaultKeys", k); } catch { await setMeta("vaultKeys", null).catch(() => {}); /* in memory only (above) */ }
}
export async function forgetVaultKeys() { keys = null; await dropVaultKeyCopy(); await setMeta("vaultKeys", null); await setMeta("vaultWrapped", null); await setMeta("hubMirror", null); mirror = null; }

/** Where the service's vault is: none yet, "started" (a move made its key and sent nothing yet), or ready. */
export async function serviceVault(): Promise<"none" | "started" | "ready"> {
  const api = hubApi();
  if (!(await api<{ wrapped: string | null }>("GET", "/v/keys")).wrapped) return "none";
  const r = await api<{ changes: unknown[]; more: boolean }>("GET", "/v/changes?since=0");
  return r.changes.length || r.more ? "ready" : "started";
}

/** Open the service's vault key with the passphrase (this device's, or one typed). False when it doesn't open. */
export async function openVaultKey(pass: Pass | null = getPassphrase()): Promise<boolean> {
  if (!pass) return false;
  const { wrapped } = await hubApi()<{ wrapped: string | null }>("GET", "/v/keys");
  if (!wrapped) throw new HubError("The vault isn't on the sync service yet", 404);
  const master = await unwrapMaster(wrapped, pass);
  if (!master) return false;
  await keepKeys(await keysFrom(master), wrapped, master);
  master.fill(0);
  return true;
}

/** A new vault key, wrapped with this device's passphrase, on the service (the move, milestone 175). */
export async function createVaultKey(): Promise<void> {
  const pass = getPassphrase();
  if (!pass) throw new Error("Choose a passphrase first (Locked notes): it opens the vault on your other devices");
  const master = newMaster();
  const wrapped = await wrapMaster(master, pass);
  await hubApi()("PUT", "/v/keys", { wrapped, base: null });
  await keepKeys(await keysFrom(master), wrapped, master);
  master.fill(0);
}

/** The passphrase is changing: the vault key is wrapped with the new one (nothing else changes). Throws when it can't be. */
export async function rewrapVaultKey(oldPass: Pass, newPass: Pass): Promise<void> {
  if (!signedIn()) {
    if (hubActive()) throw new HubError("this device is signed out of the sync service, whose vault opens with the passphrase too. Sign in again first (Vault & settings → Sync)", 401);
    return;
  }
  const api = hubApi();
  const { wrapped } = await api<{ wrapped: string | null }>("GET", "/v/keys");
  if (!wrapped) return;
  const master = await unwrapMaster(wrapped, oldPass);
  if (!master) {
    // the new one opens it: changed on another device, or by an earlier try here whose answer never came
    const already = await unwrapMaster(wrapped, newPass);
    if (!already) throw new HubError("the vault's passphrase was changed on another device. Forget the passphrase here, then type the new one", 409);
    already.fill(0);
    await setMeta("vaultWrapped", wrapped).catch(() => {});
    return;
  }
  const again = await wrapMaster(master, newPass);
  await api("PUT", "/v/keys", { wrapped: again, base: wrapped });
  await setMeta("vaultWrapped", again).catch(() => {});
  master.fill(0);
}

// ── the mirror ────────────────────────────────────────────────
export interface MirrorFile { ver: number; path: string; manifest?: string }
export interface Mirror {
  seq: number;
  files: Record<string, MirrorFile>;
  /** deleted files' last version: the service keeps the row, so making one at that path again pushes from it */
  gone?: Record<string, number>;
  /** the service's roll-back epoch (hub-sync's README): a new one means it went back in time */
  epoch?: string;
}
/** The version a push of this file starts from (0: new). */
const baseOf = (m: Mirror, id: string) => m.files[id]?.ver ?? m.gone?.[id] ?? 0;
const setGone = (m: Mirror, id: string, ver: number) => { delete m.files[id]; (m.gone ??= {})[id] = ver; };
const setFile = (m: Mirror, id: string, f: MirrorFile) => { m.files[id] = f; if (m.gone) delete m.gone[id]; };
let mirror: Mirror | null = null;
async function theMirror(): Promise<Mirror> {
  if (!mirror) mirror = ((await getMeta<Mirror>("hubMirror")) ?? null) || { seq: 0, files: {} };
  return mirror;
}
const saveMirror = () => setMeta("hubMirror", mirror);
/** Start the mirror afresh (moving the vault, or switching a device over). */
export async function resetMirror(m: Mirror) { mirror = m; await saveMirror(); }

// ── behind the sync engine ────────────────────────────────────
const shaOf = (id: string, ver: number) => `${id}.${ver}`;

export interface Change { id: string; ver: number; body: string | null; at: number }

/** The sync engine's Remote over the service. `m` is kept up to date in place; `save` keeps it. */
export function serviceRemote(api: Api, k: VaultKeys, m: Mirror, save: () => Promise<void> | void = () => {}): Remote {
  const texts = new Map<string, string>();
  let bad = 0;
  async function pull() {
    for (;;) {
      const r = await api<{ seq: number; changes: Change[]; more: boolean; epoch?: string }>("GET", `/v/changes?since=${m.seq}`);
      const rolled = r.epoch != null && m.epoch != null && r.epoch !== m.epoch;
      if (r.epoch != null) m.epoch = r.epoch;
      if ((rolled || r.seq < m.seq) && m.seq > 0) {
        // the service went back in time (rolled back, hub-sync's README): forget what this device knew of it and read
        // it all again; the sync then takes its files as they are there, and sends what wasn't sent from here
        m.seq = 0; m.files = {}; m.gone = {};
        texts.clear();
        continue;
      }
      for (const c of r.changes) {
        if (c.body == null) { setGone(m, c.id, c.ver); continue; }
        try {
          const { path, text } = await openFileBody(k, c.id, unb64u(c.body));
          setFile(m, c.id, isSynced(path) ? { ver: c.ver, path } : { ver: c.ver, path, manifest: text });
          texts.set(shaOf(c.id, c.ver), text);
        } catch { bad++; console.warn("A file on the sync service doesn't open with this vault's key:", c.id); }
      }
      m.seq = r.seq;
      if (!r.more) break;
    }
    await save();
  }
  return {
    async head(known) {
      await pull();
      const s = String(m.seq);
      return known === s ? "unchanged" : { commit: s, tree: s };
    },
    async tree() {
      // two files can't share a path (the id is the path's HMAC), but a damaged mirror could: the newer one wins
      const out = new Map<string, TreeEntry>();
      for (const [id, f] of Object.entries(m.files)) out.set(f.path, { path: f.path, sha: shaOf(id, f.ver) });
      return [...out.values()];
    },
    async blob(sha) {
      const have = texts.get(sha);
      if (have != null) return have;
      const [id, ver] = sha.split(".");
      const r = await api<{ body: string | null }>("GET", `/v/version?id=${id}&ver=${ver}`);
      if (!r.body) throw new HubError("That version is gone from the sync service", 404);
      const { text } = await openFileBody(k, id, unb64u(r.body));
      texts.set(sha, text);
      return text;
    },
    async commit(_parent: Head, changes) {
      const out: { id: string; base: number; body: string | null; path: string }[] = [];
      for (const c of changes) {
        const id = await fileIdOf(k, c.path);
        out.push({ id, base: baseOf(m, id), path: c.path, body: c.content == null ? null : b64u(await sealFileBody(k, id, c.path, c.content)) });
      }
      // in batches the service takes (a sealed file is up to 1.9 MB; a request up to 8 MB)
      let batch: typeof out = [], size = 0, seq = m.seq;
      const send = async () => {
        if (!batch.length) return;
        let r: { seq: number; vers: Record<string, number> };
        try {
          r = await api("POST", "/v/push", { changes: batch.map(({ id, base, body }) => ({ id, base, body })) });
        } catch (e) {
          if (e instanceof HubError && e.status === 409) {
            // a file this device doesn't know is there (made or deleted elsewhere since, or deleted before this mirror
            // knew to keep it): learn its version, so the next try merges or pushes from it
            const conflicts = ((e as HubError & { data?: { conflicts?: { id: string; ver: number }[] } }).data?.conflicts) ?? [];
            for (const c of conflicts) if (!m.files[c.id] && c.ver) (m.gone ??= {})[c.id] = c.ver;
            await save();
            throw new Moved("The vault changed meanwhile");
          }
          throw e;
        }
        for (const b of batch) {
          const ver = r.vers[b.id];
          if (b.body == null) setGone(m, b.id, ver ?? b.base);
          else if (ver) {
            setFile(m, b.id, { ver, path: b.path });
            const text = changes.find((c) => c.path === b.path)?.content;
            if (text != null) texts.set(shaOf(b.id, ver), text);
          }
        }
        seq = r.seq;
        await save();
        batch = []; size = 0;
      };
      for (const o of out) {
        const n = (o.body?.length ?? 0) + 200;
        if (batch.length && (size + n > 6_000_000 || batch.length >= 500)) await send();
        batch.push(o); size += n;
      }
      await send();
      // not m.seq: other devices' changes may sit between the last one read and this push's; the next head reads them
      const h = `${seq}~${m.seq}`;
      return { commit: h, tree: h };
    },
  };
}

/** The Remote for this device (keys and mirror loaded), or null when it can't sync through the service yet. */
export async function hubRemote(): Promise<Remote | null> {
  await loadVaultKeys();
  if (!keys || !signedIn()) return null;
  const m = await theMirror();
  return serviceRemote(hubApi(), keys, m, saveMirror);
}

/** The keepalive push for one small change when the app goes away (src/state/sync.ts quickPush). */
export async function hubQuickPush(path: string, content: string): Promise<void> {
  if (!keys) throw new HubError("No vault key here", 0);
  const m = await theMirror();
  const id = await fileIdOf(keys, path);
  const body = b64u(await sealFileBody(keys, id, path, content));
  const r = await hubApi()<{ seq: number; vers: Record<string, number> }>("POST", "/v/push", { changes: [{ id, base: baseOf(m, id), body }] }, { keepalive: body.length < 60_000 });
  setFile(m, id, { ver: r.vers[id], path });
  await saveMirror();
}

/** The version of a file this device has read from the service (its "sha", as a synced file's `baseSha` has it), or
    undefined when it knows of none. */
export function knownVersion(path: string, m: Mirror | null = mirror): string | undefined {
  for (const [id, f] of Object.entries(m?.files ?? {})) if (f.path === path) return shaOf(id, f.ver);
  return undefined;
}

// ── big files ─────────────────────────────────────────────────

/** A big file's bytes (its manifest from the mirror, its chunks from R2). */
export async function hubFetchFile(path: string): Promise<Blob> {
  if (!keys) throw new HubError("Open the vault on this device first", 0);
  const m = await theMirror();
  const id = await fileIdOf(keys, path);
  const man = m.files[id]?.manifest ? readManifest(m.files[id].manifest!) : null;
  if (!man) throw new HubError("It isn't in the vault (any more)", 404);
  const api = hubApi();
  const parts: BlobPart[] = [];
  for (let n = 0; n < man.chunks; n++) parts.push((await openChunk(keys, man.fid, n, await api<Uint8Array>("GET", `/f/${man.fid}/${n}`, undefined, { raw: true }))) as BlobPart);
  return new Blob(parts, { type: man.type });
}

/** Big files' sizes by path, from the mirror's manifests (empty before the mirror is read or off the service). */
export async function hubFileSizes(): Promise<Record<string, number>> {
  if (!hubActive()) return {};
  const m = await theMirror().catch(() => null);
  const out: Record<string, number> = {};
  for (const f of Object.values(m?.files ?? {})) {
    const man = f.manifest ? readManifest(f.manifest) : null;
    if (man) out[f.path] = man.size;
  }
  return out;
}

/** Put a big file in the vault: sealed chunks to R2, then its manifest. Returns its "sha" (`<id>.<version>`). */
export async function hubPutFile(path: string, blob: Blob, progress?: (done: number, of: number) => void): Promise<string> {
  if (!keys) throw new HubError("Open the vault on this device first", 0);
  const m = await theMirror();
  const api = hubApi();
  const id = await fileIdOf(keys, path);
  const old = m.files[id]?.manifest ? readManifest(m.files[id].manifest!) : null;
  const fid = newFid();
  const chunks = Math.max(1, Math.ceil(blob.size / CHUNK));
  for (let n = 0; n < chunks; n++) {
    const bytes = new Uint8Array(await blob.slice(n * CHUNK, (n + 1) * CHUNK).arrayBuffer());
    const sealed = await sealChunk(keys, fid, n, bytes);
    for (let attempt = 0; ; attempt++) {
      try { await api("PUT", `/f/${fid}/${n}`, sealed); break; } catch (e) {
        if (attempt >= 3 || (e instanceof HubError && e.status >= 400 && e.status < 500)) throw e;
        await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
      }
    }
    progress?.(n + 1, chunks);
  }
  const text = manifestText({ fid, size: blob.size, chunks, type: blob.type || "application/octet-stream" });
  const body = b64u(await sealFileBody(keys, id, path, text));
  let r: { seq: number; vers: Record<string, number> };
  try {
    r = await api("POST", "/v/push", { changes: [{ id, base: baseOf(m, id), body }] });
  } catch (e) {
    void api("DELETE", `/f/${fid}`).catch(() => {});
    throw e;
  }
  setFile(m, id, { ver: r.vers[id], path, manifest: text });
  await saveMirror();
  if (old) void api("DELETE", `/f/${old.fid}`).catch(() => {});
  return shaOf(id, r.vers[id]);
}

/** Take a big file out of the vault (its manifest and its chunks). */
export async function hubDeleteFile(path: string): Promise<void> {
  if (!keys) return;
  const m = await theMirror();
  const id = await fileIdOf(keys, path);
  const f = m.files[id];
  if (!f) return;
  const api = hubApi();
  const r = await api<{ vers: Record<string, number> }>("POST", "/v/push", { changes: [{ id, base: f.ver, body: null }] });
  const man = f.manifest ? readManifest(f.manifest) : null;
  setGone(m, id, r.vers?.[id] ?? f.ver + 1);
  await saveMirror();
  if (man) void api("DELETE", `/f/${man.fid}`).catch(() => {});
}

// ── live ──────────────────────────────────────────────────────
let ws: WebSocket | null = null;
/** Counts starts and stops, so a start still waiting for its ticket gives way to a later one, or to a stop. */
let liveRun = 0;
let opening = false;
let retry = 0;
let retryTimer = 0;
let pingTimer = 0;
let onRemote: () => void = () => {};
/** What to do when another device changed something (src/state/sync.ts: sync now). */
export function whenRemoteChanges(f: () => void) { onRemote = f; }
let onInbox = () => {};
/** What to do when a link was shared to the capture inbox (src/jobs/start.ts: file it). */
export function whenInbox(f: () => void) { onInbox = f; }

// ── an app's own data outside the vault (hub-sync /x/<name>; Finance: src/finance/state/sync.ts) ──
/** `body`: the sealed text, null when there's none yet, missing when `known` is still the version. */
export interface Extra { ver: number; at: number; body?: string | null }
export const extraGet = (name: string, known?: number) => hubApi()<Extra>("GET", `/x/${name}${known ? `?known=${known}` : ""}`);
/** Write from version `base` (0: the first); a 409 HubError when another device wrote meanwhile. */
export const extraPut = (name: string, body: string, base: number) => hubApi()<{ ver: number; at: number }>("PUT", `/x/${name}`, { body, base });
const extraListeners = new Set<(name: string) => void>();
/** Told when an app's data changed on the service (its name), or "*" after reconnecting (anything may have). */
export function whenExtraChanged(f: (name: string) => void): () => void { extraListeners.add(f); return () => { extraListeners.delete(f); }; }

export async function startLive() {
  if (ws || opening || !hubActive() || !signedIn() || document.visibilityState !== "visible") return;
  clearTimeout(retryTimer);
  const cfg = hubConfig()!;
  const run = ++liveRun;
  opening = true;
  let socket: WebSocket;
  try {
    const { ticket } = await hubApi()<{ ticket: string }>("POST", "/v/ticket", {});
    if (run !== liveRun) return; // stopped meanwhile (and perhaps started again)
    socket = new WebSocket(`${cfg.url.replace(/^http/, "ws")}/v/live?ticket=${encodeURIComponent(ticket)}`);
  } catch {
    if (run === liveRun) scheduleRetry();
    return;
  } finally {
    if (run === liveRun) opening = false;
  }
  ws = socket;
  let waiting = false;
  socket.onopen = () => { retry = 0; };
  socket.onmessage = (e) => {
    if (ws !== socket) return;
    waiting = false;
    try {
      const msg = JSON.parse(String(e.data)) as { type: string; seq?: number; by?: string; epoch?: string; name?: string };
      if (msg.type === "changed" && msg.by !== hubConfig()?.id) onRemote();
      if (msg.type === "inbox") onInbox(); // a link shared from the phone (src/jobs/inbox.ts)
      if (msg.type === "x" && msg.name) extraListeners.forEach((f) => f(msg.name!));
      if (msg.type === "hello") extraListeners.forEach((f) => f("*"));
      if ((msg.type === "hello" || msg.type === "pong") && mirror && ((msg.seq !== undefined && msg.seq !== mirror.seq) || (msg.epoch != null && mirror.epoch != null && msg.epoch !== mirror.epoch))) onRemote();
    } catch { /* not ours */ }
  };
  socket.onclose = (e) => {
    if (ws !== socket) return; // stopped here: a newer connection may be up
    ws = null;
    clearInterval(pingTimer);
    if (e.code !== 4001) scheduleRetry();
  };
  clearInterval(pingTimer);
  pingTimer = window.setInterval(() => {
    // no answer to the last ping: the connection died without closing
    if (waiting || socket.readyState !== WebSocket.OPEN) { restartLive(); return; }
    waiting = true;
    socket.send("ping");
  }, 50_000);
}

/** Connect again (the network changed, or the connection died quietly). */
export function restartLive() {
  stopLive();
  void startLive();
}

function scheduleRetry() {
  if (document.visibilityState !== "visible" || !hubActive()) return;
  clearTimeout(retryTimer);
  retryTimer = window.setTimeout(() => void startLive(), Math.min(60_000, 2000 * 2 ** retry++));
}

export function stopLive() {
  liveRun++;
  opening = false;
  clearTimeout(retryTimer);
  clearInterval(pingTimer);
  const s = ws;
  ws = null;
  try { s?.close(1000, "away"); } catch { /* closed */ }
}
