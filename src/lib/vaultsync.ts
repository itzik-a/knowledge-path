/* One sync between this device and the vault repo, independent of the browser so it can be tested
   against a fake GitHub (tests/sync.test.ts).

   For every file, comparing this device's copy (its text, the base it last synced, that base's blob sha,
   dirty or not) with the vault's blob sha:
     same sha, not dirty                → nothing
     same sha, dirty                    → push my change (or my removal)
     vault changed, mine clean          → take the vault's
     vault changed, mine dirty          → three-way merge (base, mine, vault); if lines clash, the vault's copy
                                          keeps the name and mine is saved beside it as "… (conflict <date>).md"
                                          (a sketch merges by strokes: what either side drew or erased; .hub/cards.json card by card;
                                          the feed's .hub/feed/settings.json source / topic by source / topic and marks.json entry by entry;
                                          .hub/nutrition/foods.json name by name)
     vault changed, I removed it        → the vault's edit wins (the file comes back)
     gone from the vault, mine clean    → remove here
     gone from the vault, mine dirty    → push mine again
     never synced (a starter file)      → kept if the vault has it or the vault is empty, dropped otherwise
   Then all pushes go out as one commit. If the vault moved meanwhile, the whole thing runs again.

   A push can land without this device hearing back (the app closed or lost the connection mid-push, or the
   new tree couldn't be read back). So what goes out is remembered first (`sent`); a later sync that finds
   exactly that text in the vault knows it's my own push, not an edit from elsewhere, and only my edits since
   are left to send (a removal since still goes out). Without that, a new note typed on after such a push
   always became a conflict copy (no common ancestor), and an edit to the same lines did too.

   A `Codec` (private notes, shared/private.ts) changes text on the way: `open` what comes from the vault
   (decrypt; what it can't open stays as it is), `seal` what goes to it (encrypt; null holds a file back,
   still dirty, e.g. a private note on a device without the passphrase). Everything in between, merges
   included, sees the plain text. */
import { diff3Merge } from "node-diff3";
import { ANIME_PATH, mergeAnime } from "../../shared/anime.ts";
import { isCardsPath, mergeCards } from "../../shared/cards.ts";
import { isSeenPath, mergeSeen } from "../../shared/bookimport.ts";
import { isFoodsPath, mergeFoods } from "../../shared/foods-file.ts";
import { isFeedDataPath, isFeedMarksPath, isFeedSettingsPath, mergeFeedData, mergeFeedMarks, mergeFeedSettings } from "../../shared/feed.ts";
import { isWorkoutPath, mergeWorkoutFile } from "../workout/lib/files";
import { mergeLogLines } from "../../shared/habits.ts";
import { isSketchPath, mergeSketch } from "../../shared/sketch.ts";
import { basename, dirname, isSynced, kindOf, setFrontmatter, splitUpdated, todayISO } from "../../shared/vault.ts";
import type { FileRec } from "../state/db";

export interface Head { commit: string; tree: string }
export interface TreeEntry { path: string; sha: string; size?: number }

export interface Remote {
  /** The branch head, or "unchanged" when it's the same as `known` (a free 304). Makes the first commit in an empty repo. */
  head(known?: string): Promise<Head | "unchanged">;
  tree(treeSha: string): Promise<TreeEntry[]>;
  blob(sha: string): Promise<string>;
  /** One commit on top of `parent`; throws Moved if the branch moved meanwhile. */
  commit(parent: Head, changes: { path: string; content: string | null }[], message: string): Promise<Head>;
}

export class Moved extends Error {}

export interface LocalStore {
  records(): FileRec[];
  get(path: string): FileRec | undefined;
  applyRemote(changes: { path: string; content: string | null; sha?: string; dirty?: boolean; base?: string }[]): void;
  settle(done: { path: string; rev: number; content: string | null; sha?: string }[]): void;
  /** A new local file (a conflict copy), dirty. */
  add(path: string, content: string): void;
  /** Right before a push: the plain text going out per file, kept until the push is settled. */
  sending(out: { path: string; content: string }[]): void;
}

export interface Codec {
  open(path: string, text: string): Promise<string>;
  seal(path: string, text: string): Promise<string | null>;
}

