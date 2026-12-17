/* Syncing books from Apple Books and Kindle (PLAN.md §38; the rules are shared/bookimport.ts).

   - Apple Books: the Mac app reads its databases (`appleBooks` in src/lib/native.ts).
   - Kindle: the Mac app opens read.amazon.com in a window of its own (my Amazon login stays in it) and runs
     shared/kindle-script.ts there; elsewhere the bookmarklet runs the same script and posts to #books/kindle.

   A sync reads, then shows what it would do (the Books sheet) or, when it runs by itself (the Mac app starting),
   does it at once with a toast. Either way one write and one Undo. Per device: whether it runs by itself and when
   each source last synced (localStorage `knowledgePath.books`); for every device (`.hub/settings.json` `books`):
   whether books never opened come in too, highlights, the shelf's filter and which Apple Books collection's PDFs
   are books. */
import { useSyncExternalStore } from "react";
import {
  bookKey, highlightKey, ID_KEY, isKindleHost, myCollections, readSeen, SEEN_PATH, writeSeen, planBooks, readAppleAnnotations, readAppleCollections, readAppleRows, readKindleItems, shelfIds, readKindleNotebook, SOURCE_NAME, withHighlights,
  type BookPlan, type BookSource, type Shelved, type SourceBook, type SourceHighlight,
} from "../../shared/bookimport.ts";
import { kindleScript } from "../../shared/kindle-script.ts";
import { FOLDER, safeName, setBody, setFrontmatter, splitFrontmatter, todayISO, uniquePath } from "../../shared/vault.ts";
import { appleBooks, inMacApp, kindleClose, kindleOpen, kindleRun, onKindleClosed, onKindleData, onKindlePage } from "../lib/native";
import { showToast } from "../lib/toast";
import { changeSetting, readSettings, useSettings, writeSetting } from "./settings";
import { getIndex, readFile, removeFiles, taken, writeFiles } from "./store";
import { syncNow, whenIdle } from "./sync";

// ── settings ──────────────────────────────────────────────────

/** `only`: the Books page and Home's Reading card show only books from Kindle and Apple Books. `pdfs`: the Apple
    Books collection whose PDFs are books (`PDF_SHELF` unless set; "" for none). */
export interface BookPrefs { unread: boolean; highlights: boolean; only: boolean; pdfs: string }
export const PDF_SHELF = "PDF books";
const rawBooks = (s = readSettings()) => (s.books && typeof s.books === "object" ? s.books : {}) as Record<string, unknown>;
export function bookPrefsOf(s = readSettings()): BookPrefs {
  const v = rawBooks(s);
  return { unread: v.unread === true, highlights: v.highlights !== false, only: v.only === true, pdfs: typeof v.pdfs === "string" ? v.pdfs : PDF_SHELF };
}
/** Only what isn't the default goes into the file. */
function writeBooks(next: BookPrefs): Record<string, unknown> | undefined {
  const v = {
    ...(next.unread ? { unread: true } : {}), ...(next.highlights ? {} : { highlights: false }), ...(next.only ? { only: true } : {}),
    ...(next.pdfs !== PDF_SHELF ? { pdfs: next.pdfs } : {}),
  };
  return Object.keys(v).length ? v : undefined;
}
export const useBookPrefs = () => bookPrefsOf(useSettings());
const PREF_SAID: Record<Exclude<keyof BookPrefs, "only" | "pdfs">, [string, string]> = {
  unread: ["Books you haven't started come in too", "Only books you've started come in"],
  highlights: ["Highlights come in with the books", "Highlights stay out"],
};
export function setBookPref(k: Exclude<keyof BookPrefs, "pdfs">, on: boolean) {
  const value = writeBooks({ ...bookPrefsOf(), [k]: on });
  // the shelf's filter shows its change on the page itself: no toast
  if (k === "only") writeSetting("books", value);
  else changeSetting("books", value, PREF_SAID[k][on ? 0 : 1]);
}
/** The Apple Books collection whose PDFs come in as books; a sync after it reads it. */
export function setPdfShelf(name: string) {
  const pdfs = name.replace(/\s+/g, " ").trim();
  if (pdfs === bookPrefsOf().pdfs) return;
  changeSetting("books", writeBooks({ ...bookPrefsOf(), pdfs }),
    pdfs ? `PDFs in “${pdfs}” come in as books from the next Apple Books sync` : "PDFs stay out");
}

