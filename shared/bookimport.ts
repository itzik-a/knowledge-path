/* Books from Apple Books and Kindle into saved links (PLAN.md §38). DOM- and Node-free.

   A synced book is an ordinary saved link in `Resources/` with `type: book`, found again by its id in the source
   (`kindle: <ASIN>`, `applebooks: <asset id>`), else by title and author, so a book already saved by hand is linked,
   not copied. What a sync may change: `progress` (the source's), `status` (only forward: saved → in progress → done,
   never undoing one set by hand), `started` / `finished` / `author` / `image` (only where missing) and the id.
   Nothing is ever removed, so a sync can run as often as it likes.

   The readers turn each source's raw data into `SourceBook`s: `readKindleItems` (read.amazon.com's library JSON),
   `readAppleRows` (the Mac's Apple Books database). Highlights likewise:
   `readKindleNotebook` (the notebook page's text, read by the page script) and `readAppleAnnotations`. */
import { nameKey, splitAuthors } from "./people.ts";
import { addHighlight, parseHighlights, type Status } from "./vault.ts";

export type BookSource = "kindle" | "apple-books";

/** The frontmatter key that holds a source's id. */
export const ID_KEY: Record<BookSource, "kindle" | "applebooks"> = { kindle: "kindle", "apple-books": "applebooks" };
export const SOURCE_NAME: Record<BookSource, string> = { kindle: "Kindle", "apple-books": "Apple Books" };

export interface SourceBook {
  source: BookSource;
  id: string;
  title: string;
  author?: string;
  /** 0–100, as the source has it */
  progress?: number;
  finished?: boolean;
  /** YYYY-MM-DD */
  finishedOn?: string;
  /** first opened, when the source knows it */
  started?: string;
  lastOpened?: string;
  /** bought or added to the library */
  added?: string;
  cover?: string;
  sample?: boolean;
  /** a PDF (Apple Books), which comes in only from the collection I chose */
  pdf?: boolean;
  /** I put it in that collection: it comes in even unopened */
  chosen?: boolean;
}

// ── readers ───────────────────────────────────────────────────

const iso = (ms: number | undefined) => {
  if (ms == null || !Number.isFinite(ms) || ms <= 0) return undefined;
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.replace(/\s+/g, " ").trim() : undefined);
const numOf = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() && Number.isFinite(Number(v)) ? Number(v) : undefined);
const pct = (v: number | undefined) => (v == null ? undefined : Math.max(0, Math.min(100, Math.round(v))));

/** "Aurelius, Marcus:" (how Kindle writes them) → "Marcus Aurelius"; a list joined with "; ". */
export function cleanAuthor(raw: unknown): string | undefined {
  const list = (Array.isArray(raw) ? raw : [raw]).map((a) => text(a)?.replace(/[:;,\s]+$/, "")).filter((a): a is string => !!a);
  const names = list.map((a) => {
    const parts = a.split(/\s*,\s*/);
    return parts.length === 2 && parts.every((p) => p && p.split(" ").length <= 3) ? `${parts[1]} ${parts[0]}` : a;
  });
  return names.length ? [...new Set(names)].join("; ") : undefined;
}

/** read.amazon.com's library (`/kindle-library/search`): `itemsList` entries. Samples and other kinds than books
    (`resourceType` EBOOK / EBOOK_SAMPLE / PDOC…) are told apart; percentageRead is 0–100. */
export function readKindleItems(items: unknown[]): SourceBook[] {
  const out: SourceBook[] = [];
  for (const raw of items) {
    if (!raw || typeof raw !== "object") continue;
    const it = raw as Record<string, unknown>;
    const id = text(it.asin);
    const title = text(it.title);
    if (!id || !title) continue;
    const type = String(it.resourceType ?? "");
    const origin = String(it.originType ?? "");
    out.push({
      source: "kindle", id, title,
      author: cleanAuthor(it.authors),
      progress: pct(numOf(it.percentageRead)),
      cover: text(it.productUrl)?.startsWith("https://") ? text(it.productUrl) : undefined,
      sample: /SAMPLE/i.test(type) || /SAMPLE/i.test(origin),
    });
  }
  return out;
}

/** Core Data's timestamps are seconds since 2001-01-01 (UTC). */
export const coreDataDate = (secs: unknown) => {
  const n = numOf(secs);
  return n == null || n <= 0 ? undefined : iso((n + 978307200) * 1000);
};