export interface SyncState { head?: string; tree?: string; files?: Record<string, string> }

export interface SyncResult {
  state: SyncState;
  pulled: number;
  pushed: number;
  conflicts: string[];
  /** Files in the vault the app doesn't keep (images, PDFs): path → sha */
  other: Record<string, string>;
  /** Files not pushed because the codec held them back. */
  held: string[];
}

/** A line-based three-way merge; null when the two sides change the same lines differently.
    With `logs` (habit and recipe files), a clash made only of log lines keeps the days logged on either side. */
export function merge3(base: string, mine: string, theirs: string, opts: { logs?: boolean } = {}): string | null {
  if (mine === theirs || theirs === base) return mine;
  if (mine === base) return theirs;
  // both sides edited a note: their `updated:` stamps always clash, so merge without them and keep the later one
  const st = splitUpdated(mine, theirs);
  if (st) {
    const m = merge3(st.strip(base), st.strip(mine), st.strip(theirs), opts);
    return m == null ? null : setFrontmatter(m, { updated: st.later });
  }
  const split = (s: string) => s.split("\n");
  const regions = diff3Merge(split(mine), split(base), split(theirs), { excludeFalseConflicts: true });
  const out: string[] = [];
  for (const r of regions) {
    if (r.ok) { out.push(...r.ok); continue; }
    // Edits to neighbouring lines land in one clash; with the same line count on every side, take each line
    // from whichever side changed it. Only a line changed differently on both sides is a real conflict.
    const { a, o, b } = r.conflict;
    const logs = opts.logs ? mergeLogLines(a, o, b) : null;
    if (logs) { out.push(...logs); continue; }
    if (a.length !== o.length || b.length !== o.length) return null;
    for (let i = 0; i < o.length; i++) {
      if (a[i] === o[i]) out.push(b[i]);
      else if (b[i] === o[i] || a[i] === b[i]) out.push(a[i]);
      else return null;
    }
  }
  return out.join("\n");
}

export function conflictPath(path: string, taken: (p: string) => boolean, day = todayISO()): string {
  const dir = dirname(path);
  const ext = path.match(/\.[a-z]+$/i)?.[0] ?? ".md";
  const name = basename(path).replace(new RegExp(`\\${ext}$`), "");
  for (let i = 1; ; i++) {
    const p = `${dir ? dir + "/" : ""}${name} (conflict ${day}${i > 1 ? ` ${i}` : ""})${ext}`;
    if (!taken(p)) return p;
  }
}

async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) await fn(items[i++]); }));
}

interface Opts { force?: boolean; message?: string; codec?: Codec }

export async function syncOnce(remote: Remote, local: LocalStore, prev: SyncState, opts: Opts = {}): Promise<SyncResult> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await run(remote, local, prev, opts);
    } catch (e) {
      if (!(e instanceof Moved) || attempt >= 3) throw e;
      prev = { ...prev, head: undefined }; // the vault moved under us: read it again
    }
  }
}