const LOCAL = "knowledgePath.books";
interface Local { auto?: boolean; last?: Partial<Record<BookSource, { at: number; books: number }>> }
const readLocal = (): Local => { try { return JSON.parse(localStorage.getItem(LOCAL) ?? "{}") as Local; } catch { return {}; } };
const writeLocal = (l: Local) => { localStorage.setItem(LOCAL, JSON.stringify(l)); emit(); };
/** Sync by itself when the Mac app starts (on unless turned off on this Mac). */
export const autoSyncOn = () => readLocal().auto !== false;
export const setAutoSync = (on: boolean) => writeLocal({ ...readLocal(), auto: on ? undefined : false });
export const lastSync = (s: BookSource) => readLocal().last?.[s];

// ── state of a sync ───────────────────────────────────────────

export type Phase = "idle" | "reading" | "signin" | "ready" | "done" | "error";
export interface SyncState {
  phase: Phase;
  /** what it's doing, or what went wrong */
  note?: string;
  books?: SourceBook[];
  highlights?: SourceHighlight[];
  /** Apple Books: my own collections (for picking the PDF one), and whether the chosen one was there */
  shelves?: { name: string; count: number }[];
  pdfShelf?: { name: string; found: boolean; pdfs: number };
  /** the last sync's result, for the sheet */
  result?: string;
}
const states: Record<BookSource, SyncState> = { kindle: { phase: "idle" }, "apple-books": { phase: "idle" } };
const listeners = new Set<() => void>();
let version = 0;
function emit() { version++; listeners.forEach((l) => l()); }
/** A source's new state; Apple Books' collections stay known until the next read, for picking one in the sheet. */
function set(s: BookSource, st: SyncState) { states[s] = { shelves: states[s].shelves, ...st }; emit(); }
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export function useBookSync(s: BookSource): SyncState {
  useSyncExternalStore(subscribe, () => version);
  return states[s];
}
export const useBooksLocal = () => { useSyncExternalStore(subscribe, () => version); return readLocal(); };

// ── what's in the vault ───────────────────────────────────────

/** Saved links as the matching needs them. */
export function shelf(): Shelved[] {
  const out: Shelved[] = [];
  for (const d of getIndex().docs.values()) if (d.kind === "resource") out.push({ path: d.path, title: d.title, fm: d.fm });
  return out;
}

export interface Preview { plan: BookPlan; highlights: number; highlightBooks: number }

/** What applying would do now. */
export function previewOf(st: SyncState, prefs = bookPrefsOf()): Preview | undefined {
  if (!st.books) return undefined;
  const plan = planBooks(st.books, shelf(), { unread: prefs.unread, today: todayISO() });
  let highlights = 0, highlightBooks = 0;
  if (prefs.highlights && st.highlights?.length) {
    const byBook = groupHighlights(st.highlights);
    const created = new Set(plan.create.map((c) => bookKey(c.book)));
    const seen = readSeen(readFile(SEEN_PATH));
    for (const [key, hls] of byBook) {
      const path = plan.matched.get(key);
      const body = path ? splitFrontmatter(readFile(path) ?? "").body : created.has(key) ? "" : null;
      if (body == null) continue;
      const n = withHighlights(body, hls, seen.get(key)).added;
      if (n) { highlights += n; highlightBooks++; }
    }
  }
  return { plan, highlights, highlightBooks };
}

function groupHighlights(hls: SourceHighlight[]) {
  const m = new Map<string, SourceHighlight[]>();
  for (const h of hls) { const k = bookKey({ source: h.source, id: h.book }); m.set(k, [...(m.get(k) ?? []), h]); }
  return m;
}

const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

