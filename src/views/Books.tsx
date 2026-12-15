/* #books (PLAN.md §38): the books among the saved links, as a shelf. Reading (how far along, from Apple Books or
   Kindle or set by hand), Want to read (Up next first), Read (by the year finished). Each opens its saved link.
   #books/kindle is where the Kindle bookmarklet posts what it read (src/state/books.ts `kindleMessage`). */
import { useEffect, useMemo } from "react";
import { byRecentlyUpdated, type Doc } from "../../shared/index.ts";
import { ID_KEY, SOURCE_NAME, type BookSource } from "../../shared/bookimport.ts";
import { IconPlus, IconRefresh } from "../components/Icons";
import { SourceCard } from "../components/BooksSync";
import { Seg } from "../components/ui";
import { medDate } from "../lib/dates";
import { docHref } from "../lib/route";
import { openSheet } from "../lib/sheets";
import { kindleMessage, setBookPref, useBookPrefs } from "../state/books";
import { useIndex } from "../state/store";

type Tab = "reading" | "want" | "read";
const TABS: { id: Tab; label: string; href: string }[] = [
  { id: "reading", label: "Reading", href: "#books" },
  { id: "want", label: "Want to read", href: "#books/want" },
  { id: "read", label: "Read", href: "#books/read" },
];

export const isBook = (d: Doc) => d.kind === "resource" && d.resource?.type === "book";

/** Where a synced book comes from ("Kindle", "Apple Books"), for its meta line. */
export function bookFrom(d: Doc): string | undefined {
  const s = (Object.keys(ID_KEY) as BookSource[]).filter((k) => d.fm[ID_KEY[k]] != null && d.fm[ID_KEY[k]] !== "");
  return s.length ? s.map((k) => SOURCE_NAME[k]).join(" · ") : undefined;
}

/** A book that came from Kindle or Apple Books (its id key is set), not one saved by hand or from a study path. */
export const isSyncedBook = (d: Doc) => bookFrom(d) != null;

export function BookCover({ d, className }: { d: Doc; className?: string }) {
  const cls = `anime-cover book-cover${className ? " " + className : ""}`;
  const src = d.resource?.image;
  if (src) return <img className={cls} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" />;
  return <span className={`${cls} none`} aria-hidden="true">{[...d.title.trim()][0]?.toUpperCase() ?? "?"}</span>;
}

/** A book I'm reading: cover, title, author, a bar for how far. */
export function ReadingRow({ d, compact }: { d: Doc; compact?: boolean }) {
  const r = d.resource!;
  const from = bookFrom(d);
  return (
    <li className={compact ? "anime-row" : "card anime-card"}>
      <a className="anime-main" href={docHref(d.path)}>
        <BookCover d={d} />
        <span className="anime-text">
          <span className="anime-title" dir="auto">{d.title}</span>
          {r.author && <span className="anime-meta clamp1" dir="auto">{r.author}</span>}
          {r.progress != null && <span className="progress" aria-hidden="true"><span style={{ width: `${r.progress}%` }} /></span>}
          <span className="anime-meta">{[r.progress != null ? `${r.progress}%` : "Reading", !compact && from].filter(Boolean).join(" · ")}</span>
        </span>
      </a>
    </li>
  );
}

const yearOf = (d: Doc) => (d.resource?.finished ?? "").slice(0, 4) || "";

