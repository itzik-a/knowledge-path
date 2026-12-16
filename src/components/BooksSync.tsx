/* Vault & settings → Books (PLAN.md §38): syncing Apple Books and Kindle, each with what it would do before it does it.
   In the Mac app both sync from here (and by themselves when the app starts); elsewhere Kindle has the bookmarklet,
   and Apple Books says it needs the Mac app. */
import { useEffect, useState } from "react";
import { kindleBookmarklet } from "../../shared/kindle-script.ts";
import { SOURCE_NAME, type BookSource } from "../../shared/bookimport.ts";
import { ago } from "../lib/dates";
import { inMacApp } from "../lib/native";
import { showToast } from "../lib/toast";
import {
  applySync, forgetResult, kindleSignIn, previewOf, setAutoSync, setBookPref, setPdfShelf, syncBooks, useBookPrefs, useBookSync, useBooksLocal,
} from "../state/books";
import { useIndex } from "../state/store";
import { Switch } from "./ui";

const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

export function SourceCard({ source }: { source: BookSource }) {
  useIndex(); // the preview follows the vault
  const st = useBookSync(source);
  const prefs = useBookPrefs();
  const local = useBooksLocal();
  const last = local.last?.[source];
  const mac = inMacApp();
  const pv = st.phase === "ready" ? previewOf(st, prefs) : undefined;
  const p = pv?.plan;
  const nothing = p && !p.create.length && !p.update.length && !pv.highlights;
  return (
    <div className="books-source">
      <div className="row-between">
        <span className="grow"><b>{SOURCE_NAME[source]}</b>
          <span className="muted small"> · {last ? `synced ${ago(last.at)}, ${plural(last.books, "book")}` : "not synced yet"}</span>
        </span>
        {mac && (st.phase === "idle" || st.phase === "done" || st.phase === "error") && (
          <button type="button" className="btn sm" onClick={() => void syncBooks(source)}>{last ? "Sync now" : "Sync"}</button>
        )}
      </div>
      {st.phase === "reading" && <p className="small muted" role="status">{st.note}</p>}
      {st.phase === "signin" && (
        <p className="small" role="status">{st.note} {mac && <button type="button" className="text-btn" onClick={() => void kindleSignIn()}>Show the window</button>}</p>
      )}
      {st.phase === "error" && <p className="small err" role="alert">{st.note}</p>}
      {st.phase === "done" && st.result && <p className="small muted" role="status">{st.result}</p>}
      {pv && p && (
        <div className="books-preview">
          {nothing ? <p className="small">Everything is up to date{p.same ? ` (${plural(p.same, "book")})` : ""}.</p> : (
            <ul className="small">
              {p.create.length > 0 && <li><b>{plural(p.create.length, "new book")}</b> for the Library</li>}
              {p.update.length > 0 && <li><b>{plural(p.update.length, "book")}</b> to update (progress, status, linked to a book you saved)</li>}
              {pv.highlights > 0 && <li><b>{plural(pv.highlights, "highlight")}</b> from {plural(pv.highlightBooks, "book")}</li>}
              {p.same > 0 && <li className="muted">{plural(p.same, "book")} already up to date</li>}
            </ul>
          )}
          {st.pdfShelf && (
            <p className="muted small">{st.pdfShelf.found
              ? `PDFs: ${plural(st.pdfShelf.pdfs, "PDF")} from your “${st.pdfShelf.name}” collection.`
              : `No collection named “${st.pdfShelf.name}” in Apple Books, so PDFs stay out.`}</p>
          )}
          {(p.unread > 0 || p.samples > 0) && (
            <p className="muted small">
              {[p.unread && `${plural(p.unread, "book")} you haven't started ${prefs.unread ? "" : "left out"}`, p.samples && `${plural(p.samples, "sample")} left out`].filter(Boolean).join(" · ")}
            </p>
          )}
          <div className="btn-row">
            {!nothing && <button type="button" className="btn primary sm" onClick={() => applySync(source)}>Bring them in</button>}
            <button type="button" className="btn ghost sm" onClick={() => forgetResult(source)}>{nothing ? "OK" : "Not now"}</button>
          </div>
        </div>
      )}
    </div>
  );
}

