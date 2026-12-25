/* Private notes on this device: the passphrase, unlocking what came from the vault encrypted, making a note
   private, changing the passphrase, and locking this device again. The format and the crypto are
   shared/private.ts; the sync encrypts and decrypts on the way (src/state/sync.ts).

   The PIN lock (PLAN.md §58; its record and crypto are src/lib/notelock.ts), off until it's turned on for a device. With
   it on, what's on the disk is always encrypted, also while the notes are open (`forDisk`, asked by store.ts before each
   save); opening them decrypts in memory only, and locking encrypts what's in memory and forgets the keys. They lock when
   the app starts, AWAY_MS after going away, and from Lock now. */
import { useSyncExternalStore } from "react";
import { decryptText, encryptText, forgetKeys, isLockedName, isPrivateFile, isSealed, isSealedFile, newLockedName, openAny, sealAny, withTitle, type Pass } from "../../shared/private.ts";
import { isSketchPath } from "../../shared/sketch.ts";
import { basename, dirname, kindOf, setFrontmatter, splitFrontmatter, uniquePath } from "../../shared/vault.ts";
import { docHref } from "../lib/route";
import { retitle } from "./actions";
import { forgetAllListen, forgetListen, stopLockedListen } from "../lib/listen";
import { inMacApp, mac } from "../lib/native";
import {
  closed, dropNoteLock, isKeptPass, lockingNow, makeNoteLock, needsPin, noteLock, notesLocked, opened, passByFace, passByPin, setLocking,
} from "../lib/notelock";
import { getPassphrase, keepInMemoryOnly, savePassphrase, usePassphraseNow } from "../lib/passphrase";
import { closeSheetReq, currentSheet, openSheet } from "../lib/sheets";
import { showToast } from "../lib/toast";
import { sheetHolds } from "../lib/unsaved";
import { loadAll, type FileRec } from "./db";
import { sweepFoodLog } from "./foodlog";
import { allRecords, allSaved, flush, getRecord, isLocked, markDirty, readFile, renameFile, replaceTexts, saveAgain, sealOnDisk, taken, writeFile } from "./store";
import { lockedSketches, sketchesOf } from "./sketches";
import { syncNow, whenIdle } from "./sync";
import { forgetAttachments, opensFilesKey, rewrapFilesKey } from "./attachments";
import { dropVaultKeyCopy, keepVaultKeyCopy, rewrapVaultKey } from "./hubsync";
import { isPart, lockLeft, lockParts } from "./lockparts";

export const MIN_PASSPHRASE = 8;

const md = () => allRecords().filter((r) => !r.deleted && r.path.endsWith(".md") && !r.path.startsWith(".hub/"));
/** Private notes here that are still encrypted (they came from the vault before this device had the passphrase). */
export const sealedHere = () => md().filter((r) => isSealed(r.content));
/** Files that are locked by what they say themselves: the notes, and the app's own about one (src/state/lockparts.ts). */
const lockedHere = () => [...md(), ...allRecords().filter((r) => !r.deleted && isPart(r.path))].filter((r) => isPrivateFile(r.path, r.content) && !isSealedFile(r.path, r.content));
/** Every file still encrypted here: those notes, their sketches, what's about them. */
const sealedFiles = () => allRecords().filter((r) => !r.deleted && isSealedFile(r.path, r.content));

/** Every file that's locked and readable here: the notes, what's about them, their sketches. */
const lockedPaths = () => [...new Set([...lockedHere().map((r) => r.path), ...lockedSketches()])];

type Copies = Pick<FileRec, "path" | "content" | "base" | "sent">;
/** A locked file with every copy of its text encrypted: the text last synced and the one last sent too. One from before it
    was locked is dropped ("", not missing: that would say it was never in the vault); at worst a later clash keeps both
    versions. */
