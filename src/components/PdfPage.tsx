/* One page of a PDF (PdfReader.tsx, PdfPages.tsx): pdf.js draws it on a canvas, its text laid over it to select, the
   highlights marked there. Drawn while it's near the screen, and let go when far, for the iPhone's memory. */
import { useCallback, useEffect, useRef, useState } from "react";
import { TextLayer, type PDFDocumentProxy } from "pdfjs-dist";
import { rangesFor } from "../../shared/pdfs.ts";

/** Canvas pixels allowed per page (iOS Safari gives up on big canvases). */
const MAX_PIXELS = 12_000_000;

/** `at`: shown page by page (PdfPages.tsx): where the page goes, drawn whether it's in sight or not, and out of sight
    (`hidden`) while it's only kept ready. Without it, one page of the scroll. */
export function PdfPage({ doc, n, width, ratio, root, marks, at }: {
  doc: PDFDocumentProxy; n: number; width: number; ratio: number; root: React.RefObject<HTMLDivElement | null>; marks?: string[];
  at?: { x: number; y: number; hidden: boolean };
}) {
  const box = useRef<HTMLDivElement>(null);
  const paged = !!at;
  const [near, setNear] = useState(paged);
  const [h, setH] = useState(Math.round(width * ratio));
  const textDivs = useRef<HTMLElement[]>([]);
  const texts = useRef<string[]>([]);

  useEffect(() => {
    if (paged) return;
    const el = box.current!;
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { root: root.current, rootMargin: "1200px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [root, paged]);

  // mark the highlights on the page: just the quoted characters (a <mark> inside the text layer's span)
  const mark = useCallback(() => {
    const divs = textDivs.current;
    divs.forEach((t, i) => { if (t.querySelector("mark")) t.textContent = texts.current[i]; });
    for (const q of marks ?? []) for (const { i, from, to } of rangesFor(texts.current, q)) {
      const t = divs[i];
      if (!t || t.querySelector("mark")) continue; // two highlights in one piece: the first is marked
      const s = texts.current[i];
      const m = document.createElement("mark");
      m.className = "pdf-hl";
      m.textContent = s.slice(from, to);
      t.replaceChildren(s.slice(0, from), m, s.slice(to));
    }
  }, [marks]);

  useEffect(() => {
    if (!near) return;
    const el = box.current!;
    let cancelled = false;
    let task: { cancel: () => void } | null = null;
    let layer: TextLayer | null = null;
    (async () => {
      const page = await doc.getPage(n);
      if (cancelled) return;
      const base = page.getViewport({ scale: 1 });
      const scale = width / base.width;
      const vp = page.getViewport({ scale });
      setH(Math.round(vp.height));
      const dpr = Math.min(window.devicePixelRatio || 1, Math.sqrt(MAX_PIXELS / (vp.width * vp.height)));
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(vp.width * dpr);
      canvas.height = Math.floor(vp.height * dpr);
      canvas.style.width = `${vp.width}px`;
      canvas.style.height = `${vp.height}px`;
      canvas.className = "pdf-canvas";
      const rt = page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
      task = rt;
      try { await rt.promise; } catch { return; }
      if (cancelled) return;
      const text = document.createElement("div");
      text.className = "textLayer";
      el.style.setProperty("--total-scale-factor", String(scale));
      el.replaceChildren(canvas, text);
      layer = new TextLayer({ textContentSource: page.streamTextContent(), container: text, viewport: vp });
      try { await layer.render(); } catch { return; }
      if (cancelled) return;
      textDivs.current = layer.textDivs;
      texts.current = layer.textContentItemsStr;
      mark();
    })();
    return () => {
      cancelled = true;
      task?.cancel();
      layer?.cancel();
      textDivs.current = [];
      texts.current = [];
      el.replaceChildren(); // let the canvas go
    };
  }, [near, doc, n, width]); // `mark` runs by itself below when the highlights change

  useEffect(() => { mark(); }, [mark]);

  const tall = paged ? Math.round(width * ratio) : h; // shown page by page, its own size is known before
  return (
    <div className="pdf-page-wrap" data-page={n} aria-hidden={at?.hidden || undefined}
      style={{ width, height: tall, ...(at && { position: "absolute", left: at.x, top: at.y, visibility: at.hidden ? "hidden" : undefined }) }}>
      <div ref={box} className="pdf-page" style={{ width, height: tall }} />
      {!paged && <span className="pdf-page-n" aria-hidden="true">{n}</span>}
    </div>
  );
}