export function BooksSection() {
  const prefs = useBookPrefs();
  const local = useBooksLocal();
  const mac = inMacApp();
  const app = `${location.origin}${location.pathname}`;
  return (
    <>
      <section className="dlg-section" aria-labelledby="books-title">
        <h3 id="books-title">Apple Books and Kindle</h3>
        <p className="muted small">Your books come into the Library as saved links of type book, with how far you've read. A book you saved yourself is linked, not copied; a status you set is never moved back; nothing is removed.</p>
        <SourceCard source="apple-books" />
        {!mac && <p className="muted small">Apple Books keeps its library in a file on the Mac, so it syncs from the <b>Mac app</b>. With Books' iCloud sync on, what you read on the iPad and iPhone is there too.</p>}
        <SourceCard source="kindle" />
        {mac ? (
          <p className="muted small">Kindle opens Amazon's Kindle reader in a window of its own (sign in there once; the window shows only when Amazon asks). Progress comes from Amazon's own figure, as it was last synced from your Kindle app.</p>
        ) : (
          <>
            <p className="small">On a Mac in a browser: drag this to the bookmarks bar, open <a className="link" href="https://read.amazon.com/kindle-library" target="_blank" rel="noreferrer">read.amazon.com</a>, signed in, and click it.</p>
            {/* eslint-disable-next-line no-script-url */}
            <a className="btn ghost bookmarklet" href={kindleBookmarklet(app)} onClick={(e) => { e.preventDefault(); showToast("Drag it to the bookmarks bar"); }}>📚 Kindle → Knowledge Hub</a>
          </>
        )}
      </section>
      <section className="dlg-section" aria-labelledby="books-opts">
        <h3 id="books-opts">What comes in</h3>
        <label className="switch-row"><Switch on={prefs.unread} onChange={(on) => setBookPref("unread", on)} label="Books I haven't started" /> Books you haven't started (as Saved)</label>
        <label className="switch-row"><Switch on={prefs.highlights} onChange={(on) => setBookPref("highlights", on)} label="Highlights and notes" /> Highlights and notes</label>
        <PdfShelf />
        <p className="muted small">The same on every device. Samples never come in.</p>
        {mac && <>
          <label className="switch-row"><Switch on={local.auto !== false} onChange={setAutoSync} label="Sync when the Mac app starts" /> Sync when the Mac app starts</label>
          <p className="muted small">Each one you've synced before, quietly; Kindle's window never opens by itself.</p>
        </>}
      </section>
    </>
  );
}

/** Which Apple Books collection's PDFs are books: a name, and the collections the last read found to pick from. */
function PdfShelf() {
  const { pdfs } = useBookPrefs();
  const shelves = useBookSync("apple-books").shelves;
  const [name, setName] = useState(pdfs);
  useEffect(() => setName(pdfs), [pdfs]);
  return (
    <div className="books-pdfs">
      <label className="field">
        <span className="field-label">PDF books from the Apple Books collection</span>
        <input type="text" className="text-input" value={name} placeholder="No collection: PDFs stay out" dir="auto" enterKeyHint="done"
          onChange={(e) => setName(e.target.value)} onBlur={() => setPdfShelf(name)}
          onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
      </label>
      {shelves && shelves.length > 0 && (
        <div className="chips" role="group" aria-label="Your Apple Books collections">
          {shelves.map((c) => (
            <button key={c.name} type="button" className="chip" aria-pressed={c.name.toLowerCase() === pdfs.trim().toLowerCase()} onClick={() => setPdfShelf(c.name)} dir="auto">
              {c.name} <span className="count">{c.count}</span>
            </button>
          ))}
        </div>
      )}
      <p className="muted small">Apple Books can't tell a PDF book from any other PDF, so make a collection there (on any device) and put your PDF books in it. They come in even unopened.</p>
    </div>
  );
}