async function encrypted(r: FileRec, pass: Pass): Promise<Copies> {
  const sketch = isSketchPath(r.path);
  const content = await sealAny(r.path, r.content, pass);
  const seal = async (t: string | undefined) => (t == null ? undefined : t === r.content ? content : sketch || isPrivateFile(r.path, t) ? sealAny(r.path, t, pass) : "");
  return { path: r.path, content, base: await seal(r.base), sent: await seal(r.sent) };
}
/** One removed here and still waiting to be removed from the vault: only that it's gone is needed. */
const emptied = (r: FileRec): Copies => ({ path: r.path, content: "", base: r.base == null ? undefined : "", sent: r.sent == null ? undefined : "" });
/** All of them as they're kept while locked. */
async function lockedTexts(pass: Pass): Promise<Copies[]> {
  const out: Copies[] = [];
  for (const p of lockedPaths()) out.push(await encrypted(getRecord(p)!, pass));
  for (const r of allRecords()) if (r.deleted) out.push(emptied(r));
  return out;
}

/** Decrypt what's still encrypted here with `pass`; how many it opened. */
async function reveal(pass: Pass): Promise<number> {
  const opened: { path: string; was: string; content: string; base?: string; sent?: string }[] = [];
  for (const r of sealedFiles()) {
    const content = await openAny(r.path, r.content, pass);
    if (content == null) continue;
    const base = r.base == null ? undefined : r.base === r.content ? content : (await openAny(r.path, r.base, pass)) ?? r.base;
    const sent = r.sent == null ? undefined : r.sent === r.content ? content : (await openAny(r.path, r.sent, pass)) ?? r.sent;
    opened.push({ path: r.path, was: r.content, content, base, sent });
  }
  await whenIdle();
  // only files that didn't change meanwhile (a sync may have brought newer ones; it decrypts those itself)
  replaceTexts(opened.filter((o) => getRecord(o.path)?.content === o.was), noteLock() !== "off");
  return opened.length;
}

/** Use a passphrase on this device. With private notes here still encrypted, it must open them. */
export async function enterPassphrase(pass: string): Promise<boolean> {
  const sealed = sealedFiles().length;
  forgetKeys();
  if (sealed && !(await reveal(pass))) return false;
  if (!sealed && !(await opensFilesKey(pass))) return false; // no locked note here to try it on: the files key tells
  await savePassphrase(pass);
  if (noteLock() !== "off") await saveAgain(lockedPaths()); // what's kept here, encrypted with it too
  forgetAttachments(); // files shown as locked open now
  void syncNow(true); // private notes waiting for it go out; anything encrypted in the vault comes in readable
  return true;
}

/** A new passphrase: every private note goes to the vault again, encrypted with it, and the files key is wrapped with it.
    The vault's own key on the sync service first: if that can't be done (offline, say) this throws and nothing has
    changed, rather than leaving a vault that opens with the old passphrase and notes that open with the new one. */
export async function changePassphrase(pass: string) {
  if (needsPin()) throw new Error("choose a new PIN first");
  const old = getPassphrase();
  if (old) await rewrapVaultKey(old, pass); // PLAN.md §43
  await savePassphrase(pass);
  forgetKeys();
  if (old) void rewrapFilesKey(old, pass); // locked files: only their key is wrapped again
  markDirty(lockedPaths());
  void syncNow();
  showToast("Passphrase changed: type the new one on your other devices");
}

/** Forget the passphrase here: private notes on this device are encrypted again until it's typed in. */
export async function lockDevice() {
  const pass = getPassphrase();
  if (!pass) return;
  await lockLeft(true); // while it can be done: what a note locked earlier left readable here
  // a push not heard back from: settled first if it can be, as an encrypted text can't be told to be mine later
  if (allRecords().some((r) => r.sent != null)) await syncNow();
  await whenIdle();
  replaceTexts(await lockedTexts(pass));
  await savePassphrase(null);
  forgetKeys();
  forgetAttachments(); // locked files are stored encrypted here: forgetting the key is enough
  forgetAllListen();
}

// ── the PIN lock ──────────────────────────────────────────────

/** Locks this long after going away. */
export const AWAY_MS = 5 * 60_000;
/** The keys, for a moment after locking: something that was on its way (a sync) may still bring a readable text. */
let late: Pass | null = null;
/** Sketches of locked notes known to be encrypted on the disk. */
const onDisk = new Set<string>();

