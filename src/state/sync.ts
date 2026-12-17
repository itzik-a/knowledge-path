/* Sync with the vault: a private GitHub repo, through the REST API with a fine-grained token that can
   only read and write that one repo. The sync itself is src/lib/vaultsync.ts; this file is the GitHub
   client, the schedule and the status pill.

   When (one person, one device at a time): every change is kept on the device at once (store.ts); it goes to the
   vault on ⌘S, on leaving (the app hidden or closed, or on the Mac / iPad another app or window taking the focus),
   on Done in a note's editor or the drawing sheet, on leaving a page, and at the latest 10 minutes after the first
   unsent change. A change that asks the vault's Action for something (a request, a link to fill in) goes at once.
   The vault is read on start, when the app comes back to the front, on Sync now and ⌘⇧S, and every minute while the Action
   owes an answer (`waitsOnVault`; a 304 costs nothing). Leaving with one small change sends it in one request the
   browser finishes even when the app is suspended (`quickPush`, keepalive), since iOS gives a hidden app only a
   moment. the secret "knowledgePath.vault" (src/lib/secrets.ts) holds the token and repo; IndexedDB meta "sync" holds the last head
   and tree. */
import { useSyncExternalStore } from "react";
import { makeCodec } from "../../shared/private.ts";
import { VAULT_README } from "../../shared/seed.ts";
import { getPassphrase } from "../lib/passphrase";
import { lockedSketches } from "./sketches";
import { showToast } from "../lib/toast";
import { asksTheVault, commitMessage, Moved, quickPushOf, syncOnce, waitsOnVault, type Head, type LocalStore, type Remote, type SyncState, type TreeEntry } from "../lib/vaultsync";
import { getMeta, setMeta } from "./db";
import { allRecords, applyRemote, flush, getRecord, markSent, onLocalChange, settle, writeFile } from "./store";
import { isPrivate } from "../../shared/private.ts";
import { isSketchPath } from "../../shared/sketch.ts";
import { isSynced } from "../../shared/vault.ts";
import { getSecret, setSecret } from "../lib/secrets";
import { HubError, currentMirror, hubActive, hubDeleteFile, hubFetchFile, hubPutFile, hubQuickPush, hubRemote, loadVaultKeys, startLive, stopLive, vaultKeys, whenRemoteChanges, whenSignedOut } from "./hubsync";

const LS = "knowledgePath.vault";
const API = "https://api.github.com";
export const TOKEN_URL = "https://github.com/settings/personal-access-tokens/new?name=Knowledge%20Path&description=Read%20and%20write%20my%20knowledge%20vault&contents=write";
export const DEFAULT_REPO = "itzik-a/knowledge-vault";

export interface Config { token: string; owner: string; repo: string; branch: string; readOnly?: boolean }

/** The GitHub vault this device syncs with; null when there's none, or when it's only kept as a read-only backup
    since the vault moved to the sync service (PLAN.md §43). */
export function getConfig(): Config | null {
  const c = githubBackup();
  return c && !c.readOnly ? c : null;
}
/** The GitHub vault's connection, read-only or not. */
export function githubBackup(): Config | null {
  try {
    const c = JSON.parse(getSecret(LS) || "null") as Config | null;
    return c?.token && c.owner && c.repo ? { ...c, branch: c.branch || "main" } : null;
  } catch { return null; }
}
/** Stop writing to the GitHub vault on this device (it stays as a read-only backup). */
export async function makeGithubReadOnly() {
  const c = githubBackup();
  if (c) await setSecret(LS, JSON.stringify({ ...c, readOnly: true }));
}
/** The vault syncs somewhere: the sync service, or GitHub. */
export const vaultConnected = () => hubActive() || !!getConfig();