/** Rows of `ZBKLIBRARYASSET` as the Mac app's `apple_books` command selects them (src-tauri/src/lib.rs: id, title,
    author, progress, finished, finishedAt, lastOpened, created, purchased, sample, kind; a column this version of
    Books lacks is null). `ZREADINGPROGRESS` is 0–1; `ZISFINISHED` 1 or null; `ZCONTENTTYPE` 3 is a PDF, 4 and 6
    audiobooks, which are left out; a PDF comes in only when its id is in `pdfs` (the collection I chose, `shelfIds`),
    its title cleaned of a file name's look (`pdfTitle`). */
export function readAppleRows(rows: unknown[], pdfs: ReadonlySet<string> = new Set()): SourceBook[] {
  const out: SourceBook[] = [];
  for (const raw of rows) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const id = text(r.id != null ? String(r.id) : undefined);
    const rawTitle = text(r.title);
    if (!id || !rawTitle) continue;
    const kind = numOf(r.kind);
    if (kind === 4 || kind === 6) continue; // audiobooks
    const pdf = kind === 3;
    if (pdf && !pdfs.has(id)) continue;
    const title = pdf ? pdfTitle(rawTitle) : rawTitle;
    const p = numOf(r.progress);
    const finished = numOf(r.finished) === 1;
    out.push({
      source: "apple-books", id, title,
      author: cleanAuthor(r.author),
      progress: finished ? 100 : p == null ? undefined : pct(p <= 1 ? p * 100 : p),
      finished,
      finishedOn: finished ? coreDataDate(r.finishedAt) : undefined,
      lastOpened: coreDataDate(r.lastOpened),
      added: coreDataDate(r.purchased) ?? coreDataDate(r.created),
      sample: numOf(r.sample) === 1,
      ...(pdf ? { pdf: true, chosen: true } : {}),
    });
  }
  return out;
}

/** A PDF's title often is its file name: "Some_Book-Author_2019.pdf" → "Some Book-Author 2019". */
export function pdfTitle(t: string): string {
  return t.replace(/\.pdf$/i, "").replace(/_+/g, " ").replace(/\s+/g, " ").trim() || t;
}

/** Which collection each Apple Books book is in (the Mac app's `collections` rows: book, collection, collectionId). */
export interface AppleShelf { book: string; collection: string; mine: boolean }
export function readAppleCollections(rows: unknown[] | undefined): AppleShelf[] {
  const out: AppleShelf[] = [];
  for (const raw of rows ?? []) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const book = text(r.book != null ? String(r.book) : undefined);
    const collection = text(r.collection);
    if (!book || !collection) continue;
    // Books' own collections (Books, PDFs, Finished, Want to Read…) have ids starting com.apple.; mine a UUID
    const cid = text(r.collectionId);
    out.push({ book, collection, mine: !cid?.startsWith("com.apple.") });
  }
  return out;
}

const shelfKey = (name: string) => name.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();

/** My own collections, with how many books each, by name. */
export function myCollections(shelves: AppleShelf[]): { name: string; count: number }[] {
  const m = new Map<string, { name: string; count: number }>();
  for (const s of shelves) {
    if (!s.mine) continue;
    const k = shelfKey(s.collection);
    const e = m.get(k) ?? { name: s.collection, count: 0 };
    e.count++;
    m.set(k, e);
  }
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** The books in my collection called `name` (case and spacing ignored); none for an empty name. */
export function shelfIds(shelves: AppleShelf[], name: string): Set<string> {
  const k = shelfKey(name);
  return new Set(k ? shelves.filter((s) => s.mine && shelfKey(s.collection) === k).map((s) => s.book) : []);
}

// ── matching ──────────────────────────────────────────────────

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

/** A saved link as matching needs it. */
export interface Shelved {
  path: string;
  title: string;
  fm: Record<string, unknown>;
}

const RANK: Record<Status, number> = { saved: 0, next: 0.5, "in-progress": 1, done: 2 };

/** Where the source says a book is. */
export function statusFrom(b: SourceBook): Status {
  return b.finished || (b.progress ?? 0) >= 100 ? "done" : (b.progress ?? 0) > 0 ? "in-progress" : "saved";
}

/** Whether a book was ever opened, for "only books I've started". */
export const started = (b: SourceBook) => !!b.finished || (b.progress ?? 0) > 0;

export interface BookOp { book: SourceBook; path?: string; patch: Record<string, unknown> }
export interface BookPlan {
  /** new saved links: frontmatter for each (the caller picks the path) */
  create: BookOp[];
  /** changes to saved links */
  update: BookOp[];
  /** matched with nothing to change */
  same: number;
  samples: number;
  /** not started and left out */
  unread: number;
  /** each matched book's saved link, by `bookKey` */
  matched: Map<string, string>;
}

/** A book's key across a sync: its id key and id ("kindle:B00…"). */
export const bookKey = (b: { source: BookSource; id: string }) => `${ID_KEY[b.source]}:${b.id}`;

const fmStr = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : undefined);

