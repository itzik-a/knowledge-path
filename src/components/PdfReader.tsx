/* The PDF reader (lazy; sheet { kind: "pdf", path: <the PDF's page>, page? }), full screen. pdf.js draws each
   page on a canvas with its text laid over it (pdf.js's text layer), so a passage can be selected and kept as
   a highlight on the page's saved link, its comment a link to the page (`[[PDFs/x.pdf#page=12|p. 12]]`).
   Highlights already made show marked on their page. Pages are drawn only near the screen (and let go when
   far, for the iPhone's memory). Where I was is kept per device (localStorage knowledgePath.pdfPlace).
   PLAN.md §69: read page by page, the pages curling over as they turn (PdfPages.tsx), or as one long scroll; the View
   menu chooses, for this device (localStorage knowledgePath.pdfView). */
import { useEffect, useMemo, useRef, useState } from "react";
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { cleanSelection, pageLink, pageOf, pdfOf } from "../../shared/pdfs.ts";
import { parseHighlights } from "../../shared/vault.ts";
import { addHighlight } from "../state/actions";
import { loadPdf } from "../state/pdfs";
import { openAttachment } from "../state/attachments";
import { useIndex } from "../state/store";
import { showToast } from "../lib/toast";
import { useHeldSelection } from "../lib/selection";
import { ExplainSheet, aroundOf, type ExplainTarget } from "./Explain";
import { WordDrawer, type DrawerWord } from "./WordDrawer";
import { oneWord } from "../../shared/translate.ts";
import { setReading, useReading } from "../lib/reading";
import { Menu, useLocalState } from "./ui";
import { PdfPage } from "./PdfPage";
import { PdfPages } from "./PdfPages";
import { IconBook, IconSpark, IconClose, IconMinus, IconPlus, IconQuote } from "./Icons";

GlobalWorkerOptions.workerSrc = workerUrl;

const PLACE_KEY = "knowledgePath.pdfPlace";
/** `zoom`: of the scroll, 1 is the reading column's width; `fit`: page by page, 1 is the whole page. */
type Place = { page: number; zoom: number; fit?: number };
function readPlace(pdf: string): Place | undefined {
  try { return (JSON.parse(localStorage.getItem(PLACE_KEY) ?? "{}") as Record<string, Place>)[pdf]; } catch { return undefined; }
}
function savePlace(pdf: string, p: Place) {
  try {
    const all = JSON.parse(localStorage.getItem(PLACE_KEY) ?? "{}") as Record<string, Place>;
    all[pdf] = p;
    localStorage.setItem(PLACE_KEY, JSON.stringify(all));
  } catch { /* full or blocked */ }
}

const ZOOMS = [0.6, 0.75, 0.9, 1, 1.25, 1.5, 2, 2.5, 3];
/** Page by page, 1 is already the whole page. */
const FITS = ZOOMS.filter((z) => z >= 1);

/** `file`: a locked file (src/state/attachments.ts), decrypted in memory; no highlights or Explain then (it stays
    on this device: nothing of it goes into a page or to Claude). */