// ── status ────────────────────────────────────────────────────
export interface SyncStatus { kind: "off" | "ok" | "busy" | "pending" | "error" | "offline"; text: string; detail?: string; last?: number }
let status: SyncStatus = vaultConnected() ? { kind: "ok", text: "Saved" } : { kind: "off", text: "On this device" };
const sl = new Set<() => void>();
function setStatus(s: Partial<SyncStatus> & { kind: SyncStatus["kind"] }) {
  status = { last: status.last, ...s, text: s.text ?? TEXT[s.kind] };
  sl.forEach((l) => l());
}
export function refreshSyncStatus() { setStatus({ kind: vaultConnected() ? (allRecords().some((x) => x.dirty) ? "pending" : "ok") : "off" }); }
const TEXT: Record<SyncStatus["kind"], string> = { off: "On this device", ok: "Saved", busy: "Syncing…", pending: "Unsaved changes", error: "Sync failed", offline: "Offline" };
/** The status as it is now (outside React). */
export const syncStatusNow = () => status;
export function useSyncStatus() {
  return useSyncExternalStore((l) => { sl.add(l); return () => { sl.delete(l); }; }, () => status);
}

// ── GitHub client ─────────────────────────────────────────────
export class GitHubError extends Error {
  status: number;
  constructor(msg: string, status: number) { super(msg); this.status = status; }
}

const headersFor = (cfg: Config): Record<string, string> => ({
  Authorization: `Bearer ${cfg.token}`,
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
});

async function gh<T>(cfg: Config, path: string, init: RequestInit & { etag?: string } = {}): Promise<{ data: T; status: number; etag?: string }> {
  const headers = headersFor(cfg);
  if (init.body) headers["Content-Type"] = "application/json";
  if (init.etag) headers["If-None-Match"] = init.etag;
  let res: Response;
  try {
    res = await fetch(API + path, { ...init, headers, cache: "no-store" });
  } catch {
    throw new GitHubError("Can't reach GitHub", 0);
  }
  if (res.status === 304) return { data: null as T, status: 304, etag: init.etag };
  if (!res.ok) {
    let msg = "";
    try { msg = ((await res.json()) as { message?: string }).message ?? ""; } catch { /* no body */ }
    if (res.status === 401) throw new GitHubError("GitHub didn't accept the token (expired or revoked?)", 401);
    if (res.status === 403 && res.headers.get("x-ratelimit-remaining") === "0") throw new GitHubError("GitHub rate limit reached; it resets within the hour", 403);
    if (res.status === 403) throw new GitHubError("The token isn't allowed to do that: it needs Contents: read and write on the vault repo", 403);
    if (res.status === 404) throw new GitHubError(`Not found: ${cfg.owner}/${cfg.repo} (check the name, and that the token has access to this repo)`, 404);
    throw new GitHubError(msg || `GitHub error ${res.status}`, res.status);
  }
  const text = await res.text();
  return { data: (text ? JSON.parse(text) : null) as T, status: res.status, etag: res.headers.get("etag") ?? undefined };
}

const repoPath = (c: Config) => `/repos/${encodeURIComponent(c.owner)}/${encodeURIComponent(c.repo)}`;

function b64ToText(b64: string): string {
  const bin = atob(b64.replace(/\s/g, ""));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}