async function run(remote: Remote, local: LocalStore, prev: SyncState, opts: Opts): Promise<SyncResult> {
  const codec = opts.codec;
  const dirty = local.records().some((r) => r.dirty && isSynced(r.path));
  const h = await remote.head(opts.force ? undefined : prev.head);
  if (h === "unchanged" && !dirty && prev.files) return { state: prev, pulled: 0, pushed: 0, conflicts: [], other: {}, held: [] };

  const head: Head = h === "unchanged" ? { commit: prev.head!, tree: prev.tree! } : h;
  let entries: TreeEntry[];
  if (head.tree === prev.tree && prev.files) entries = Object.entries(prev.files).map(([path, sha]) => ({ path, sha }));
  else entries = await remote.tree(head.tree);

  const remoteFiles = new Map<string, string>();
  const other: Record<string, string> = {};
  for (const e of entries) (isSynced(e.path) ? remoteFiles.set(e.path, e.sha) : (other[e.path] = e.sha));
  const vaultEmpty = remoteFiles.size === 0;

  // download what changed in the vault
  const need: { path: string; sha: string }[] = [];
  for (const [path, sha] of remoteFiles) {
    const r = local.get(path);
    if (!r || r.baseSha !== sha) need.push({ path, sha });
  }
  const got = new Map<string, string>();
  await pool(need, 8, async ({ path, sha }) => {
    const text = await remote.blob(sha);
    got.set(path, codec ? await codec.open(path, text) : text);
  });

  // decide, using this device's records as they are now (edits may have happened while downloading)
  const apply: Parameters<LocalStore["applyRemote"]>[0] = [];
  const conflicts: string[] = [];
  let pulled = 0;
  for (const [path, sha] of remoteFiles) {
    const r = local.get(path);
    if (r && r.baseSha === sha) continue;
    const theirs = got.get(path)!;
    if (!r || !r.dirty) { apply.push({ path, content: theirs, sha }); if (!r || r.content !== theirs) pulled++; continue; }
    // the vault has exactly what this device last sent: that push landed, nothing changed elsewhere
    const mine = r.sent != null && r.sent === theirs;
    if (r.deleted) { if (!mine) { apply.push({ path, content: theirs, sha }); pulled++; } continue; } // mine: the removal goes out
    if (r.content === theirs) { apply.push({ path, content: theirs, sha }); continue; }
    if (mine) { apply.push({ path, content: r.content, sha, base: theirs, dirty: true }); continue; } // my edits since go out
    const merged = (isSketchPath(path) ? mergeSketch(r.base ?? "", r.content, theirs)
      : isCardsPath(path) ? mergeCards(r.base ?? "", r.content, theirs)
      : isFeedSettingsPath(path) ? mergeFeedSettings(r.base ?? "", r.content, theirs)
      : isFeedMarksPath(path) ? mergeFeedMarks(r.base ?? "", r.content, theirs)
      : isFeedDataPath(path) ? mergeFeedData(path, r.content, theirs)
      : isFoodsPath(path) ? mergeFoods(r.base ?? "", r.content, theirs)
      : isSeenPath(path) ? mergeSeen(r.base ?? "", r.content, theirs)
      : isWorkoutPath(path) ? mergeWorkoutFile(path, r.base ?? "", r.content, theirs)
      : null)
      ?? merge3(r.base ?? "", r.content, theirs, { logs: kindOf(path) === "habit" || kindOf(path) === "recipe" })
      // the anime list: what a line-by-line merge can't do (a +1 on each device), show by show
      ?? (path === ANIME_PATH ? mergeAnime(r.base ?? "", r.content, theirs) : null);
    if (merged != null) {
      apply.push({ path, content: merged, sha, base: theirs, dirty: merged !== theirs });
      if (merged !== r.content) pulled++;
    } else {
      apply.push({ path, content: theirs, sha });
      const cp = conflictPath(path, (p) => !!local.get(p) || remoteFiles.has(p));
      local.add(cp, r.content);
      conflicts.push(cp);
      pulled++;
    }
  }
  for (const r of local.records()) {
    if (!isSynced(r.path) || remoteFiles.has(r.path)) continue;
    if (r.baseSha) {
      // it was in the vault and now isn't
      if (r.deleted) apply.push({ path: r.path, content: null });
      else if (r.dirty) apply.push({ path: r.path, content: r.content, dirty: true, base: "" });
      else { apply.push({ path: r.path, content: null }); pulled++; }
    } else if (r.deleted) {
      apply.push({ path: r.path, content: null }); // sent, then removed, and the push never landed: nothing to do
    } else if (!r.dirty && !vaultEmpty) {
      apply.push({ path: r.path, content: null }); // a starter file the vault doesn't have
    }
  }
  local.applyRemote(apply);

  // push
  const push = local.records()
    .filter((r) => isSynced(r.path) && (r.dirty || (vaultEmpty && !r.baseSha && !r.deleted)))
    .filter((r) => !(r.deleted && !remoteFiles.has(r.path)))
    .map((r) => ({ path: r.path, rev: r.rev, content: r.deleted ? null : r.content }));
  // what the vault gets (encrypted where it must be); the device keeps what it has
  const out = new Map<string, string | null>();
  const held: string[] = [];
  for (const p of push) {
    const sealed = p.content == null || !codec ? p.content : await codec.seal(p.path, p.content);
    if (sealed == null && p.content != null) held.push(p.path);
    else out.set(p.path, sealed);
  }
  if (held.length) push.splice(0, push.length, ...push.filter((p) => out.has(p.path)));
  let state: SyncState = { head: head.commit, tree: head.tree, files: Object.fromEntries(remoteFiles) };
  if (push.length) {
    local.sending(push.flatMap((p) => (p.content == null ? [] : [{ path: p.path, content: p.content }])));
    const next = await remote.commit(head, push.map(({ path }) => ({ path, content: out.get(path) ?? null })), opts.message ?? commitMessage(push));
    // It's in the vault now: settle even if the tree can't be read back. Then the shas are unknown, and the
    // next sync reads the tree and finds the same text (`sent`), so there's nothing to merge.
    let files: Record<string, string> | undefined;
    try {
      const tree = await remote.tree(next.tree);
      files = {};
      for (const e of tree) if (isSynced(e.path)) files[e.path] = e.sha;
    } catch { /* settled below without shas */ }
    local.settle(push.map((p) => ({ ...p, sha: p.content == null ? undefined : files?.[p.path] })));
    state = files ? { head: next.commit, tree: next.tree, files } : { head: next.commit, tree: next.tree };
  }
  return { state, pulled, pushed: push.length, conflicts, other, held };
}