/** What a sync would do: each book matched to a saved link (its id, else title and author among books and links
    without a URL), and only what changes. `unread`: also bring in books never opened. */
export function planBooks(books: SourceBook[], shelf: Shelved[], opts: { unread?: boolean; today: string }): BookPlan {
  const plan: BookPlan = { create: [], update: [], same: 0, samples: 0, unread: 0, matched: new Map() };
  const byId = new Map<string, Shelved>();
  const byTitle = new Map<string, Shelved[]>();
  for (const s of shelf) {
    for (const k of Object.values(ID_KEY)) { const v = fmStr(s.fm[k]); if (v) byId.set(`${k}:${v}`, s); }
    const type = fmStr(s.fm.type);
    if (type && type !== "book" && type !== "other") continue;
    if (type !== "book" && fmStr(s.fm.url)) continue;
    const k = titleKey(fmStr(s.fm.title) ?? s.title);
    if (k) byTitle.set(k, [...(byTitle.get(k) ?? []), s]);
  }
  const used = new Set<string>();
  const seen = new Set<string>();
  for (const b of books) {
    const key = bookKey(b);
    if (seen.has(key)) continue;
    seen.add(key);
    if (b.sample) { plan.samples++; continue; }
    let s = byId.get(key);
    if (!s) {
      const mine = authorKeys(b.author);
      s = (byTitle.get(titleKey(b.title)) ?? []).find((x) => {
        if (used.has(x.path) || fmStr(x.fm[ID_KEY[b.source]])) return false;
        const theirs = authorKeys(fmStr(x.fm.author));
        return !mine.size || !theirs.size || [...mine].some((k) => theirs.has(k));
      });
    }
    if (s) {
      used.add(s.path);
      plan.matched.set(key, s.path);
      const patch = bookPatch(b, s.fm);
      if (Object.keys(patch).length) plan.update.push({ book: b, path: s.path, patch });
      else plan.same++;
      continue;
    }
    if (!opts.unread && !started(b) && !b.chosen) { plan.unread++; continue; }
    const status = statusFrom(b);
    plan.create.push({
      book: b,
      patch: {
        type: "book", author: b.author, image: b.cover, status,
        progress: b.progress || undefined,
        started: status !== "saved" ? b.started : undefined,
        finished: status === "done" ? b.finishedOn ?? b.lastOpened : undefined,
        added: b.added ?? opts.today,
        [ID_KEY[b.source]]: b.id,
      },
    });
  }
  return plan;
}

/** The changes a book from the source makes to a saved link's frontmatter (empty when nothing changes). */
export function bookPatch(b: SourceBook, fm: Record<string, unknown>): Record<string, unknown> {
  const p: Record<string, unknown> = {};
  const idKey = ID_KEY[b.source];
  if (fmStr(fm[idKey]) !== b.id) p[idKey] = b.id;
  const type = fmStr(fm.type);
  if (type !== "book") p.type = "book";
  if (!fmStr(fm.author) && b.author) p.author = b.author;
  if (!fmStr(fm.image) && b.cover) p.image = b.cover;
  const now = (fmStr(fm.status) ?? "saved") as Status;
  const from = statusFrom(b);
  const status = (RANK[from] ?? 0) > (RANK[now] ?? 0) ? from : now;
  if (status !== now) p.status = status;
  if (status !== "done" && b.progress != null && b.progress > 0 && numOf(fm.progress) !== b.progress) p.progress = b.progress;
  if (status !== "saved" && !fmStr(fm.started) && b.started) p.started = b.started;
  if (status === "done" && !fmStr(fm.finished)) { const f = b.finishedOn ?? (now !== "done" ? b.lastOpened : undefined); if (f) p.finished = f; }
  return p;
}

// ── highlights ────────────────────────────────────────────────

export interface SourceHighlight {
  source: BookSource;
  /** the book's id in the source */
  book: string;
  quote: string;
  /** where: "loc. 1234", "p. 56", a chapter's name */
  where?: string;
  note?: string;
}

/** Rows of `ZAEANNOTATION` as `apple_books` selects them (book, quote, note, chapter): highlights not deleted. */
export function readAppleAnnotations(rows: unknown[]): SourceHighlight[] {
  const out: SourceHighlight[] = [];
  for (const raw of rows) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const book = text(r.book != null ? String(r.book) : undefined);
    const quote = typeof r.quote === "string" ? r.quote.replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").trim() : "";
    if (!book || !quote) continue;
    out.push({ source: "apple-books", book, quote, where: text(r.chapter), note: typeof r.note === "string" && r.note.trim() ? r.note.trim() : undefined });
  }
  return out;
}