/** Do it: new saved links, changes and highlights in one write, with one Undo. Returns what it says. */
export function applySync(source: BookSource, quiet = false): string {
  const st = states[source];
  const prefs = bookPrefsOf();
  const pv = previewOf(st, prefs);
  if (!pv) return "";
  const { plan } = pv;
  const before = new Map<string, string>();
  const after = new Map<string, string>();
  const made: string[] = [];
  const write = (path: string, content: string) => { if (!before.has(path) && !made.includes(path)) before.set(path, readFile(path) ?? ""); after.set(path, content); };
  const current = (path: string) => after.get(path) ?? readFile(path) ?? "";
  const isTaken = (p: string) => taken(p) || after.has(p);
  const paths = new Map(plan.matched);
  for (const c of plan.create) {
    const path = uniquePath(FOLDER.resources, c.book.title, isTaken);
    const title = safeName(c.book.title) !== c.book.title.trim() ? c.book.title.trim() : undefined;
    made.push(path);
    after.set(path, setFrontmatter("", { title, ...c.patch }));
    paths.set(bookKey(c.book), path);
  }
  for (const u of plan.update) write(u.path!, setFrontmatter(current(u.path!), { ...u.patch, suggested: undefined }));
  let hlAdded = 0;
  if (prefs.highlights && st.highlights?.length) {
    // what was brought in before stays out once deleted; this sync's are remembered with them
    const seenText = readFile(SEEN_PATH);
    const seen = readSeen(seenText);
    for (const [key, hls] of groupHighlights(st.highlights)) {
      const path = paths.get(key);
      if (!path) continue;
      const text = current(path);
      const { body, added } = withHighlights(splitFrontmatter(text).body, hls, seen.get(key));
      seen.set(key, new Set([...(seen.get(key) ?? []), ...hls.map((h) => highlightKey(h.quote))]));
      if (!added) continue;
      hlAdded += added;
      write(path, setBody(text, body));
    }
    const next = writeSeen(seen);
    if (next !== (seenText ?? "{}\n")) {
      if (seenText == null) { made.push(SEEN_PATH); after.set(SEEN_PATH, next); } else write(SEEN_PATH, next);
    }
  }
  const changed = [...after.keys()].filter((p) => made.includes(p) || after.get(p) !== before.get(p));
  const l = readLocal();
  writeLocal({ ...l, last: { ...l.last, [source]: { at: Date.now(), books: st.books?.filter((b) => !b.sample).length ?? 0 } } });
  const parts = [
    plan.create.length && `${plural(plan.create.length, "new book")}`,
    plan.update.length && `${plural(plan.update.length, "book")} updated`,
    hlAdded && plural(hlAdded, "highlight"),
  ].filter(Boolean);
  const said = parts.length ? `${SOURCE_NAME[source]}: ${parts.join(", ")}` : `${SOURCE_NAME[source]}: everything was up to date`;
  set(source, { ...st, phase: "done", result: said });
  if (!changed.length) { if (!quiet) showToast(said); return said; }
  writeFiles(changed.map((path) => ({ path, content: after.get(path)! })));
  showToast(said, {
    label: "Undo",
    run: () => {
      removeFiles(made);
      writeFiles([...before].filter(([p]) => !made.includes(p)).map(([path, content]) => ({ path, content })));
    },
  });
  return said;
}

// ── covers ────────────────────────────────────────────────────

const MISS = "knowledgePath.bookCoverMiss";
/** A cover from Open Library for books that have none (Apple Books gives none), only for books that will come in or
    lack one; misses are remembered on this device for a month. Only a title and an author go there. */
