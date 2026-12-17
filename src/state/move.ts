/* Moving the vault from GitHub to the sync service, and switching a device over (PLAN.md §43, milestone 175).

   The move (once, on one device, best the Mac):
     1. a last GitHub sync, so nothing here is unsent;
     2. `.hub/moved.json` into the GitHub vault: from then on every device's GitHub sync refuses to push
        (src/state/sync.ts), so no edit lands on GitHub after the copy is made; a device's unsent edits wait on it
        until it switches, and then merge;
     3. a new vault key, wrapped with the passphrase, on the service;
     4. every text file sealed and pushed (locked notes stay in their Meld blocks, as on GitHub), then the big
        files (PDFs, locked files, EPUBs) from GitHub into R2;
     5. everything read back from the service and compared with this device's copy;
     6. this device switches: GitHub becomes read-only here, and its sync state points at the service.

   Switching another device: a last GitHub sync (refused pushes stay unsent), the vault key opened with the
   passphrase, GitHub read-only, and a fresh sync with the service: files the same on both sides just take the
   service's version number; an edit made here and never sent merges with the service's copy (its GitHub copy is
   the common ancestor). */
import { allRecords, applyRemote, readFile, unstamped, writeFile } from "./store";
import { FEED_BRANCH, FEED_DATA_PATH, FEED_FILE, FEED_STATE_PATH, STATE_FILE } from "../../shared/feed.ts";
import { setMeta } from "./db";
import { getPassphrase, savePassphrase } from "../lib/passphrase";
import { lockedSketches } from "./sketches";
import { isSynced } from "../../shared/vault.ts";
import { makeCodec } from "../../shared/private.ts";
import { fileIdOf, openFileBody, sealFileBody } from "../../shared/sealed.ts";
import {
  HubError, createVaultKey, currentMirror, resetMirror, hubApi, hubConfig, hubPutFile, loadVaultKeys, openVaultKey, serviceVault, setHubConfig, startLive, vaultKeys,
  type Change, type Mirror,
} from "./hubsync";
import { fetchBranchText, fetchVaultFile, getConfig, makeGithubReadOnly, otherFiles, refreshSyncStatus, syncNow, syncStatusNow, whenIdle } from "./sync";

export const MOVED_MARK = ".hub/moved.json";

export interface MoveProgress { step: string; done?: number; of?: number }