export function Books({ sub }: { sub?: string }) {
  const ix = useIndex();
  const tab: Tab = sub === "want" ? "want" : sub === "read" ? "read" : "reading";
  const { only } = useBookPrefs();
  const all = useMemo(() => [...ix.docs.values()].filter(isBook), [ix]);
  const synced = useMemo(() => all.filter(isSyncedBook), [all]);
  const books = only ? synced : all;
  const reading = useMemo(() => books.filter((d) => d.resource!.status === "in-progress").sort(byRecentlyUpdated), [books]);
  const want = useMemo(() => books.filter((d) => d.resource!.status === "next" || d.resource!.status === "saved")
    .sort((a, b) => (a.resource!.status === "next" ? 0 : 1) - (b.resource!.status === "next" ? 0 : 1) || (b.resource!.added ?? "").localeCompare(a.resource!.added ?? "")), [books]);
  const read = useMemo(() => books.filter((d) => d.resource!.status === "done")
    .sort((a, b) => (b.resource!.finished ?? "").localeCompare(a.resource!.finished ?? "") || a.title.localeCompare(b.title)), [books]);
  const count: Record<Tab, number> = { reading: reading.length, want: want.length, read: read.length };

  // the Kindle bookmarklet's window: say we're here until it starts sending, then take what it sends
  const receiving = sub === "kindle";
  useEffect(() => {
    if (!receiving) return;
    let heard = false;
    const onMsg = (e: MessageEvent) => {
      if (!/^https:\/\/read\.amazon\.[a-z.]+$/.test(e.origin)) return;
      const m = e.data as { kp?: string; kind?: string; payload?: string } | null;
      if (!m || m.kp !== "kindle" || typeof m.kind !== "string" || typeof m.payload !== "string") return;
      heard = true;
      kindleMessage(m.kind, m.payload);
    };
    window.addEventListener("message", onMsg);
    const hello = () => { if (!heard) window.opener?.postMessage({ kp: "kindle-ready" }, "*"); };
    hello();
    const iv = window.setInterval(hello, 700);
    return () => { window.removeEventListener("message", onMsg); clearInterval(iv); };
  }, [receiving]);

  return (
    <>
      <div className="page-head row-head">
        <div>
          <h1 className="display">Books</h1>
          <p className="muted">{books.length ? `${reading.length} reading · ${want.length} to read · ${read.length} read` : "No books yet"}</p>
        </div>
        <div className="head-actions">
          <button type="button" className="icon-btn subtle" title="Sync Apple Books and Kindle" aria-label="Sync Apple Books and Kindle" onClick={() => openSheet({ kind: "data", section: "books" })}><IconRefresh /></button>
          <button type="button" className="icon-btn subtle" title="Add a book" aria-label="Add a book" onClick={() => openSheet({ kind: "capture", init: { mode: "link" } })}><IconPlus /></button>
        </div>
      </div>

      {receiving && (
        <section className="card" aria-label="From Kindle">
          <SourceCard source="kindle" />
        </section>
      )}

      {(only || (synced.length > 0 && synced.length < all.length)) && (
        <div className="chips books-from" role="group" aria-label="Which books">
          <button type="button" className="chip" aria-pressed={!only} onClick={() => setBookPref("only", false)}>All books <span className="count">{all.length}</span></button>
          <button type="button" className="chip" aria-pressed={only} onClick={() => setBookPref("only", true)}>Kindle &amp; Apple Books <span className="count">{synced.length}</span></button>
        </div>
      )}

      <Seg<Tab> label="Shelf" className="full anime-tabs" value={tab} onChange={(id) => location.replace(TABS.find((t) => t.id === id)!.href)}
        options={TABS.map((t) => ({ id: t.id, label: <>{t.label}{count[t.id] ? <span className="seg-count"> {count[t.id]}</span> : null}</> }))} />

      {!books.length && only && all.length ? (
        <section className="card empty">
          <p className="muted">No books from Kindle or Apple Books yet. Sync them, or show all your books.</p>
          <div className="btn-row">
            <button type="button" className="btn primary sm" onClick={() => openSheet({ kind: "data", section: "books" })}>Sync Apple Books or Kindle</button>
            <button type="button" className="btn ghost sm" onClick={() => setBookPref("only", false)}>Show all books</button>
          </div>
        </section>
      ) : !books.length ? (
        <section className="card empty">
          <p className="muted">Books you save, and the ones you read in Apple Books or Kindle, show here with how far along you are.</p>
          <div className="btn-row">
            <button type="button" className="btn primary sm" onClick={() => openSheet({ kind: "data", section: "books" })}>Sync Apple Books or Kindle</button>
            <button type="button" className="btn ghost sm" onClick={() => openSheet({ kind: "capture", init: { mode: "link" } })}><IconPlus /> Add a book</button>
          </div>
        </section>
      ) : tab === "reading" ? (
        reading.length ? <ul className="anime-watching">{reading.map((d) => <ReadingRow key={d.path} d={d} />)}</ul>
          : <section className="card empty"><p className="muted">Nothing on the go. Start something from Want to read.</p></section>
      ) : tab === "want" ? (
        want.length ? (
          <ul className="anime-grid">
            {want.map((d) => (
              <li key={d.path} className="anime-tile">
                <a className="anime-open" href={docHref(d.path)}>
                  <BookCover d={d} />
                  <span className="anime-title" dir="auto">{d.title}</span>
                  {d.resource!.status === "next" && <span className="tag book-next">Up next</span>}
                </a>
              </li>
            ))}
          </ul>
        ) : <section className="card empty"><p className="muted">{only
          ? "Books from Kindle and Apple Books you haven't started come in only when “Books you haven't started” is on in Vault & settings → Books."
          : "Books you'd like to read go here; set one to Up next to put it first."}</p></section>
      ) : read.length ? (
        <ReadList books={read} />
      ) : <section className="card empty"><p className="muted">Books you've finished go here, by the year.</p></section>}
    </>
  );
}

function ReadList({ books }: { books: Doc[] }) {
  const groups = new Map<string, Doc[]>();
  for (const d of books) { const y = yearOf(d); groups.set(y, [...(groups.get(y) ?? []), d]); }
  return (
    <>
      {[...groups].map(([year, list]) => (
        <section key={year || "none"} className="card">
          <h2 className="row-between"><span>{year || "No date"}</span><span className="muted small">{list.length}</span></h2>
          <ul className="item-list anime-rows">
            {list.map((d) => (
              <li key={d.path}>
                <a className="item-row" href={docHref(d.path)}>
                  <BookCover d={d} />
                  <span className="grow anime-text">
                    <span className="anime-title" dir="auto">{d.title}</span>
                    <span className="anime-meta" dir="auto">{[d.resource!.author, d.resource!.finished ? medDate(d.resource!.finished) : "", d.resource!.rating ? "★".repeat(d.resource!.rating) : ""].filter(Boolean).join(" · ")}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