/** What store.ts saves instead of these records: locked ones encrypted. A sketch comes with the note that shows it, as
    putting one that's already there into a locked note changes only the note. */
async function forDisk(recs: FileRec[]): Promise<FileRec[]> {
  const pass = getPassphrase() ?? late;
  const all = new Map(recs.map((r) => [r.path, r]));
  for (const r of recs) {
    if (r.deleted || !r.path.endsWith(".md") || !isPrivateFile(r.path, r.content) || isSealed(r.content)) continue;
    for (const p of sketchesOf(r.content)) if (!onDisk.has(p) && !all.has(p)) all.set(p, getRecord(p)!);
  }
  const sketches = [...all.keys()].some(isSketchPath) ? lockedSketches() : new Set<string>();
  const out: FileRec[] = [];
  for (const r of all.values()) {
    const sketch = isSketchPath(r.path);
    if (r.deleted) { onDisk.delete(r.path); out.push(sketch || isPrivateFile(r.path, r.content) ? { ...r, ...emptied(r) } : r); continue; }
    const locked = sketch ? sketches.has(r.path) || isSealedFile(r.path, r.content) : isPrivateFile(r.path, r.content);
    // (no key: made locked while the notes are; every way to do that asks for the PIN first. Encrypted once it's here)
    if (!locked || !pass) { if (!locked) onDisk.delete(r.path); out.push(r); continue; }
    out.push({ ...r, ...(await encrypted(r, pass)) });
    if (sketch) onDisk.add(r.path);
  }
  return out;
}

/** Is it this device's passphrase? */
async function passphraseIs(pass: string): Promise<boolean> {
  const mine = getPassphrase();
  return !!mine && (await decryptText(await encryptText("same", mine), pass)) === "same";
}

/** Turn the PIN lock on, or with it on choose a new PIN after the old one was forgotten. The passphrase is typed for it: the
    keys kept here can't be read back into one, and it's the way in without the PIN. Nothing is taken away before
    everything's been read back from the disk, encrypted, and opens to what it was; if not, all is as before. False: that's
    not the passphrase. */
export async function turnOnNoteLock(pass: string, pin: string): Promise<boolean> {
  if (!(await passphraseIs(pass))) return false;
  if (noteLock() !== "off") { await makeNoteLock(pass, pin); return true; }
  await lockLeft(true);
  await makeNoteLock(pass, pin);
  try {
    await keepVaultKeyCopy(pass);
    onDisk.clear();
    await sealOnDisk(forDisk);
    const paths = [...lockedPaths(), ...allRecords().filter((r) => r.deleted).map((r) => r.path)];
    await saveAgain(paths);
    if (!allSaved()) throw new Error("Couldn't save on this device");
    await checkDisk(pass);
  } catch (e) {
    await dropNoteLock();
    await dropVaultKeyCopy();
    await sealOnDisk(null);
    await saveAgain(lockedPaths());
    throw e;
  }
  await keepInMemoryOnly();
  forgetAllListen();
  return true;
}
/** Every locked file is on the disk encrypted, and opens to the text in memory. */
async function checkDisk(pass: string) {
  const disk = new Map((await loadAll()).map((r) => [r.path, r]));
  for (const p of lockedPaths()) {
    const kept = disk.get(p), r = getRecord(p);
    if (!r) continue;
    if (!kept || !isSealedFile(p, kept.content)) throw new Error("A locked note wasn't encrypted on this device");
    // (one being typed in right now has moved on)
    if (kept.rev === r.rev && (await openAny(p, kept.content, pass)) !== r.content) throw new Error("A locked note didn't open again");
  }
}

/** Turn it off: the notes open with the device again. Throws WrongPin. */
export async function turnOffNoteLock(pin: string): Promise<void> {
  const pass = await passByPin(pin);
  await dropNoteLock();
  await savePassphrase(pass);
  await dropVaultKeyCopy();
  await sealOnDisk(null);
  await saveAgain(lockedPaths());
}