function textToB64(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

let headEtag: { etag: string; sha: string } | null = null;

/** A file the app doesn't sync, downloaded from the vault repo through the API (the only way a browser
    can: GitHub's download redirects carry no CORS headers), raw, so files over 1 MB come whole.
    `ref`: a branch other than the vault's own (an EPUB waits on epub/<id>). */
export async function fetchVaultFile(path: string, ref?: string): Promise<Blob> {
  if (hubActive() && !ref) return hubFetchFile(path);
  const cfg = getConfig();
  if (!cfg) throw new GitHubError("Connect the vault first (Vault & settings)", 0);
  const url = `${API}${repoPath(cfg)}/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(ref ?? cfg.branch)}`;
  let res: Response;
  try {
    res = await fetch(url, { headers: { Authorization: `Bearer ${cfg.token}`, Accept: "application/vnd.github.raw+json", "X-GitHub-Api-Version": "2022-11-28" }, cache: "no-store" });
  } catch {
    throw new GitHubError("Can't reach GitHub", 0);
  }
  if (res.status === 404) throw new GitHubError("It isn't on GitHub (any more): ask for it again", 404);
  if (!res.ok) throw new GitHubError(`GitHub error ${res.status}`, res.status);
  return res.blob();
}

/** The bytes as base64, for the contents API. */
async function blobToB64(b: Blob): Promise<string> {
  const bytes = new Uint8Array(await b.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** The blob sha of a file in the vault, or undefined if it isn't there. */
async function vaultSha(cfg: Config, path: string): Promise<string | undefined> {
  const known = lastOther[path];
  if (known) return known;
  try {
    const r = await gh<{ sha: string }>(cfg, `${repoPath(cfg)}/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(cfg.branch)}`);
    return r.data.sha;
  } catch (e) {
    if (e instanceof GitHubError && e.status === 404) return undefined;
    throw e;
  }
}

/** Put a file the text sync doesn't carry (a PDF) in the vault, as its own commit (the contents API: up to
    100 MB). Waits for a running sync, then has the next one read the new tree. */
/** A text file on another branch of the vault repo (the feed's `feed` branch), sent with the ETag it last came with:
    `null` when it hasn't changed (a 304, which doesn't count against GitHub's rate limit), `undefined` when the file
    or the branch isn't there. */
export async function fetchBranchText(path: string, branch: string, etag?: string): Promise<{ text: string; etag?: string } | null | undefined> {
  if (hubActive()) return undefined; // the vault has no branches on the sync service
  const cfg = getConfig();
  if (!cfg) return undefined;
  const url = `${API}${repoPath(cfg)}/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(branch)}`;
  let res: Response;
  try {
    res = await fetch(url, {
      headers: { Authorization: `Bearer ${cfg.token}`, Accept: "application/vnd.github.raw+json", "X-GitHub-Api-Version": "2022-11-28", ...(etag ? { "If-None-Match": etag } : {}) },
      cache: "no-store",
    });
  } catch {
    throw new GitHubError("Can't reach GitHub", 0);
  }
  if (res.status === 304) return null;
  if (res.status === 404) return undefined;
  if (!res.ok) throw new GitHubError(`GitHub error ${res.status}`, res.status);
  return { text: await res.text(), etag: res.headers.get("etag") ?? undefined };
}

/** Put a file the text sync doesn't carry into the vault (its own commit); its blob sha there. */
export async function putVaultFile(path: string, blob: Blob, message: string): Promise<string> {
  if (hubActive()) {
    await whenIdle();
    const sha = await hubPutFile(path, blob);
    setOther({ ...lastOther, [path]: sha });
    void syncNow();
    return sha;
  }
  const cfg = getConfig();
  if (!cfg) throw new GitHubError("Connect the vault first (Vault & settings)", 0);
  await whenIdle();
  const content = await blobToB64(blob);
  const sha = await vaultSha(cfg, path);
  const r = await gh<{ content: { sha: string } }>(cfg, `${repoPath(cfg)}/contents/${path.split("/").map(encodeURIComponent).join("/")}`, {
    method: "PUT", body: JSON.stringify({ message, content, branch: cfg.branch, ...(sha ? { sha } : {}) }),
  });
  setOther({ ...lastOther, [path]: r.data.content.sha });
  void syncNow();
  return r.data.content.sha;
}

/** Take such a file out of the vault (gone already is fine). */
export async function deleteVaultFile(path: string, message: string): Promise<void> {
  if (hubActive()) {
    await whenIdle();
    await hubDeleteFile(path);
    const { [path]: _gone, ...rest } = lastOther;
    setOther(rest);
    void syncNow();
    return;
  }
  const cfg = getConfig();
  if (!cfg) return;
  await whenIdle();
  const sha = await vaultSha(cfg, path);
  if (!sha) return;
  try {
    await gh(cfg, `${repoPath(cfg)}/contents/${path.split("/").map(encodeURIComponent).join("/")}`, {
      method: "DELETE", body: JSON.stringify({ message, sha, branch: cfg.branch }),
    });
  } catch (e) {
    if (!(e instanceof GitHubError) || e.status !== 404) throw e;
  }
  const { [path]: _gone, ...rest } = lastOther;
  setOther(rest);
  void syncNow();
}

/** Delete a branch of the vault repo (an epub/<id> branch once its EPUB is saved). Gone already is fine. */
export async function deleteVaultBranch(branch: string): Promise<void> {
  const cfg = getConfig();
  if (!cfg || branch === cfg.branch || !branch.startsWith("epub/")) return;
  try {
    await gh(cfg, `${repoPath(cfg)}/git/refs/heads/${branch.split("/").map(encodeURIComponent).join("/")}`, { method: "DELETE" });
  } catch (e) {
    if (!(e instanceof GitHubError) || (e.status !== 404 && e.status !== 422)) throw e;
  }
}

/** The move's mark in the GitHub vault (src/state/move.ts): synced like any .hub file, so a sync that brings it in
    has it here before it would push. */
const MOVED_MARK = ".hub/moved.json";
const vaultMoved = () => { const r = getRecord(MOVED_MARK); return !!r && !r.dirty && !r.deleted; };

export function githubRemote(cfg: Config): Remote {
  let sawMark = false; // the tree this sync read has the move's mark
  const rp = repoPath(cfg);
  return {
    async head(known) {
      let ref: { data: { object: { sha: string } }; status: number; etag?: string };
      try {
        ref = await gh(cfg, `${rp}/git/ref/heads/${encodeURIComponent(cfg.branch)}`, { etag: known && headEtag?.sha === known ? headEtag.etag : undefined });
      } catch (e) {
        // 409: the repo has no commits yet. Make the first one (the Git data API needs a commit to build on).
        if (e instanceof GitHubError && (e.status === 409 || e.status === 404)) {
          const info = await gh<{ size: number }>(cfg, rp);
          if (e.status === 404 && info.data.size > 0) throw new GitHubError(`The vault has no branch "${cfg.branch}"`, 404);
          const put = await gh<{ commit: { sha: string; tree: { sha: string } } }>(cfg, `${rp}/contents/README.md`, {
            method: "PUT", body: JSON.stringify({ message: "Start the vault", content: textToB64(VAULT_README), branch: cfg.branch }),
          });
          return { commit: put.data.commit.sha, tree: put.data.commit.tree.sha };
        }
        throw e;
      }
      if (ref.status === 304) return "unchanged";
      const sha = ref.data.object.sha;
      if (ref.etag) headEtag = { etag: ref.etag, sha };
      if (known && sha === known) return "unchanged";
      const c = await gh<{ tree: { sha: string } }>(cfg, `${rp}/git/commits/${sha}`);
      return { commit: sha, tree: c.data.tree.sha };
    },
    async tree(sha) {
      const t = await gh<{ tree: { path: string; type: string; sha: string; size?: number }[]; truncated: boolean }>(cfg, `${rp}/git/trees/${sha}?recursive=1`);
      if (t.data.truncated) throw new GitHubError("The vault has too many files to list in one go", 0);
      if (t.data.tree.some((e) => e.path === MOVED_MARK)) sawMark = true;
      return t.data.tree.filter((e) => e.type === "blob").map((e): TreeEntry => ({ path: e.path, sha: e.sha, size: e.size }));
    },
    async blob(sha) {
      const b = await gh<{ content: string; encoding: string }>(cfg, `${rp}/git/blobs/${sha}`);
      return b.data.encoding === "base64" ? b64ToText(b.data.content) : b.data.content;
    },
    async commit(parent: Head, changes, message) {
      // the vault moved to the sync service (src/state/move.ts): nothing more goes to GitHub, the edits wait here
      if (sawMark || vaultMoved()) throw new GitHubError("The vault moved to the sync service: switch this device in Vault & settings → Sync. Your changes wait here.", 410);
      const tree = await gh<{ sha: string }>(cfg, `${rp}/git/trees`, {
        method: "POST",
        body: JSON.stringify({
          base_tree: parent.tree,
          tree: changes.map((c) => c.content == null
            ? { path: c.path, mode: "100644", type: "blob", sha: null }
            : { path: c.path, mode: "100644", type: "blob", content: c.content }),
        }),
      });
      const commit = await gh<{ sha: string }>(cfg, `${rp}/git/commits`, {
        method: "POST", body: JSON.stringify({ message, tree: tree.data.sha, parents: [parent.commit] }),
      });
      try {
        await gh(cfg, `${rp}/git/refs/heads/${encodeURIComponent(cfg.branch)}`, { method: "PATCH", body: JSON.stringify({ sha: commit.data.sha, force: false }) });
      } catch (e) {
        if (e instanceof GitHubError && e.status === 422) throw new Moved("The vault changed meanwhile");
        throw e;
      }
      return { commit: commit.data.sha, tree: tree.data.sha };
    },
  };
}

const localStore: LocalStore = {
  records: allRecords,
  get: getRecord,
  applyRemote,
  settle,
  sending: markSent,
  add: (path, content) => writeFile(path, content),
};

// ── connecting ────────────────────────────────────────────────
export interface RepoCheck { cfg: Config; isPrivate: boolean }

/** Check a token and repo before saving them. */
export async function checkRepo(token: string, full: string): Promise<RepoCheck> {
  const [owner, repo] = full.trim().replace(/^https:\/\/github\.com\//, "").replace(/\.git$/, "").split("/");
  if (!owner || !repo) throw new Error("Write the repo as owner/name, e.g. itzik-a/knowledge-vault");
  const cfg: Config = { token: token.trim(), owner, repo, branch: "main" };
  const r = await gh<{ default_branch: string; private: boolean; permissions?: { push?: boolean } }>(cfg, repoPath(cfg));
  if (r.data.permissions && !r.data.permissions.push) throw new Error("The token can read the repo but not write to it: give it Contents: read and write");
  return { cfg: { ...cfg, branch: r.data.default_branch || "main" }, isPrivate: r.data.private };
}

export async function connect(cfg: Config) {
  await setSecret(LS, JSON.stringify(cfg));
  headEtag = null;
  await setMeta("sync", {});
  setStatus({ kind: "busy" });
  await syncNow(true);
}

export async function disconnect() {
  await setSecret(LS, null);
  headEtag = null;
  await setMeta("sync", {});
  setStatus({ kind: "off" });
}

// ── running ───────────────────────────────────────────────────
let running: Promise<void> | null = null;
let again = false;
let firstChange = 0;
let pushTimer = 0;
/** a sync went through in this session (the quick push needs the vault's state known) */
let syncedOnce = false;
/** files brought in from the vault, counted for ⌘⇧S's toast */
let pulledCount = 0;
/** Files in the vault the text sync doesn't carry (PDFs, pictures): path → sha. Kept in IndexedDB, because a
    sync that finds the vault unchanged doesn't read the file list again. */
let lastOther: Record<string, string> = {};
export const otherFiles = () => lastOther;
function setOther(o: Record<string, string>) { lastOther = o; void setMeta("other", o); }
const syncListeners = new Set<() => void>();
/** Called after every sync that brought something new. */
export function onSynced(l: () => void) { syncListeners.add(l); return () => { syncListeners.delete(l); }; }

export function syncNow(force = false): Promise<void> {
  const cfg = getConfig();
  const hub = hubActive();
  if (!cfg && !hub) return Promise.resolve();
  if (running) { again = true; return running; }
  clearTimeout(pushTimer);
  firstChange = 0;
  running = (async () => {
    setStatus({ kind: "busy" });
    try {
      const prev = ((await getMeta<SyncState>("sync")) ?? {}) as SyncState;
      let locked: Set<string> | undefined; // worked out once per sync, if a sketch goes out
      const codec = makeCodec(getPassphrase, (p) => (locked ??= lockedSketches()).has(p));
      let remote: Remote;
      if (hub) {
        const hr = await hubRemote();
        if (!hr) {
          await loadVaultKeys();
          throw new HubError(vaultKeys() ? "Signed out of the sync service: sign in again (Vault & settings → Sync)" : "Type your passphrase to open the vault here (Vault & settings → Sync)", 401);
        }
        remote = hr;
      } else remote = githubRemote(cfg!);
      const r = await syncOnce(remote, localStore, prev, { force, codec });
      await setMeta("sync", r.state);
      if (Object.keys(r.other).length || force) setOther(r.other);
      status.last = Date.now();
      syncedOnce = true;
      pulledCount += r.pulled;
      if (r.held.length) setStatus({ kind: "pending", text: "Needs passphrase", detail: `${r.held.length === 1 ? "A locked note waits" : `${r.held.length} locked notes wait`} for your passphrase on this device before they go to the vault (Locked notes, below).` });
      else setStatus({ kind: allRecords().some((x) => x.dirty) ? "pending" : "ok" });
      if (r.conflicts.length) showToast(r.conflicts.length === 1 ? "Edited in two places: kept both copies" : `${r.conflicts.length} files edited in two places: kept both copies`);
      if (r.pulled) syncListeners.forEach((l) => l());
    } catch (e) {
      const msg = (e as Error).message;
      setStatus((e instanceof GitHubError || e instanceof HubError) && e.status === 0 && !navigator.onLine ? { kind: "offline", detail: "Changes are saved here and go out when you're back online." } : { kind: "error", detail: msg });
    } finally {
      running = null;
      if (again) { again = false; void syncNow(); }
    }
  })();
  return running;
}

/** Resolves when no sync is running. */
export async function whenIdle() { while (running) await running.catch(() => {}); }

/** Changes here not in the vault yet. */
const unsent = () => allRecords().some((r) => r.dirty && isSynced(r.path));

/** At the latest this long after the first unsent change, it goes out anyway (iOS may close the app before a
    push on leaving finishes; then the change would wait for the next time the app opens). */
const SAFETY_MS = 10 * 60_000;
/** While the vault's Action owes an answer, check the vault this often. */
const WAIT_POLL_MS = 60_000;
/** Notes are always open in the editor (no Done to send them, PLAN.md §31): what's unsent goes this long after the
    last change. */
const IDLE_MS = 60_000;
let idleTimer = 0;

/** A change was made here: it goes out a minute after the last change (or with the next save, leaving the page or
    the app), at the latest in 10 minutes; at once when it asks the vault's Action for something. */
/** On the sync service a change goes out this long after the last one (a small message, not a commit). */
const HUB_IDLE_MS = 2000;

function schedulePush() {
  if (hubActive()) {
    if (status.kind === "ok") setStatus({ kind: "pending" });
    clearTimeout(idleTimer);
    idleTimer = window.setTimeout(uploadNow, HUB_IDLE_MS);
    return;
  }
  if (!getConfig()) return;
  if (status.kind === "ok") setStatus({ kind: "pending" });
  clearTimeout(idleTimer);
  idleTimer = window.setTimeout(uploadNow, IDLE_MS);
  if (allRecords().some(asksTheVault)) {
    clearTimeout(pushTimer);
    firstChange = 0;
    pushTimer = window.setTimeout(() => void syncNow(), 1500);
    return;
  }
  if (firstChange) return;
  firstChange = Date.now();
  clearTimeout(pushTimer);
  pushTimer = window.setTimeout(() => void syncNow(), SAFETY_MS);
}

/** Send what's unsent now (Done, leaving a page). */
export function uploadNow() {
  if (vaultConnected() && unsent()) void syncNow();
}

/** ⌘S: everything is on the device already; send what's unsent to the vault and say how it went. Only uploads:
    with nothing unsent it doesn't read the vault (to send, the sync does read what changed there, to merge it). */
export async function saveNow() {
  await flush();
  if (!vaultConnected()) { showToast("Saved on this device"); return; }
  if (!unsent()) { showToast("Everything's saved"); return; }
  await syncNow();
  await whenIdle();
  if (status.kind === "ok") showToast("Saved to the vault");
  else if (status.kind === "offline") showToast("Offline: saved on this device, it goes to the vault when you're back online");
  else if (status.kind === "error") showToast(`Not saved to the vault: ${status.detail ?? status.text}`);
  else if (status.detail) showToast(status.detail);
}

/** ⌘⇧S: read the vault now (and send what's unsent, as every sync does), and say what came in. */
export async function pullNow() {
  if (!vaultConnected()) { showToast("No vault is connected on this device"); return; }
  await whenIdle(); // a sync already running may have read the vault before the change I'm after
  pulledCount = 0;
  await syncNow();
  await whenIdle();
  if (status.kind === "ok" || status.kind === "pending") {
    const n = pulledCount;
    showToast(n ? `Brought in ${n === 1 ? "1 change" : `${n} changes`} from the vault` : status.detail ?? "Up to date with the vault");
  } else if (status.kind === "offline") showToast("Offline: can't reach the vault");
  else if (status.kind === "error") showToast(`Couldn't sync: ${status.detail ?? status.text}`);
}

/** Leaving with one small change: one PUT to the contents API with `keepalive`, which the browser finishes even
    if the app is suspended (a whole sync is 4–6 requests in a row). GitHub refuses it if the file changed in the
    vault meanwhile (its sha), and then the next sync merges as usual. `sent` is set first, so a push that lands
    unheard is known as mine. Returns false when it doesn't apply. */
function quickPush(cfg: Config): boolean {
  if (!syncedOnce || running) return false;
  let locked: Set<string> | undefined;
  const r = quickPushOf(allRecords(), (x) =>
    !(x.path.endsWith(".md") && isPrivate(x.content)) && !(isSketchPath(x.path) && (locked ??= lockedSketches()).has(x.path)));
  if (!r) return false;
  const { path, content, rev } = r;
  markSent([{ path, content }]);
  const url = `${API}${repoPath(cfg)}/contents/${path.split("/").map(encodeURIComponent).join("/")}`;
  const init: RequestInit = {
    method: "PUT",
    headers: { ...headersFor(cfg), "Content-Type": "application/json" },
    body: JSON.stringify({ message: commitMessage([{ path, content }]), content: textToB64(content), branch: cfg.branch, ...(r.baseSha ? { sha: r.baseSha } : {}) }),
    cache: "no-store",
    keepalive: true,
  };
  clearTimeout(pushTimer);
  firstChange = 0;
  running = (async () => {
    setStatus({ kind: "busy" });
    try {
      let res: Response;
      try { res = await fetch(url, init); } catch { res = await fetch(url, { ...init, keepalive: false }); } // a browser that won't keepalive this
      if (!res.ok) throw new Error(`GitHub ${res.status}`);
      const j = (await res.json()) as { content?: { sha?: string } };
      settle([{ path, rev, content, sha: j.content?.sha }]);
      status.last = Date.now();
      setStatus({ kind: unsent() ? "pending" : "ok" });
    } catch {
      setStatus({ kind: "pending" }); // still dirty: the next sync sends it (or finds it landed)
    } finally {
      running = null;
      if (again) { again = false; void syncNow(); }
    }
  })();
  return true;
}

/** The same on the sync service: one push with `keepalive`. */
function hubQuick(): boolean {
  if (!syncedOnce || running || !vaultKeys()) return false;
  let locked: Set<string> | undefined;
  const r = quickPushOf(allRecords(), (x) =>
    !(x.path.endsWith(".md") && isPrivate(x.content)) && !(isSketchPath(x.path) && (locked ??= lockedSketches()).has(x.path)));
  if (!r) return false;
  const { path, content, rev } = r;
  markSent([{ path, content }]);
  clearTimeout(idleTimer);
  running = (async () => {
    setStatus({ kind: "busy" });
    try {
      const ver = await hubQuickPush(path, content);
      // its "sha" as the service remote names it: the next sync sees it unchanged
      const id = Object.entries(currentMirror()?.files ?? {}).find(([, f]) => f.path === path)?.[0];
      settle([{ path, rev, content, sha: id ? `${id}.${ver}` : undefined }]);
      status.last = Date.now();
      setStatus({ kind: unsent() ? "pending" : "ok" });
    } catch {
      setStatus({ kind: "pending" });
    } finally {
      running = null;
      if (again) { again = false; void syncNow(); }
    }
  })();
  return true;
}

/** The app is going away (hidden, closed): send what's unsent, the quick way when it can. */
function leave() {
  if (hubActive()) {
    stopLive();
    if (unsent() && !hubQuick()) void syncNow();
    return;
  }
  const cfg = getConfig();
  if (!cfg || !unsent()) return;
  if (!quickPush(cfg)) void syncNow();
}

export function startSync() {
  void getMeta<Record<string, string>>("other").then((o) => { if (o && !Object.keys(lastOther).length) { lastOther = o; syncListeners.forEach((l) => l()); } });
  onLocalChange(schedulePush);
  whenRemoteChanges(() => void syncNow());
  whenSignedOut(() => { stopLive(); setStatus({ kind: "error", detail: "Signed out of the sync service: sign in again (Vault & settings → Sync)" }); });
  if (hubActive()) void loadVaultKeys().then(() => { void syncNow(); void startLive(); });
  else if (getConfig()) void syncNow();
  // the vault's Action owes an answer: look for it now and then
  setInterval(() => { if (getConfig() && !hubActive() && document.visibilityState === "visible" && !running && allRecords().some(waitsOnVault)) void syncNow(); }, WAIT_POLL_MS);
  document.addEventListener("visibilitychange", () => {
    if (!vaultConnected()) return;
    if (document.visibilityState === "visible") { void syncNow(); if (hubActive()) void startLive(); }
    else leave();
  });
  window.addEventListener("pagehide", leave);
  // the Mac or iPad: another app or window took the focus (the page stays visible). A moment later, so that on the
  // iPhone, where going to the background blurs first, the hidden page's quick push goes instead.
  let blurTimer = 0;
  window.addEventListener("blur", () => {
    clearTimeout(blurTimer);
    blurTimer = window.setTimeout(() => { if (document.visibilityState === "visible" && !document.hasFocus()) uploadNow(); }, 400);
  });
  // leaving a page (a note, a saved link…) after changing it
  let lastPage = location.hash.split("?")[0];
  window.addEventListener("hashchange", () => {
    const page = location.hash.split("?")[0];
    if (page !== lastPage && lastPage.startsWith("#doc/")) uploadNow();
    lastPage = page;
  });
  // ⌘S saves, ⌘⇧S syncs (reads the vault), anywhere (also over the editor and the drawing sheet). After the page's
  // own handlers, so the drawing sheet's ⌘S has written the sketch first.
  window.addEventListener("keydown", (e) => {
    if (!(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== "s") return;
    e.preventDefault();
    const shift = e.shiftKey;
    window.setTimeout(() => void (shift ? pullNow() : saveNow()), 0);
  }, true);
  window.addEventListener("online", () => { if (vaultConnected()) void syncNow(); if (hubActive()) void startLive(); });
}
