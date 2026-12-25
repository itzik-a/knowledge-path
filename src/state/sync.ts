/* Sync with the vault on the sync service (PLAN.md §43; the client is src/state/hubsync.ts). The sync itself is
   src/lib/vaultsync.ts; this file is the schedule and the status pill.

   When: every change is kept on the device at once (store.ts); it goes out a couple of seconds after the last one,
   on ⌘S, on leaving (the app hidden or closed, or on the Mac / iPad another app or window taking the focus), on Done
   and on leaving a page. Other devices' changes come in live while the app is open (startLive), and on start, when
   the app comes back to the front, on Sync now and ⌘⇧S. Leaving with one small change sends it in one request the
   browser finishes even when the app is suspended (`hubQuick`, keepalive), since iOS gives a hidden app only a
   moment. IndexedDB meta "sync" holds the last state seen. */
import { useSyncExternalStore } from "react";
import { makeCodec } from "../../shared/private.ts";
import { lockingNow, notesLocked } from "../lib/notelock";
import { getPassphrase } from "../lib/passphrase";
import { lockedSketches } from "./sketches";
import { showToast } from "../lib/toast";
import { quickPushOf, syncOnce, type LocalStore, type SyncState } from "../lib/vaultsync";
import { getMeta, setMeta } from "./db";
import { allRecords, applyRemote, flush, getRecord, markSent, onLocalChange, settle, writeFile } from "./store";
import { isPrivate } from "../../shared/private.ts";
import { isSketchPath } from "../../shared/sketch.ts";
import { isSynced } from "../../shared/vault.ts";
import { HubError, hubActive, hubDeleteFile, hubFetchFile, hubPutFile, hubQuickPush, hubRemote, knownVersion, loadVaultKeys, restartLive, startLive, stopLive, vaultKeys, whenRemoteChanges, whenSignedOut } from "./hubsync";

/** The vault syncs: this device uses the sync service. */
export const vaultConnected = hubActive;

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
export function useSyncStatus() {
  return useSyncExternalStore((l) => { sl.add(l); return () => { sl.delete(l); }; }, () => status);
}

// ── files the text sync doesn't carry ─────────────────────────

/** A file the text sync doesn't carry (a PDF, a picture, a locked file), from the vault. */
export async function fetchVaultFile(path: string): Promise<Blob> {
  if (!hubActive()) throw new HubError("Sign in to the sync service first (Vault & settings → Vault & sync)", 0);
  return hubFetchFile(path);
}

/** Put such a file into the vault; its version there, which the next sync sees as unchanged. */
export async function putVaultFile(path: string, blob: Blob): Promise<string> {
  if (!hubActive()) throw new HubError("Sign in to the sync service first (Vault & settings → Vault & sync)", 0);
  await whenIdle();
  const sha = await hubPutFile(path, blob);
  setOther({ ...lastOther, [path]: sha });
  void syncNow();
  return sha;
}

/** Take such a file out of the vault (gone already is fine). */
export async function deleteVaultFile(path: string): Promise<void> {
  if (!hubActive()) return;
  await whenIdle();
  await hubDeleteFile(path);
  const { [path]: _gone, ...rest } = lastOther;
  setOther(rest);
  void syncNow();
}

const localStore: LocalStore = {
  records: allRecords,
  get: getRecord,
  applyRemote,
  settle,
  sending: markSent,
  add: (path, content) => writeFile(path, content),
};