/** Open the notes with this passphrase, in memory. */
async function openNotes(pass: string) {
  if (gated) { gate(false); return; } // they never closed: only the screen was
  await lockingNow();
  await usePassphraseNow(pass);
  forgetKeys();
  // made while locked, or left readable when turning the lock on was cut short (removed ones too)
  const plain = [...lockedPaths(), ...allRecords().filter((r) => r.deleted && r.content).map((r) => r.path)];
  await reveal(getPassphrase()!);
  opened();
  if (plain.length) await saveAgain(plain);
  forgetAttachments();
  sweepFoodLog();
  void syncNow();
}
export const unlockByPin = async (pin: string) => openNotes(await passByPin(pin));
export const unlockByFace = async () => openNotes(await passByFace());
/** The PIN was forgotten, or tried too often. True: open, and a new PIN is due (`turnOnNoteLock`). Also with a passphrase
    changed on another device, once a note encrypted with it is here. */
export async function unlockByPassphrase(pass: string): Promise<boolean> {
  if (!(await isKeptPass(pass))) {
    let opens = false;
    for (const r of sealedFiles()) if ((await openAny(r.path, r.content, pass)) != null) { opens = true; break; }
    if (!opens) return false;
  }
  await openNotes(pass);
  return true;
}

const cover = (on: boolean) => document.documentElement.classList.toggle("locking", on);

/** Lock the notes now: what's in memory is encrypted, and the keys go. */
export function lockNotes(): Promise<void> {
  if (noteLock() !== "open") return Promise.resolve();
  const running = lockingNow();
  if (running) return running;
  cover(true); // nothing to read, or to type, while it's done
  const p = lock().catch((e: unknown) => { console.error("Locking the notes:", e); }).finally(() => { setLocking(null); cover(false); });
  setLocking(p);
  return p;
}
async function lock() {
  // a sync on its way has texts it's about to write: let it finish, but not for long
  const idle = whenIdle();
  await Promise.race([idle, new Promise((r) => setTimeout(r, 8000))]);
  const pass = getPassphrase();
  if (!pass) { closed(); return; }
  const about = sheetPage();
  if (about.locked) closeSheetReq();
  stopLockedListen();
  late = pass;
  await encryptHere(pass);
  closed();
  await usePassphraseNow(null);
  forgetAttachments(); // locked files are stored encrypted here: forgetting the key is enough
  await flush();
  void idle.then(async () => {
    if (notesLocked() && lockedPaths().length) { await encryptHere(pass); await flush(); }
    if (late === pass) { late = null; if (notesLocked()) forgetKeys(); }
  });
}
/** Encrypt what's readable in memory. One that changed meanwhile is done again. */
async function encryptHere(pass: Pass) {
  for (let i = 0; i < 5; i++) {
    const revs = new Map(allRecords().map((r) => [r.path, r.rev]));
    const out = await lockedTexts(pass);
    replaceTexts(out.filter((o) => getRecord(o.path)?.rev === revs.get(o.path)));
    if (!lockedPaths().length) return;
  }
}

/** The sheet that's open: is it about a locked page (or a locked file)? */
function sheetPage(): { locked: boolean; held: boolean } {
  const s = currentSheet() as { kind: string; path?: string; note?: string } | null;
  if (!s) return { locked: false, held: false };
  const sketch = s.kind === "sketch";
  const locked = s.kind === "file" || [s.path, s.note].some((p) => !!p && (isLocked(p) || (isSketchPath(p) && lockedSketches().has(p))));
  return { locked, held: locked && (sketch || sheetHolds()) };
}

// A drawing or a form about a locked page that isn't saved yet can't be locked without losing it. So the screen is locked
// instead (components/PrivateNotes.tsx NotesGate): the PIN brings it back as it was, or it's dropped and the notes lock.
let gated = false;
const gateListeners = new Set<() => void>();
function gate(on: boolean) { gated = on; gateListeners.forEach((l) => l()); }
export const useNotesGate = () => useSyncExternalStore((l) => { gateListeners.add(l); return () => { gateListeners.delete(l); }; }, () => gated);
export function dropHeld() { closeSheetReq(); gate(false); void lockNotes(); }