async function fillCovers(source: BookSource, books: SourceBook[], prefs: BookPrefs) {
  const plan = planBooks(books, shelf(), { unread: prefs.unread, today: todayISO() });
  const want = [...plan.create.map((c) => c.book), ...plan.update.filter((u) => !readFm(u.path!).image).map((u) => u.book)]
    .filter((b) => !b.cover);
  let misses: Record<string, number> = {};
  try { misses = JSON.parse(localStorage.getItem(MISS) ?? "{}") as Record<string, number>; } catch { /* none */ }
  const month = Date.now() - 30 * 864e5;
  let n = 0;
  for (const b of want) {
    const k = `${b.title}|${b.author ?? ""}`;
    if ((misses[k] ?? 0) > month) continue;
    n++;
    set(source, { ...states[source], note: `Finding covers (${n})…` });
    try {
      const q = new URLSearchParams({ title: b.title.replace(/\s*[:(].*$/, ""), limit: "1", fields: "cover_i" });
      if (b.author) q.set("author", b.author.split(";")[0]);
      const r = await fetch(`https://openlibrary.org/search.json?${q}`);
      const j = r.ok ? await r.json() as { docs?: { cover_i?: number }[] } : {};
      const id = j.docs?.[0]?.cover_i;
      if (id) b.cover = `https://covers.openlibrary.org/b/id/${id}-M.jpg`;
      else misses[k] = Date.now();
    } catch { break; } // offline: books come in without covers
    await new Promise((r) => setTimeout(r, 350));
  }
  localStorage.setItem(MISS, JSON.stringify(Object.fromEntries(Object.entries(misses).filter(([, t]) => t > month))));
}
const readFm = (path: string) => splitFrontmatter(readFile(path) ?? "").fm;

// ── Apple Books ───────────────────────────────────────────────

export async function syncApple(o: { quiet?: boolean } = {}) {
  if (!inMacApp() || states["apple-books"].phase === "reading") return;
  set("apple-books", { phase: "reading", note: "Reading Apple Books…" });
  try {
    const raw = await appleBooks();
    const prefs = bookPrefsOf();
    const shelves = readAppleCollections(raw.collections);
    const inShelf = shelfIds(shelves, prefs.pdfs);
    const books = readAppleRows(raw.books, inShelf);
    const highlights = readAppleAnnotations(raw.notes);
    await fillCovers("apple-books", books, prefs);
    set("apple-books", {
      phase: "ready", books, highlights, shelves: myCollections(shelves),
      pdfShelf: prefs.pdfs ? { name: prefs.pdfs, found: inShelf.size > 0, pdfs: books.filter((b) => b.pdf).length } : undefined,
    });
    if (o.quiet) applySync("apple-books", true);
  } catch (e) {
    const m = String(e instanceof Error ? e.message : e);
    set("apple-books", {
      phase: "error",
      note: m === "permission" ? "macOS didn't let Knowledge Hub read Apple Books. Allow it in System Settings → Privacy & Security → Full Disk Access (or App Data), then try again."
        : m === "missing" ? "There's no Apple Books library on this Mac. Open Books once, with Settings → Sync turned on."
        : /not found|unknown command|apple_books/i.test(m) ? "This needs a newer Mac app: install the latest build." : m,
    });
  }
}

// ── Kindle ────────────────────────────────────────────────────

const WANT = () => ({ library: true, notes: bookPrefsOf().highlights });

/** A message from the reading script (the Mac app's window, or the bookmarklet through #books/kindle). */
export function kindleMessage(kind: string, payload: string, quiet = false) {
  let data: Record<string, unknown> = {};
  try { data = JSON.parse(payload) as Record<string, unknown>; } catch { /* nothing */ }
  const st = states.kindle;
  if (kind === "progress") {
    const books = Number(data.books ?? 0), notes = Number(data.notes ?? 0), of = Number(data.of ?? 0);
    set("kindle", { ...st, phase: "reading", note: of ? `Read ${plural(books, "book")}; highlights from ${notes} of ${of}…` : `Read ${plural(books, "book")}…` });
  } else if (kind === "signin") {
    set("kindle", { phase: "signin", note: "Sign in to Amazon in the Kindle window." });
  } else if (kind === "error") {
    set("kindle", { phase: "error", note: String(data.error ?? "Kindle didn't answer") });
    finishKindle();
  } else if (kind === "done") {
    const books = readKindleItems(Array.isArray(data.items) ? data.items : []);
    const notes = Array.isArray(data.notes) ? data.notes as { asin?: string; items?: unknown[] }[] : [];
    const highlights = notes.flatMap((n) => (n.asin ? readKindleNotebook(n.asin, n.items ?? []) : []));
    set("kindle", { phase: "ready", books, highlights });
    finishKindle();
    if (quiet) applySync("kindle", true);
  }
}

let kindleOff: (() => void)[] = [];
let kindleTimer = 0;
function finishKindle() {
  clearTimeout(kindleTimer);
  kindleOff.forEach((f) => f());
  kindleOff = [];
  if (inMacApp()) void kindleClose().catch(() => {});
}

/** In the Mac app: open the Kindle window (hidden while signed in), run the script on the library page, and show the
    window only when Amazon wants me to sign in (`quiet`: never shown; the sheet offers Sign in instead). */
export async function syncKindle(o: { quiet?: boolean } = {}) {
  if (!inMacApp() || states.kindle.phase === "reading") return;
  finishKindle();
  set("kindle", { phase: "reading", note: "Opening Kindle…" });
  let ran = false;
  const quiet = !!o.quiet;
  try {
    kindleOff.push(await onKindleData((d) => kindleMessage(d.kind, d.payload, quiet)));
    // closed by hand while it waited for a sign-in or was reading: stop waiting
    kindleOff.push(await onKindleClosed(() => {
      if (states.kindle.phase !== "reading" && states.kindle.phase !== "signin") return;
      set("kindle", { phase: "error", note: "The Kindle window was closed before the sync finished. Try again." });
      finishKindle();
    }));
    kindleOff.push(await onKindlePage((url) => {
      let u: URL;
      try { u = new URL(url); } catch { return; }
      if (isKindleHost(u.hostname) && /^\/kindle-library/.test(u.pathname)) {
        if (ran && states.kindle.phase !== "signin") return;
        ran = true;
        set("kindle", { phase: "reading", note: "Reading your Kindle library…" });
        void kindleRun(kindleScript(WANT()), false);
      } else if (/signin|\/ap\//.test(u.pathname) || !isKindleHost(u.hostname)) {
        set("kindle", { phase: "signin", note: "Sign in to Amazon in the Kindle window." });
        if (!quiet) void kindleRun("", true).catch(() => {});
      } else if (!ran) {
        // read.amazon.com's landing page: not signed in
        set("kindle", { phase: "signin", note: "Sign in to Amazon in the Kindle window." });
        if (!quiet) void kindleRun("", true).catch(() => {});
      }
    }));
    await kindleOpen(undefined, false);
    kindleTimer = window.setTimeout(() => {
      if (states.kindle.phase === "reading") { set("kindle", { phase: "error", note: "Kindle took too long to answer. Try again." }); finishKindle(); }
      else if (states.kindle.phase === "signin" && quiet) finishKindle();
    }, quiet ? 90_000 : 600_000);
  } catch (e) {
    finishKindle();
    const m = String(e instanceof Error ? e.message : e);
    set("kindle", { phase: "error", note: /not found|unknown command|kindle_open/i.test(m) ? "This needs a newer Mac app: install the latest build." : m });
  }
}

/** Show the Kindle window to sign in (after a quiet sync found me signed out). */
export async function kindleSignIn() {
  if (!inMacApp()) return;
  if (states.kindle.phase !== "reading" && states.kindle.phase !== "signin") return syncKindle();
  await kindleOpen(undefined, true).catch(() => {});
}

export const syncBooks = (s: BookSource, o: { quiet?: boolean } = {}) => (s === "kindle" ? syncKindle(o) : syncApple(o));
export const forgetResult = (s: BookSource) => set(s, { phase: "idle" });

/** The Mac app starting: once the first sync is done, each source synced before syncs quietly again. */
let started = false;
export function startBooks() {
  if (started || !inMacApp()) return;
  started = true;
  window.setTimeout(() => void (async () => {
    if (!autoSyncOn()) return;
    await whenIdle();
    await syncNow().catch(() => {});
    const last = readLocal().last ?? {};
    if (last["apple-books"]) await syncApple({ quiet: true });
    if (last.kindle) await syncKindle({ quiet: true });
  })(), 4000);
}

/** The id key a saved link has, for "From Kindle" lines. */
export function sourcesOf(fm: Record<string, unknown>): BookSource[] {
  return (Object.keys(ID_KEY) as BookSource[]).filter((s) => fm[ID_KEY[s]] != null && fm[ID_KEY[s]] !== "");
}