export function commitMessage(push: { path: string; content: string | null }[]): string {
  const names = push.map((p) => basename(p.path));
  const verb = push.every((p) => p.content == null) ? "Remove" : "Update";
  return push.length <= 3 ? `${verb} ${names.join(", ")}` : `${verb} ${names.slice(0, 2).join(", ")} and ${push.length - 2} more`;
}

// ── when to sync (src/state/sync.ts) ──────────────────────────
// Changes stay on the device until ⌘S, leaving the app or 10 minutes after the first one, except a change that asks
// the vault's Action for something (it goes at once), and the app checks the vault while the Action owes it an answer.

const PENDING = /^(?:enrich|summarize|book):[ \t]*["']?pending["']?[ \t]*$/m;
/** The frontmatter block of a file's text, "" when it has none. */
const fmOf = (s?: string) => {
  if (!s?.startsWith("---")) return "";
  const end = s.indexOf("\n---", 3);
  return end < 0 ? "" : s.slice(0, end);
};
const isRequest = (p: string) => p.startsWith(".hub/requests/") && p.endsWith(".json");

/** A change here that asks the vault's Action for work (a request, or a link / recipe / book newly waiting to be
    filled in): it goes out at once rather than with the next save. */
export function asksTheVault(r: FileRec): boolean {
  if (!r.dirty || r.deleted) return false;
  if (isRequest(r.path)) return r.content !== r.base;
  return PENDING.test(fmOf(r.content)) && !PENDING.test(fmOf(r.base));
}

/** The Action owes this file an answer (an unanswered request, a link still being filled in), so it's worth
    checking the vault now and then. The feed's requests are answered on its own branch (src/state/feed.ts). */
export function waitsOnVault(r: FileRec): boolean {
  if (r.deleted) return false;
  if (isRequest(r.path)) {
    if (r.path.startsWith(".hub/requests/feed-")) return false;
    try {
      const j = JSON.parse(r.content) as Record<string, unknown>;
      return j.kind !== "feed" && !j.ready && !j.error && !j.answer;
    } catch { return false; }
  }
  return r.path.endsWith(".md") && PENDING.test(fmOf(r.content));
}

/** The most a quick push may carry: GitHub wants base64 (4/3 the size) in JSON, and a keepalive request's body
    may be at most 64 KB. */
export const QUICK_MAX = 40_000;

/** Leaving the app with exactly one small changed file (not a removal, and one `canSend` allows: no locked note or
    sketch, which must be sealed first): that file, to go out in one request; else null (the whole sync). */
export function quickPushOf(records: FileRec[], canSend: (r: FileRec) => boolean = () => true): FileRec | null {
  const dirty = records.filter((r) => r.dirty && isSynced(r.path));
  if (dirty.length !== 1) return null;
  const r = dirty[0];
  if (r.deleted || !canSend(r) || new TextEncoder().encode(r.content).length > QUICK_MAX) return null;
  return r;
}
