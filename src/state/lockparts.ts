/* What goes with a locked page (PLAN.md §55). Locking a note locks what holds its words too: an essay's snapshots and what
   the coach said about a piece (files of the app's, sealed like the note: shared/private.ts) and the pictures in it
   (locked files in their place: src/state/images.ts). Unlocking it opens them again. The files at once; the pictures one
   page at a time after it, since one may have to be downloaded first. */
import { DRAFTS_DIR, essayId, snapDir, snapFile, snapText } from "../../shared/essay.ts";
import { FEEDBACK_DIR, feedbackPath, readFeedback, writeFeedback } from "../../shared/coach.ts";
import { isPrivateFile, isSealedFile } from "../../shared/private.ts";
import { journalDate, splitFrontmatter } from "../../shared/vault.ts";
import { showToast } from "../lib/toast";
import { lockImages, picturesIn, unlockImages } from "./images";
import { allRecords, getIndex, readFile, writeFiles } from "./store";

/** The app's own files that can be about a page: an essay's snapshots, the coach's rounds. */
export const isPart = (path: string) => path.startsWith(`${DRAFTS_DIR}/`) || path.startsWith(`${FEEDBACK_DIR}/`);

const snapshotsOf = (path: string) => {
  const id = essayId(splitFrontmatter(readFile(path) ?? "").fm);
  return id ? allRecords().filter((r) => !r.deleted && r.path.startsWith(snapDir(id))).map((r) => r.path) : [];
};
/** The files about a page. */
function partsOf(path: string): string[] {
  const day = journalDate(path), id = essayId(splitFrontmatter(readFile(path) ?? "").fm);
  const said = day ? feedbackPath(`journal-${day}`) : id ? feedbackPath(id) : undefined;
  return [...snapshotsOf(path), ...(said && readFile(said) != null ? [said] : [])];
}

/** One of those files as it is while its page is locked, or open. Undefined when it is already, or can't be read here. */
function partAs(path: string, on: boolean): string | undefined {
  const c = readFile(path);
  if (c == null || isSealedFile(path, c) || isPrivateFile(path, c) === on) return undefined;
  if (path.endsWith(".md")) return snapFile(snapText(c), on);
  const f = readFeedback(c);
  return f && writeFeedback({ ...f, private: on || undefined });
}

let pictures: Promise<unknown> = Promise.resolve();
/** Every page's pictures so far are locked, or open again. */
export const picturesDone = () => pictures;

/** A page was just locked or unlocked: the same for what goes with it (`hereOnly`: without downloading a picture). */
export function lockParts(path: string, on: boolean, hereOnly = false) {
  writeFiles(partsOf(path).flatMap((p) => { const content = partAs(p, on); return content == null ? [] : [{ path: p, content }]; }));
  pictures = pictures.then(async () => {
    const files = [path, ...snapshotsOf(path)];
    if (!on) return unlockImages(files);
    const left = await lockImages(files, hereOnly);
    if (left) showToast(`${left === 1 ? "A picture" : `${left} pictures`} in it couldn't be downloaded, so ${left === 1 ? "it isn't" : "they aren't"} locked yet: Vault & settings → Locked notes has a button for it`);
  }).catch((e: unknown) => { console.warn("The pictures of a locked note:", e); });
}

/** Locked pages that left something readable: locked before their pictures, snapshots and feedback went along (until
    2026-12-25), or a picture that couldn't be downloaded then. */
export function leftOpen(): { pages: string[]; pictures: number; files: number } {
  const open = new Set(allRecords().filter((r) => !r.deleted && isPart(r.path) && partAs(r.path, true) != null).map((r) => r.path));
  const out = { pages: [] as string[], pictures: 0, files: 0 };
  for (const d of getIndex().docs.values()) {
    if (!d.private || d.sealed) continue;
    const files = open.size ? partsOf(d.path).filter((p) => open.has(p)).length : 0;
    const pics = d.body.includes("![[") ? picturesIn([d.path]).length : 0;
    if (!files && !pics) continue;
    out.pages.push(d.path); out.files += files; out.pictures += pics;
  }
  return out;
}
/** Lock those too (`hereOnly`: the pictures kept on this device). */
export async function lockLeft(hereOnly = false): Promise<void> {
  for (const p of leftOpen().pages) lockParts(p, true, hereOnly);
  await pictures;
}
