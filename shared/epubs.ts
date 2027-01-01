/* EPUBs in the vault (PLAN.md §45; DOM- and Node-free). The file is `EPUBs/<Title>.epub` (the sync service's file
   storage, like a PDF); its page is a saved link of `type: book` with `epub: "[[EPUBs/<Title>.epub]]"`. A highlight
   made in the reader has its chapter as the comment, an Obsidian link: `[[EPUBs/x.epub#chapter=7|Chapter title]]`
   (7 is the chapter's place in the book's spine, from 1). Where I am in a book is `.hub/books/places.json`, one book
   a line, merged by the latest. Reading the EPUB itself (the zip, its package, a chapter) is src/lib/epub.ts. */
import { nameKey, splitAuthors } from "./people.ts";
import { safeName } from "./vault.ts";

export const EPUB_FOLDER = "EPUBs";

export const isEpubPath = (p: string) => /\.epub$/i.test(p);

/** A page's EPUB path, from `epub: "[[EPUBs/x.epub]]"` (or a bare path). */
export function epubOf(fm: Record<string, unknown>): string | undefined {
  const v = fm.epub;
  if (typeof v !== "string") return undefined;
  const p = v.trim().replace(/^\[\[/, "").replace(/\]\]$/, "").split("|")[0].split("#")[0].trim();
  return isEpubPath(p) ? p : undefined;
}

export const epubLink = (path: string) => `[[${path}]]`;

/** The vault path for a new EPUB named `title`. */
export function epubPathFor(title: string, taken: (p: string) => boolean): string {
  const name = safeName(title.replace(/\.epub$/i, "")) || "Book";
  let p = `${EPUB_FOLDER}/${name}.epub`;
  for (let i = 2; taken(p); i++) p = `${EPUB_FOLDER}/${name} ${i}.epub`;
  return p;
}

// ── which book page an EPUB is ─────────────────────────────────

/** A title's key: no case, accents or punctuation, no subtitle (after ":" or " - "), no edition in brackets, no
    leading article. "The Meditations: A New Translation (Modern Library)" → "meditations". */
export function titleKey(title: string): string {
  const main = title.replace(/\s*[([][^)\]]*[)\]]\s*/g, " ").split(/\s*:\s+|\s+[-–—]\s+/)[0];
  return nameKey(main).replace(/^(the|a|an) /, "");
}

/** Keys an author may match by (each name's forms, and its surname). */
export function authorKeys(author: string | undefined): Set<string> {
  const keys = new Set<string>();
  for (const a of splitAuthors(author)) for (const k of a.keys) { keys.add(k); keys.add(k.split(" ").pop()!); }
  keys.delete("");
  return keys;
}

/** A highlight's comment linking to a chapter (`n` from 1). The label can't hold `|`, `]]` or a new line. */
export function chapterLink(epub: string, n: number, title?: string): string {
  const label = (title ?? "").replace(/[|\]\[]+/g, " ").replace(/\s+/g, " ").trim() || `Chapter ${n}`;
  return `[[${epub}#chapter=${n}|${label}]]`;
}

/** The chapter a highlight's comment links to (`#chapter=7`), if any. */
export function chapterOf(comment: string | undefined): number | undefined {
  const m = comment && /\.epub#chapter=(\d+)/i.exec(comment);
  return m ? Number(m[1]) : undefined;
}

// ── paths inside the zip ─────────────────────────────────────────────────────

/** A link inside the EPUB (`../Text/ch2.xhtml#n1`, URL-encoded or not) resolved against the file it's in, as a
    path in the zip (`OEBPS/Text/ch2.xhtml#n1`). Outside links (`https:`, `mailto:`) come back as they are. */
export function resolveHref(from: string, href: string): string {
  const h = href.trim();
  if (/^[a-z][a-z0-9+.-]*:/i.test(h)) return h;
  const [rawPath, frag] = splitFrag(h);
  if (!rawPath) return frag ? `${stripFrag(from)}#${frag}` : stripFrag(from);
  let path: string;
  try { path = decodeURIComponent(rawPath); } catch { path = rawPath; }
  const parts = path.startsWith("/") ? [] : stripFrag(from).split("/").slice(0, -1);
  for (const seg of path.split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") parts.pop(); else parts.push(seg);
  }
  const out = parts.join("/");
  return frag ? `${out}#${frag}` : out;
}

function splitFrag(h: string): [string, string] {
  const i = h.indexOf("#");
  return i < 0 ? [h, ""] : [h.slice(0, i), h.slice(i + 1)];
}
const stripFrag = (p: string) => splitFrag(p)[0];
export const fragOf = (p: string) => splitFrag(p)[1];
export const pathOf = stripFrag;

// ── where I am ───────────────────────────────────────────────────────────────

export const PLACES_PATH = ".hub/books/places.json";

/** Where I am in a book: the chapter (its spine index, from 0) and how far into its text (characters before the
    first one on the page), so another device with another page size opens at the same words. `at` is when. */
export interface Place { chapter: number; char: number; at: number; progress?: number }

/** The places file: one book a line (`{ "<epub path>": { … } }`), sorted, so two devices' changes merge by line. */
export function readPlaces(text: string | undefined): Record<string, Place> {
  const out: Record<string, Place> = {};
  if (!text) return out;
  try {
    const j = JSON.parse(text) as Record<string, unknown>;
    for (const [k, v] of Object.entries(j)) {
      const p = v as Partial<Place>;
      if (p && Number.isFinite(p.chapter) && Number.isFinite(p.char) && Number.isFinite(p.at)) out[k] = { chapter: p.chapter!, char: p.char!, at: p.at!, ...(Number.isFinite(p.progress) ? { progress: p.progress } : {}) };
    }
  } catch { /* broken: start again */ }
  return out;
}