// away: the page hidden, the window without the focus (left visible behind other apps), or the Mac app hiding its window.
// Locks AWAY_MS later (a timer, so what's left on a screen goes too), or on coming back if that's later
let awayAt = 0;
let awayTimer: ReturnType<typeof setTimeout> | undefined;
function lockAway() {
  if (noteLock() !== "open" || gated) return;
  if (sheetPage().held) gate(true); else void lockNotes();
}
function away() {
  if (awayAt) return;
  awayAt = Date.now();
  clearTimeout(awayTimer);
  awayTimer = setTimeout(() => { if (awayAt) lockAway(); }, AWAY_MS);
}
function back() {
  clearTimeout(awayTimer);
  if (awayAt && Date.now() - awayAt >= AWAY_MS) lockAway();
  awayAt = 0;
}

/** At start, once the vault is read and before anything syncs. */
export async function startNoteLock(): Promise<void> {
  if (noteLock() !== "off") await sealOnDisk(forDisk);
  // turning the lock off was cut short: the disk still has them encrypted, and the passphrase is here
  else if (getPassphrase() && sealedFiles().length) await reveal(getPassphrase()!);
  document.addEventListener("visibilitychange", () => (document.visibilityState === "hidden" ? away() : back()));
  // (a video in the page taking the focus isn't leaving)
  window.addEventListener("blur", () => setTimeout(() => { if (!document.hasFocus()) away(); }, 0));
  window.addEventListener("focus", back);
  if (inMacApp()) void mac().then(({ listen }) => { void listen("kp:hidden", away); void listen("kp:shown", back); }).catch(() => {});
}

/** Lock a note (or unlock it). A note's file gets a neutral name while it's locked, its title kept in its
    frontmatter (encrypted in the vault); unlocking names it after its title again. A journal entry keeps its
    dated name; one that doesn't exist yet (today's) is created locked, empty. Its sketches go out again, and what else
    holds its words is locked or opened with it (src/state/lockparts.ts).
    Returns the note's path now (and moves the page there if it's open). */
export async function setPrivate(path: string, on: boolean, opts: { quiet?: boolean } = {}): Promise<string> {
  if (on && notesLocked()) { openSheet({ kind: "private", then: path }); return path; } // the PIN first
  const text = readFile(path);
  if (text == null && !on) return path;
  const sketches = sketchesOf(text ?? "");
  let next = path;
  if (kindOf(path) !== "note") {
    writeFile(path, setFrontmatter(text ?? "", { private: on ? true : undefined }));
  } else if (on) {
    const fmTitle = splitFrontmatter(text!).fm.title;
    const name = basename(path);
    const title = typeof fmTitle === "string" && fmTitle.trim() ? fmTitle.trim() : name !== "Untitled" && !isLockedName(name) ? name : undefined;
    writeFile(path, withTitle(setFrontmatter(text!, { private: true, title: undefined }), title));
    if (!isLockedName(name)) {
      const folder = dirname(path);
      next = uniquePath(folder, newLockedName(), taken);
      renameFile(path, next);
    }
  } else {
    const fmTitle = splitFrontmatter(text!).fm.title;
    const title = typeof fmTitle === "string" && fmTitle.trim() ? fmTitle.trim() : "Untitled";
    writeFile(path, setFrontmatter(withTitle(text!, undefined), { private: undefined }));
    next = retitle(path, title);
  }
  markDirty(sketches); // encrypted now, or not (unless another locked note has them)
  if (on) forgetListen(path, splitFrontmatter(text ?? "").body);
  lockParts(next, on);
  if (next !== path && location.hash === docHref(path)) {
    history.replaceState(history.state, "", docHref(next));
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  }
  if (!opts.quiet) showToast(on ? "Locked: readable only with your passphrase, title included" : "Unlocked");
  return next;
}