// ── running ───────────────────────────────────────────────────
let running: Promise<void> | null = null;
let again = false;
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
  if (!hubActive()) return Promise.resolve();
  const locking = lockingNow(); // the notes are being locked (src/state/privacy.ts): after that
  if (locking && !running) return locking.then(() => syncNow(force));
  if (running) { again = true; return running; }
  running = (async () => {
    setStatus({ kind: "busy" });
    try {
      const prev = ((await getMeta<SyncState>("sync")) ?? {}) as SyncState;
      let locked: Set<string> | undefined; // worked out once per sync, if a sketch goes out
      const codec = makeCodec(getPassphrase, (p) => (locked ??= lockedSketches()).has(p), notesLocked);
      const remote = await hubRemote();
      if (!remote) {
        await loadVaultKeys();
        throw new HubError(vaultKeys() ? "Signed out of the sync service: sign in again (Vault & settings → Sync)" : "Type your passphrase to open the vault here (Vault & settings → Sync)", 401);
      }
      const r = await syncOnce(remote, localStore, prev, { force, codec });
      await setMeta("sync", r.state);
      if (r.other) setOther(r.other);
      status.last = Date.now();
      syncedOnce = true;
      pulledCount += r.pulled;
      if (r.held.length) setStatus({ kind: "pending", text: notesLocked() ? "Needs your PIN" : "Needs passphrase", detail: `${r.held.length === 1 ? "A locked note waits" : `${r.held.length} locked notes wait`} for your ${notesLocked() ? "PIN" : "passphrase"} on this device before they go to the vault (Locked notes, below).` });
      else setStatus({ kind: allRecords().some((x) => x.dirty) ? "pending" : "ok" });
      if (r.conflicts.length) showToast(r.conflicts.length === 1 ? "Edited in two places: kept both copies" : `${r.conflicts.length} files edited in two places: kept both copies`);
      if (r.pulled) syncListeners.forEach((l) => l());
    } catch (e) {
      const msg = (e as Error).message;
      setStatus(e instanceof HubError && e.status === 0 && !navigator.onLine ? { kind: "offline", detail: "Changes are saved here and go out when you're back online." } : { kind: "error", detail: msg });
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

/** A change goes out this long after the last one (a small message, not a commit). */
const IDLE_MS = 2000;
let idleTimer = 0;

function schedulePush() {
  if (!hubActive()) return;
  if (status.kind === "ok") setStatus({ kind: "pending" });
  clearTimeout(idleTimer);
  idleTimer = window.setTimeout(uploadNow, IDLE_MS);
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

/** Leaving with one small change: one push with `keepalive`, which the browser finishes even if the app is
    suspended. `sent` is set first, so a push that lands unheard is known as mine. Returns false when it doesn't apply. */
function hubQuick(): boolean {
  if (!syncedOnce || running || !vaultKeys()) return false;
  let locked: Set<string> | undefined;
  const r = quickPushOf(allRecords(), (x) =>
    // from the version this device merged last: a newer one read by a sync that then failed isn't in this text
    knownVersion(x.path) === x.baseSha
    && !(x.path.endsWith(".md") && isPrivate(x.content)) && !(isSketchPath(x.path) && (locked ??= lockedSketches()).has(x.path)));
  if (!r) return false;
  const { path, content, rev } = r;
  markSent([{ path, content }]);
  clearTimeout(idleTimer);
  running = (async () => {
    setStatus({ kind: "busy" });
    try {
      await hubQuickPush(path, content);
      // its "sha" as the service remote names it: the next sync sees it unchanged
      settle([{ path, rev, content, sha: knownVersion(path) }]);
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
  if (!hubActive()) return;
  stopLive();
  if (unsent() && !hubQuick()) void syncNow();
}

export function startSync() {
  void getMeta<Record<string, string>>("other").then((o) => { if (o && !Object.keys(lastOther).length) { lastOther = o; syncListeners.forEach((l) => l()); } });
  onLocalChange(schedulePush);
  whenRemoteChanges(() => void syncNow());
  whenSignedOut(() => { stopLive(); setStatus({ kind: "error", detail: "Signed out of the sync service: sign in again (Vault & settings → Sync)" }); });
  if (hubActive()) void loadVaultKeys().then(() => { void syncNow(); void startLive(); });
  document.addEventListener("visibilitychange", () => {
    if (!vaultConnected()) return;
    if (document.visibilityState === "visible") { void syncNow(); void startLive(); }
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
  window.addEventListener("online", () => { if (vaultConnected()) { void syncNow(); restartLive(); } });
}