/** The Kindle notebook page's highlights for one book, as its page script collects them: `{ quote, note?, where? }`
    with `where` its "Location 1,234" / "Page 56" header text. */
export function readKindleNotebook(asin: string, items: unknown[]): SourceHighlight[] {
  const out: SourceHighlight[] = [];
  for (const raw of items) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const quote = typeof r.quote === "string" ? r.quote.trim() : "";
    if (!quote) continue;
    out.push({ source: "kindle", book: asin, quote, where: kindleWhere(text(r.where)), note: text(r.note) });
  }
  return out;
}

/** "Yellow highlight | Location: 1,234" / "Page: 56" → "loc. 1234" / "p. 56". */
export function kindleWhere(s: string | undefined): string | undefined {
  if (!s) return undefined;
  const page = /page:?\s*([\d,]+)/i.exec(s);
  if (page) return `p. ${page[1].replace(/,/g, "")}`;
  const loc = /location:?\s*([\d,]+)/i.exec(s);
  return loc ? `loc. ${loc[1].replace(/,/g, "")}` : undefined;
}

const quoteKey = (q: string) => q.replace(/==/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/** A highlight's short key (case and spacing aside): what `.hub/books/highlights.json` remembers, and the page's
    anchor for one (`#books/highlights` opens a book at it). */
export function highlightKey(quote: string): string {
  const k = quoteKey(quote);
  let h = 0x811c9dc5;
  for (let i = 0; i < k.length; i++) { h ^= k.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36) + k.length.toString(36);
}

/** A saved link's body with the highlights it doesn't have yet added at the end of `## Highlights` (the same quote,
    case and spacing aside, counts as had; one in `seen`, brought in before and since deleted, stays out). Returns the
    body and how many were added. */
export function withHighlights(body: string, hls: SourceHighlight[], seen: ReadonlySet<string> = new Set()): { body: string; added: number } {
  const had = new Set(parseHighlights(body).map((h) => quoteKey(h.quote)));
  let out = body, added = 0;
  for (const h of hls) {
    const k = quoteKey(h.quote);
    if (had.has(k) || seen.has(highlightKey(h.quote))) continue;
    had.add(k);
    const comment = [h.where, h.note].filter(Boolean).join("\n");
    out = addHighlight(out, h.quote, comment || undefined);
    added++;
  }
  return { body: out, added };
}

// ── highlights already brought in ─────────────────────────────

/** `.hub/books/highlights.json`: per book (`bookKey`), the keys of every highlight a sync brought in, so one I delete
    in the app doesn't come back. One book a line, so two devices' changes merge line by line. */
export const SEEN_PATH = ".hub/books/highlights.json";
export type Seen = Map<string, Set<string>>;
export function readSeen(text: string | undefined | null): Seen {
  const m: Seen = new Map();
  if (!text) return m;
  try {
    const v = JSON.parse(text) as Record<string, unknown>;
    for (const [k, list] of Object.entries(v ?? {})) if (Array.isArray(list)) m.set(k, new Set(list.filter((x): x is string => typeof x === "string")));
  } catch { /* a broken file remembers nothing */ }
  return m;
}
export function writeSeen(m: Seen): string {
  const keys = [...m.keys()].filter((k) => m.get(k)!.size).sort();
  if (!keys.length) return "{}\n";
  return "{\n" + keys.map((k) => `  ${JSON.stringify(k)}: ${JSON.stringify([...m.get(k)!].sort())}`).join(",\n") + "\n}\n";
}
export const isSeenPath = (path: string) => path === SEEN_PATH;
/** Two devices' records together: a highlight brought in on either was brought in. */
export function mergeSeen(_base: string, mine: string, theirs: string): string {
  const m = readSeen(mine);
  for (const [k, set] of readSeen(theirs)) m.set(k, new Set([...(m.get(k) ?? []), ...set]));
  return writeSeen(m);
}

/** Kindle's web reader hosts (the Mac app's capabilities/kindle.json and KINDLE_HOSTS in lib.rs have the same list):
    only these may hand the app a Kindle library. */
export const KINDLE_HOSTS = [
  "read.amazon.com", "read.amazon.co.uk", "read.amazon.de", "read.amazon.ca", "read.amazon.com.au",
  "read.amazon.in", "read.amazon.co.jp", "read.amazon.fr", "read.amazon.es", "read.amazon.it",
];
export const isKindleHost = (host: string) => KINDLE_HOSTS.includes(host.toLowerCase());
/** An origin (`https://read.amazon.com`) the Kindle bookmarklet may post from. */
export function isKindleOrigin(origin: string): boolean {
  try { const u = new URL(origin); return u.protocol === "https:" && !u.port && isKindleHost(u.hostname) && u.origin === origin; } catch { return false; }
}
