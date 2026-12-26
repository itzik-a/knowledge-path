/* EPUBs (PLAN.md §45; shared/epubs.ts, src/lib/epub.ts). Added here, an EPUB is read once on the device for its
   title, author, language and cover, kept in IndexedDB ("blobs") and put in the vault's file storage by the same
   upload as PDFs (src/state/pdfs.ts: `uploadPending`, `loadPdf`, `removePdf` take both kinds). Its page is a saved
   link of `type: book` with `epub: "[[EPUBs/x.epub]]"`; a book already on the shelf (Apple Books, Kindle, typed in)
   with the same title and author gets the EPUB instead of a second page. The cover goes to `Images/` and the page's
   `image:` is its embed, `![[Images/…]]` (which is what keeps it counted as used, and takes it along on delete). */
import type { Status } from "../../shared/vault.ts";
import type { Doc } from "../../shared/index.ts";
import { authorKeys, titleKey } from "../../shared/bookimport.ts";
import { epubBaseName, epubLink, epubOf, epubPathFor, isEpubName, isEpubPath } from "../../shared/epubs.ts";
import { EpubError, openEpub, unwrapEpub, type EpubBook } from "../lib/epub";
import { showToast } from "../lib/toast";
import { createResource, patchResource } from "./actions";
import { allBlobs, putBlob } from "./db";
import { HUB_FILE_LIMIT } from "./hubsync";
import { storeImage } from "./images";
import { mb } from "../lib/format";
import { filesChanged, isLeaving, uploadPending } from "./pdfs";
import { getIndex } from "./store";
import { otherFiles } from "./sync";

export { EpubError };

export const isEpubFile = (f: File) => isEpubName(f.name, f.type);

/** A book page on the shelf this EPUB is, if one is there without an EPUB yet: the same title, and an author in
    common when both say. */
export function bookFor(book: EpubBook, ix = getIndex(), withEpub = false): Doc | undefined {
  const t = titleKey(book.meta.title);
  if (!t) return undefined;
  const mine = authorKeys(book.meta.authors.join(" & "));
  for (const d of ix.docs.values()) {
    if (d.kind !== "resource" || d.resource?.type !== "book" || !!epubOf(d.fm) !== withEpub) continue;
    if (titleKey(d.title) !== t) continue;
    const theirs = authorKeys(d.resource.author);
    if (!mine.size || !theirs.size || [...mine].some((k) => theirs.has(k))) return d;
  }
  return undefined;
}

async function coverOf(book: EpubBook): Promise<string | undefined> {
  if (!book.cover) return undefined;
  const bytes = book.bytes(book.cover);
  if (!bytes?.length) return undefined;
  try {
    const type = book.types.get(book.cover) || "image/jpeg";
    const path = await storeImage(new File([bytes as Uint8Array<ArrayBuffer>], book.cover.split("/").pop() || "cover.jpg", { type }));
    return `![[${path}]]`;
  } catch {
    return undefined; // a cover that isn't a picture the browser reads: the shelf shows the first letter
  }
}

/** Add an EPUB: read it, keep it here, make its page (or add it to the book already on the shelf, or to `into`),
    and send it to the vault if it fits. Throws EpubError with a message to show (not an EPUB, DRM). */
export async function addEpub(file: File, o: { topics?: string[]; status?: Status; into?: string } = {}): Promise<string> {
  const data = unwrapEpub(new Uint8Array(await file.arrayBuffer())); // a zipped EPUB folder (Apple Books) made whole
  const book = openEpub(data); // throws EpubError
  const title = book.meta.title.trim() || epubBaseName(file.name);
  const size = data.length;
  const kept = new Set((await allBlobs()).map((b) => b.path.toLowerCase()));
  const other = otherFiles();
  const path = epubPathFor(title, (p) => kept.has(p.toLowerCase()) || p in other);
  const local = size > HUB_FILE_LIMIT;
  await putBlob({ path, blob: new File([data as Uint8Array<ArrayBuffer>], `${title}.epub`, { type: "application/epub+zip" }), size, uploaded: false, local, added: Date.now() });
  filesChanged();

  const ix = getIndex();
  const into = o.into ? ix.docs.get(o.into) : bookFor(book, ix);
  // what the page says already stays: only what it doesn't is filled in (a key given as undefined is taken out)
  const image = into?.resource?.image ? undefined : await coverOf(book);
  const author = book.meta.authors.join(", ") || undefined;
  const fields = {
    epub: epubLink(path), epubSize: size, epubLocal: local || undefined,
    ...(book.meta.language && !into?.fm.language ? { language: book.meta.language } : {}),
    ...(image ? { image } : {}),
  };
  let page: string;
  if (into) {
    page = into.path;
    patchResource(page, { ...fields, ...(author && !into.resource?.author ? { author } : {}) });
    showToast(`The EPUB was added to “${into.title}”`);
  } else {
    page = createResource({ title, type: "book", author, topics: o.topics ?? [], status: o.status, summary: book.meta.description });
    patchResource(page, fields);
  }
  if (local) showToast(`${mb(size)} is more than the vault takes (${mb(HUB_FILE_LIMIT)}): it's only on this device`);
  else void uploadPending();
  return page;
}

/** The book page for an EPUB that came some other way (a locked file in a note, a drop): the shelf's book that already
    has this EPUB (the same title and author), else a new one as `addEpub` makes it. Throws EpubError. */
export async function bookPageFor(file: File): Promise<{ page: string; added: boolean }> {
  const book = openEpub(unwrapEpub(new Uint8Array(await file.arrayBuffer())));
  const had = bookFor(book, getIndex(), true);
  if (had) return { page: had.path, added: false };
  return { page: await addEpub(file), added: true };
}

/** The file picker for Add the EPUB… on a book's page (call from a tap). */
export function pickEpubFor(page: string) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".epub,application/epub+zip";
  input.onchange = () => {
    const f = input.files?.[0];
    if (!f) return;
    addEpub(f, { into: page }).catch((e: unknown) => showToast(e instanceof EpubError ? e.message : `Couldn't add it: ${(e as Error).message}`));
  };
  input.click();
}

/** EPUBs in the vault without a page here (added on another device before its page synced, or in Obsidian). */
export function unlinkedEpubs(): string[] {
  const used = new Set([...getIndex().docs.values()].map((d) => epubOf(d.fm)).filter(Boolean));
  return Object.keys(otherFiles()).filter((p) => isEpubPath(p) && !used.has(p) && !isLeaving(p)).sort();
}

/** A page for an EPUB already in the vault (its title from the file name; the reader reads the rest). */
export function linkEpub(path: string): string {
  const title = path.split("/").pop()!.replace(/\.epub$/i, "");
  const res = createResource({ title, type: "book", topics: [] });
  patchResource(res, { epub: epubLink(path) });
  return res;
}