export function writePlaces(places: Record<string, Place>): string {
  const keys = Object.keys(places).sort();
  if (!keys.length) return "{}\n";
  return `{\n${keys.map((k) => `${JSON.stringify(k)}: ${JSON.stringify(places[k])}`).join(",\n")}\n}\n`;
}

/** Two devices' places: per book, the later one. */
export function mergePlaces(a: string | undefined, b: string | undefined): string {
  const x = readPlaces(a), y = readPlaces(b);
  const out: Record<string, Place> = { ...x };
  for (const [k, p] of Object.entries(y)) if (!out[k] || p.at > out[k].at) out[k] = p;
  return writePlaces(out);
}

/** The first word of a text that's `on` a page, when the text began on an earlier one (a word on it means every later one
    is); -1 when it ends before. A long run with no spaces, as in Japanese, counts in pieces. */
export function firstWordOn(text: string, on: (i: number) => boolean): number {
  const words = [...text.matchAll(/\S{1,20}/gu)].map((m) => m.index);
  if (!words.length || !on(words[words.length - 1])) return -1;
  let before = -1, at = words.length - 1;
  while (at - before > 1) { const mid = (before + at) >> 1; if (on(words[mid])) at = mid; else before = mid; }
  return words[at];
}

/** How far through the book (0–1): the chapters before, by their length in characters, and this one's part. */
export function progressOf(lengths: number[], chapter: number, char: number): number {
  const total = lengths.reduce((s, n) => s + n, 0);
  if (!total) return 0;
  const before = lengths.slice(0, chapter).reduce((s, n) => s + n, 0);
  return Math.min(1, Math.max(0, (before + Math.min(char, lengths[chapter] ?? 0)) / total));
}

// ── metadata ─────────────────────────────────────────────────────────────────

/** Languages written right to left (a book in one turns its pages the other way). */
export const rtlLang = (lang: string | undefined) => !!lang && /^(he|iw|ar|fa|ur|yi|ps|syr|dv|ckb)\b/i.test(lang);

/** "Tolkien, J. R. R." → "J. R. R. Tolkien" (an EPUB's `file-as` form, when that's all there is). */
export function authorName(s: string): string {
  const t = s.replace(/\s+/g, " ").trim();
  const m = /^([^,]+),\s*([^,]+)$/.exec(t);
  return m && !/\b(jr|sr|ii|iii|phd)\.?$/i.test(m[2]) ? `${m[2]} ${m[1]}` : t;
}

/** Whether a file is an EPUB by its name or type, `.epub.zip` included: Apple Books keeps an EPUB as a folder, and
    Safari and the Mac app's web view zip a folder when it's dropped or picked (unwrapped by `unwrapEpub`). */
export const isEpubName = (name: string, type = "") => /\.epub(\.zip)?$/i.test(name) || type === "application/epub+zip";
/** The book's file name without `.epub` / `.epub.zip`. */
export const epubBaseName = (name: string) => name.replace(/\.epub(\.zip)?$/i, "").replace(/\.zip$/i, "");

// ── searching inside a book (PLAN.md §46) ─────────────────────────────────

/** Text folded for searching: lower case, accents and Hebrew points dropped, runs of white space as one space;
    `map[i]` is the index in the original text of the folded text's character i. */
export function foldForSearch(text: string): { s: string; map: number[] } {
  let s = "";
  const map: number[] = [];
  let space = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (/\s/.test(c)) {
      if (!space && s) { s += " "; map.push(i); }
      space = true;
      continue;
    }
    space = false;
    const f = c.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    for (const x of f) { s += x; map.push(i); }
  }
  return { s, map };
}

export interface TextHit { start: number; end: number }

/** Where `query` is in `text` (folded as above), as ranges of the original text; at most `max`. */
export function findInText(text: string, query: string, max = Infinity): TextHit[] {
  const q = foldForSearch(query.trim()).s;
  if (!q) return [];
  const { s, map } = foldForSearch(text);
  const out: TextHit[] = [];
  for (let at = s.indexOf(q); at >= 0 && out.length < max; at = s.indexOf(q, at + q.length)) {
    out.push({ start: map[at], end: map[at + q.length - 1] + 1 });
  }
  return out;
}

/** The words around a hit, for a result's line: about `before` characters before it and `after` after, cut at a
    word, white space as single spaces, "…" where it was cut. */
export function excerptOf(text: string, h: TextHit, before = 40, after = 80): { pre: string; hit: string; post: string } {
  const flat = (x: string) => x.replace(/\s+/g, " ");
  let a = Math.max(0, h.start - before), b = Math.min(text.length, h.end + after);
  if (a > 0) { const sp = text.indexOf(" ", a); if (sp >= 0 && sp < h.start) a = sp + 1; }
  if (b < text.length) { const sp = text.lastIndexOf(" ", b); if (sp > h.end) b = sp; }
  return {
    pre: (a > 0 ? "…" : "") + flat(text.slice(a, h.start)).trimStart(),
    hit: flat(text.slice(h.start, h.end)),
    post: flat(text.slice(h.end, b)).trimEnd() + (b < text.length ? "…" : ""),
  };
}
