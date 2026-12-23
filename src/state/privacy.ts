/* Private notes on this device: the passphrase, unlocking what came from the vault encrypted, making a note
   private, changing the passphrase, and locking this device again. The format and the crypto are
   shared/private.ts; the sync encrypts and decrypts on the way (src/state/sync.ts). */
import { forgetKeys, isLockedName, isPrivate, isSealed, isSealedFile, lockedNameFor, newLockedName, openAny, sealFile, sealSketch, withTitle, type Pass } from "../../shared/private.ts";
import { basename, dirname, kindOf, setFrontmatter, splitFrontmatter, uniquePath } from "../../shared/vault.ts";
import { docHref } from "../lib/route";
import { retitle } from "./actions";
import { getPassphrase, savePassphrase } from "../lib/passphrase";
import { showToast } from "../lib/toast";
import { allRecords, markDirty, readFile, renameFile, replaceTexts, taken, writeFile } from "./store";
import { lockedSketches, sketchesOf } from "./sketches";
import { syncNow, whenIdle } from "./sync";
import { forgetAttachments, opensFilesKey, rewrapFilesKey } from "./attachments";
import { rewrapVaultKey } from "./hubsync";

export const MIN_PASSPHRASE = 8;

const md = () => allRecords().filter((r) => !r.deleted && r.path.endsWith(".md") && !r.path.startsWith(".hub/"));
/** Private notes here that are still encrypted (they came from the vault before this device had the passphrase). */
export const sealedHere = () => md().filter((r) => isSealed(r.content));
/** Those notes and their sketches. */
const sealedFiles = () => allRecords().filter((r) => !r.deleted && isSealedFile(r.path, r.content));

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
  replaceTexts(opened.filter((o) => allRecords().find((r) => r.path === o.path)?.content === o.was));
  return opened.length;
}

/** Use a passphrase on this device. With private notes here still encrypted, it must open them. */
export async function enterPassphrase(pass: string): Promise<boolean> {
  const sealed = sealedFiles().length;
  forgetKeys();
  if (sealed && !(await reveal(pass))) return false;
  if (!sealed && !(await opensFilesKey(pass))) return false; // no locked note here to try it on: the files key tells
  await savePassphrase(pass);
  forgetAttachments(); // files shown as locked open now
  void syncNow(true); // private notes waiting for it go out; anything encrypted in the vault comes in readable
  return true;
}

/** A new passphrase: every private note goes to the vault again, encrypted with it, and the files key is wrapped with it.
    The vault's own key on the sync service first: if that can't be done (offline, say) this throws and nothing has
    changed, rather than leaving a vault that opens with the old passphrase and notes that open with the new one. */
export async function changePassphrase(pass: string) {
  const old = getPassphrase();
  if (old) await rewrapVaultKey(old, pass); // PLAN.md §43
  await savePassphrase(pass);
  forgetKeys();
  if (old) void rewrapFilesKey(old, pass); // locked files: only their key is wrapped again
  markDirty([...md().filter((r) => isPrivate(r.content) && !isSealed(r.content)).map((r) => r.path), ...lockedSketches()]);
  void syncNow();
  showToast("Passphrase changed: type the new one on your other devices");
}

/** Forget the passphrase here: private notes on this device are encrypted again until it's typed in. */
export async function lockDevice() {
  const pass = getPassphrase();
  if (!pass) return;
  // a push not heard back from: settled first if it can be, as an encrypted text can't be told to be mine later
  if (allRecords().some((r) => r.sent != null)) await syncNow();
  await whenIdle();
  const out: { path: string; content: string; base?: string; sent?: string }[] = [];
  for (const p of lockedSketches()) { // before the notes: it reads their embeds
    const r = allRecords().find((x) => x.path === p)!;
    const content = await sealSketch(r.content, pass);
    const seal = async (t: string | undefined) => (t == null ? undefined : t === r.content ? content : sealSketch(t, pass));
    out.push({ path: p, content, base: await seal(r.base), sent: await seal(r.sent) });
  }
  for (const r of md()) {
    if (!isPrivate(r.content) || isSealed(r.content)) continue;
    const content = await sealFile(r.content, pass);
    // its other copies: the text last synced and the one last sent. One from before it was locked is dropped ("", not
    // missing: that would say it was never in the vault); at worst a later clash keeps both versions
    const seal = async (t: string | undefined) => (t == null ? undefined : t === r.content ? content : isPrivate(t) ? sealFile(t, pass) : "");
    out.push({ path: r.path, content, base: await seal(r.base), sent: await seal(r.sent) });
  }
  // removed here and still waiting to be removed from the vault: only that they're gone is needed
  for (const r of allRecords()) if (r.deleted) out.push({ path: r.path, content: "", base: r.base == null ? undefined : "", sent: r.sent == null ? undefined : "" });
  replaceTexts(out);
  await savePassphrase(null);
  forgetKeys();
  forgetAttachments(); // locked files are stored encrypted here: forgetting the key is enough
}

/** Lock a note (or unlock it). A note's file gets a neutral name while it's locked, its title kept in its
    frontmatter (encrypted in the vault); unlocking names it after its title again. A journal entry keeps its
    dated name; one that doesn't exist yet (today's) is created locked, empty. Its sketches go out again.
    Returns the note's path now (and moves the page there if it's open). */
export async function setPrivate(path: string, on: boolean, opts: { quiet?: boolean } = {}): Promise<string> {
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
      const pass = getPassphrase();
      next = `${folder ? folder + "/" : ""}${pass ? await lockedNameFor(path, pass) : newLockedName()}.md`;
      if (taken(next)) next = uniquePath(folder, newLockedName(), taken);
      renameFile(path, next);
    }
  } else {
    const fmTitle = splitFrontmatter(text!).fm.title;
    const title = typeof fmTitle === "string" && fmTitle.trim() ? fmTitle.trim() : "Untitled";
    writeFile(path, setFrontmatter(withTitle(text!, undefined), { private: undefined }));
    next = retitle(path, title);
  }
  markDirty(sketches); // encrypted now, or not (unless another locked note has them)
  if (next !== path && location.hash === docHref(path)) {
    history.replaceState(history.state, "", docHref(next));
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  }
  if (!opts.quiet) showToast(on ? "Locked: readable only with your passphrase, title included" : "Unlocked");
  return next;
}