const b64u = (b: Uint8Array) => {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

/** What stops a move now, or null. */
export async function moveProblem(): Promise<string | null> {
  if (!hubConfig()?.session) return "Sign in to the sync service first.";
  if (!getConfig()) return "This device isn't connected to the GitHub vault, so there's nothing here to move.";
  if (!getPassphrase()) return "Choose your passphrase first (Locked notes, below): it's what opens the vault on your other devices.";
  if ((await serviceVault()) === "ready") return "The sync service has a vault already: use it on this device instead.";
  if (Object.keys(otherFiles()).length) {
    try { await hubApi()("GET", "/f"); } catch (e) {
      if (e instanceof HubError && e.status === 503) return "The vault has PDFs and files, and the sync service's file storage (R2) isn't turned on yet: see hub-sync's README.";
      throw e;
    }
  }
  return null;
}

/** Move the vault to the sync service (steps above). Throws with what went wrong; nothing switches unless every file checks out. */
export async function moveVault(progress: (p: MoveProgress) => void): Promise<void> {
  const problem = await moveProblem();
  if (problem) throw new Error(problem);

  // a move that stopped after its mark reached GitHub (and maybe after the key reached the service) carries on: GitHub
  // refuses pushes once the mark is there, so changes made here since come along in the move instead
  const marked = readFile(MOVED_MARK) != null;
  progress({ step: marked ? "Reading the last changes from GitHub" : "Sending the last changes to GitHub" });
  await syncNow();
  await whenIdle();
  if (!marked) {
    const st = syncStatusNow();
    if (st.kind === "error" || st.kind === "offline") throw new Error(`GitHub: ${st.detail ?? st.text}`);
    if (allRecords().some((r) => r.dirty && isSynced(r.path))) throw new Error("Some changes here haven't reached GitHub yet (a locked note without the passphrase?). Sync, then try again.");

    progress({ step: "Telling your other devices to stop writing to GitHub" });
    writeFile(MOVED_MARK, JSON.stringify({ movedTo: "hub-sync", at: new Date().toISOString(), note: "This vault now lives on Knowledge Hub's sync service (PLAN.md §43). This copy is read-only." }, null, 2) + "\n");
    await syncNow();
    await whenIdle();
    if (allRecords().some((r) => r.dirty && isSynced(r.path))) throw new Error("Couldn't write the move's mark to GitHub. Try again.");
  }

  // the feed's last run comes along (on the service it's a vault file: src/jobs/feed.ts)
  for (const [file, path] of [[FEED_FILE, FEED_DATA_PATH], [STATE_FILE, FEED_STATE_PATH]] as const) {
    try { const r = await fetchBranchText(file, FEED_BRANCH); if (r?.text) unstamped(() => writeFile(path, r.text)); } catch { /* no feed yet */ }
  }

  progress({ step: "Making the vault's key" });
  if ((await serviceVault()) === "started") {
    // the key an earlier try sent, nothing else yet: use it
    if (!(await openVaultKey())) throw new Error("The sync service has a vault key from an earlier try that this device's passphrase doesn't open. Enter the passphrase you had then under Locked notes, and try again.");
  } else await createVaultKey();
  const keys = vaultKeys()!;
  const api = hubApi();

  // the text files, sealed (a locked note as GitHub has it)
  const codec = makeCodec(getPassphrase, (p) => lockedSketches().has(p));
  const files = allRecords().filter((r) => isSynced(r.path) && !r.deleted);
  const mirror: Mirror = { seq: 0, files: {} };
  const sent = new Map<string, string>(); // path → the text as sent (plain)
  let batch: { id: string; path: string; body: string; text: string }[] = [];
  let size = 0, done = 0;
  const flush = async () => {
    if (!batch.length) return;
    const r = await api<{ seq: number; vers: Record<string, number> }>("POST", "/v/push", { changes: batch.map((b) => ({ id: b.id, base: 0, body: b.body })) });
    for (const b of batch) { mirror.files[b.id] = { ver: r.vers[b.id], path: b.path }; sent.set(b.path, b.text); }
    mirror.seq = r.seq;
    done += batch.length;
    progress({ step: "Sending your notes, sealed", done, of: files.length });
    batch = []; size = 0;
  };
  for (const r of files) {
    const out = await codec.seal(r.path, r.content);
    if (out == null) throw new Error(`${r.path} can't be sealed on this device (its passphrase?)`);
    const id = await fileIdOf(keys, r.path);
    const body = b64u(await sealFileBody(keys, id, r.path, out));
    if (batch.length && (size + body.length > 5_000_000 || batch.length >= 400)) await flush();
    batch.push({ id, path: r.path, body, text: r.content });
    size += body.length;
  }
  await flush();
  await resetMirror(mirror);

  // the big files, from GitHub into R2
  const other = Object.keys(otherFiles());
  let n = 0;
  for (const path of other) {
    progress({ step: "Moving PDFs and files", done: n, of: other.length });
    const blob = await fetchVaultFile(path); // still GitHub: this device isn't switched yet
    await hubPutFile(path, blob);
    n++;
  }
  progress({ step: "Moving PDFs and files", done: n, of: other.length });

  // read it all back and compare
  progress({ step: "Checking every file" });
  const back = new Map<string, string>();
  for (let since = 0; ;) {
    const r = await api<{ seq: number; changes: Change[]; more: boolean }>("GET", `/v/changes?since=${since}`);
    for (const c of r.changes) if (c.body) { const o = await openFileBody(keys, c.id, unb64u(c.body)); back.set(o.path, o.text); }
    since = r.seq;
    if (!r.more) break;
  }
  const bad: string[] = [];
  for (const r of files) {
    const want = await codec.seal(r.path, r.content);
    const got = back.get(r.path);
    // a locked note is sealed again with a fresh IV each time: compare what it opens to
    if (got == null || (got !== want && (await codec.open(r.path, got)) !== r.content)) bad.push(r.path);
  }
  for (const p of other) if (!back.has(p)) bad.push(p);
  if (bad.length) throw new Error(`${bad.length} files didn't check out on the sync service (${bad.slice(0, 3).join(", ")}${bad.length > 3 ? "…" : ""}). Nothing was switched; GitHub is as it was, but its devices stop writing until you switch.`);

  progress({ step: "Switching this device over" });
  await switchHere(mirror);
}

/** Point this device's copy at the service, with the mirror as it is now: every file the same on both sides. */
async function switchHere(mirror: Mirror) {
  await whenIdle();
  const m = currentMirror() ?? mirror;
  const shaOf = (id: string, ver: number) => `${id}.${ver}`;
  const files: Record<string, string> = {};
  const settle: { path: string; content: string; sha: string }[] = [];
  for (const [id, f] of Object.entries(m.files)) {
    if (!isSynced(f.path)) continue;
    files[f.path] = shaOf(id, f.ver);
    const text = readFile(f.path);
    if (text != null) settle.push({ path: f.path, content: text, sha: shaOf(id, f.ver) });
  }
  applyRemote(settle);
  await setMeta("sync", { head: String(m.seq), tree: String(m.seq), files });
  await setMeta("other", Object.fromEntries(Object.entries(m.files).filter(([, f]) => !isSynced(f.path)).map(([id, f]) => [f.path, shaOf(id, f.ver)])));
  await makeGithubReadOnly();
  const c = hubConfig()!;
  await setHubConfig({ ...c, active: true });
  refreshSyncStatus();
  void syncNow();
  void startLive();
}

/** Use the service's vault on this device (another device moved it). `pass`: typed when this device has none. */
export async function joinVault(pass?: string): Promise<boolean> {
  await loadVaultKeys();
  if (getConfig()) { await syncNow(); await whenIdle(); } // GitHub refuses pushes after the move: they stay unsent and merge below
  if (!(await openVaultKey(pass ?? getPassphrase()))) return false;
  if (pass && !getPassphrase()) await savePassphrase(pass); // the same passphrase opens locked notes
  await whenIdle();
  await makeGithubReadOnly();
  await resetMirror({ seq: 0, files: {} });
  await setMeta("sync", {});
  const c = hubConfig()!;
  await setHubConfig({ ...c, active: true });
  refreshSyncStatus();
  await syncNow(true);
  void startLive();
  return true;
}

/** Whether a GitHub vault's file list carries the move's mark. */
export const movedMark = (paths: Iterable<string>) => { for (const p of paths) if (p === MOVED_MARK) return true; return false; };