export function PdfReader({ path, page, file, onClose }: { path: string; page?: number; file?: string; onClose: () => void }) {
  const ix = useIndex();
  const d = file ? undefined : ix.docs.get(path);
  const pdf = file ?? (d ? pdfOf(d.fm) : undefined);
  const [fileName, setFileName] = useState<string | null>(null);
  const title = file ? fileName ?? "Locked file" : d?.title ?? "PDF";
  const dlg = useRef<HTMLDialogElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [first, setFirst] = useState<[number, number]>([595, 842]); // page 1's size, for the pages not drawn yet
  const [viewAs, setViewAs] = useLocalState<"pages" | "scroll">("knowledgePath.pdfView", "pages");
  const paged = viewAs !== "scroll";
  const turning = useReading().turn;
  const place = useMemo(() => (pdf ? readPlace(pdf) : undefined), [pdf]);
  const [zoom, setZoom] = useState(place?.zoom ?? 1);
  const [fit, setFit] = useState(Math.max(1, place?.fit ?? 1));
  const [cur, setCur] = useState(page ?? place?.page ?? 1);
  const [width, setWidth] = useState(0);

  useEffect(() => { dlg.current?.showModal(); }, []);
  const close = () => dlg.current?.close();

  // load: from this device, else from the vault
  useEffect(() => {
    if (!pdf) return;
    let alive = true;
    let task: ReturnType<typeof getDocument> | null = null;
    (async () => {
      try {
        let blob: Blob;
        if (file) {
          const o = await openAttachment(file);
          if (alive) setFileName(o.meta.name);
          blob = o.blob;
        } else blob = await loadPdf(pdf);
        const data = new Uint8Array(await blob.arrayBuffer());
        if (!alive) return;
        task = getDocument({ data });
        const loaded = await task.promise;
        if (!alive) return;
        const p1 = await loaded.getPage(1);
        const v = p1.getViewport({ scale: 1 });
        setFirst([v.width, v.height]);
        setDoc(loaded);
      } catch (e) {
        if (alive) setErr((e as Error).message || "Couldn't open the PDF");
      }
    })();
    return () => { alive = false; void task?.destroy(); };
  }, [pdf]);

  // the width a page is drawn at: the reading column (fit to width) × zoom
  useEffect(() => {
    const el = scroller.current;
    if (!el || paged) return;
    const ro = new ResizeObserver(() => setWidth(Math.min(el.clientWidth - 24, 900)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [paged]);
  const pageW = Math.max(200, Math.round(width * zoom));

  // go to the page I was on (or was asked for) once the pages are laid out
  const curRef = useRef(cur);
  curRef.current = cur;
  const jumped = useRef(false);
  useEffect(() => {
    if (paged) { jumped.current = false; return; }
    if (!doc || !width || jumped.current) return;
    jumped.current = true;
    const target = Math.min(Math.max(1, curRef.current), doc.numPages);
    requestAnimationFrame(() => scroller.current?.querySelector<HTMLElement>(`[data-page="${target}"]`)?.scrollIntoView({ block: "start" }));
  }, [doc, width, paged]);

  // which page is at the top, as I scroll
  useEffect(() => {
    const el = scroller.current;
    if (!el || !doc || paged) return;
    let raf = 0;
    const on = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const top = el.getBoundingClientRect().top + 80;
        let n = 1;
        for (const p of el.querySelectorAll<HTMLElement>("[data-page]")) { if (p.getBoundingClientRect().top <= top) n = Number(p.dataset.page); else break; }
        setCur(n);
      });
    };
    el.addEventListener("scroll", on, { passive: true });
    return () => { el.removeEventListener("scroll", on); if (raf) cancelAnimationFrame(raf); };
  }, [doc, paged]);
  useEffect(() => { if (pdf && doc) savePlace(pdf, { page: cur, zoom, ...(fit > 1 && { fit }) }); }, [pdf, doc, cur, zoom, fit]);

  // zoom: keep the page I'm on in view
  const zooms = paged ? FITS : ZOOMS, z = paged ? fit : zoom;
  const changeZoom = (dir: 1 | -1) => {
    if (paged) { setFit(FITS[Math.min(FITS.length - 1, Math.max(0, FITS.findIndex((f) => f >= fit - 0.001) + dir))]); return; }
    const i = ZOOMS.findIndex((z) => z >= zoom - 0.001);
    const next = ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, (i < 0 ? 3 : i) + dir))];
    if (next === zoom) return;
    const at = cur;
    setZoom(next);
    requestAnimationFrame(() => scroller.current?.querySelector<HTMLElement>(`[data-page="${at}"]`)?.scrollIntoView({ block: "start" }));
  };

  // selecting a passage offers Highlight (held for a tap: src/lib/selection.ts)
  const { sel, buttonProps } = useHeldSelection(scroller, (s) => {
    const at = s.anchorNode instanceof Element ? s.anchorNode : s.anchorNode?.parentElement;
    const n = Number(at?.closest<HTMLElement>("[data-page]")?.dataset.page ?? curRef.current);
    const text = cleanSelection(s.toString());
    return text ? { text, page: n, around: aroundOf(s) } : null;
  });
  // Explain opens over the reader (a sheet of its own would close it)
  const [explain, setExplain] = useState<ExplainTarget | null>(null);
  // one word selected: the word drawer (PLAN.md §45) in place of the buttons; never in a locked file
  const [drawer, setDrawer] = useState<(DrawerWord & { page: number }) | null>(null);
  const single = sel ? oneWord(sel.text) : null;
  useEffect(() => {
    if (!sel || file) return;
    const w = oneWord(sel.text);
    setDrawer(w ? { word: w, around: sel.around, page: sel.page } : null);
  }, [sel, file]);
  const keep = (v: { text: string; page: number }) => {
    if (!pdf) return;
    addHighlight(path, v.text, pageLink(pdf, v.page));
    showToast(`Highlighted on p. ${v.page}`);
  };

  // highlights by page, to mark them
  const byPage = useMemo(() => {
    const m = new Map<number, string[]>();
    for (const h of parseHighlights(d?.body ?? "")) {
      const n = pageOf(h.comment);
      if (n) m.set(n, [...(m.get(n) ?? []), h.quote]);
    }
    return m;
  }, [d?.body]);

  // a tap on the page closes the drawer first; the click of the press that opened it (a double-click) doesn't
  const pressedOn = useRef<typeof drawer>(null);
  const busyTap = () => { if (!drawer) return false; if (pressedOn.current === drawer) setDrawer(null); return true; };
  // Esc with the View menu open closes only the menu
  useEffect(() => {
    const el = dlg.current;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && el?.querySelector(".pdf-bar .menu-list")) e.preventDefault(); };
    el?.addEventListener("keydown", esc);
    return () => el?.removeEventListener("keydown", esc);
  }, []);

  const pages = doc ? Array.from({ length: doc.numPages }, (_, i) => i + 1) : [];
  return (
    <dialog ref={dlg} className="cook-dlg pdf-dlg" aria-label={`Reading ${title}`} onClose={onClose} onPointerDownCapture={() => { pressedOn.current = drawer; }}>
      <header className="cook-bar pdf-bar">
        <button type="button" className="icon-btn" onClick={close} aria-label="Close the reader"><IconClose /></button>
        <h2 className="cook-title" dir="auto">{title}</h2>
        {doc && !paged && <span className="muted small pdf-pageno" aria-live="polite">{cur} / {doc.numPages}</span>}
        <button type="button" className="icon-btn subtle" onClick={() => changeZoom(-1)} disabled={z <= zooms[0]} aria-label="Smaller"><IconMinus /></button>
        <button type="button" className="icon-btn subtle" onClick={() => changeZoom(1)} disabled={z >= zooms[zooms.length - 1]} aria-label="Bigger"><IconPlus /></button>
        <Menu label="View" icon={<IconBook />} items={[
          { label: "Page by page", checked: paged, run: () => setViewAs("pages") },
          { label: "Scroll", checked: !paged, run: () => setViewAs("scroll") },
          "-",
          paged && { label: "Curl pages as they turn", checked: turning === "curl", run: () => setReading({ turn: turning === "curl" ? "none" : "curl" }) },
        ]} />
      </header>
      {doc && paged ? (
        <PdfPages doc={doc} cur={Math.min(Math.max(1, cur), doc.numPages)} onPage={setCur} zoom={fit} first={first} marks={byPage} dlg={dlg} scroller={scroller} busyTap={busyTap} />
      ) : <div className="pdf-scroll" ref={scroller}>
        {!pdf && <p className="pdf-msg muted">This page has no PDF.</p>}
        {pdf && !doc && !err && <p className="pdf-msg muted">Opening… (the first time on this device it's downloaded from the vault{file ? " and decrypted" : ""})</p>}
        {err && <p className="pdf-msg">Couldn't open it: {err}</p>}
        {doc && width > 0 && pages.map((n) => (
          <PdfPage key={n} doc={doc} n={n} width={pageW} ratio={first[1] / first[0]} root={scroller} marks={byPage.get(n)} />
        ))}
      </div>}
      {sel && !file && !single && (
        <div className="hl-float text-actions pdf-hl-btn">
          <button type="button" className="btn" {...buttonProps((v) => setExplain({ path, title: `${d?.title ?? "PDF"}, p. ${v.page}`, quote: v.text, around: v.around, highlight: false }))}>
            <IconSpark /> Claude
          </button>
          <button type="button" className="btn primary" {...buttonProps(keep)}>
            <IconQuote /> Highlight
          </button>
        </div>
      )}
      {drawer && !file && (
        <WordDrawer key={drawer.word} w={drawer} book={d?.title} claude
          onHighlight={() => keep({ text: drawer.word, page: drawer.page })} onClose={() => { setDrawer(null); document.getSelection()?.removeAllRanges(); }} />
      )}
      {explain && <ExplainSheet key={explain.quote} target={explain} onClose={() => setExplain(null)} />}
    </dialog>
  );
}
