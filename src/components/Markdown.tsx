/* A note body rendered for reading. [[Links]] go to their page; a link to a note that doesn't exist yet
   creates it; ticking a checkbox changes the line in the file. */
import { useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { FileEmbed } from "./Attachments";
import { cardsForReading } from "../../shared/cards.ts";
import { applyFolds, foldClick } from "../lib/fold";
import { resolve } from "../../shared/index.ts";
import { isLockedName } from "../../shared/private.ts";
import { renderMarkdown, sectionOf } from "../lib/markdown";
import { docHref, go } from "../lib/route";
import { openSheet } from "../lib/sheets";
import { findSketch } from "../state/sketches";
import { createNote } from "../state/actions";
import { readFile, useIndex } from "../state/store";

/** `fold`: the page's key for folding its sections by their headings (src/lib/fold.ts); a page's own body passes its path. */
export function Markdown({ body, from, onToggle, className, empty, fold }: { body: string; from?: string; onToggle?: (line: number) => void; className?: string; empty?: string; fold?: string }) {
  const ix = useIndex();
  const box = useRef<HTMLDivElement>(null);
  const html = useMemo(() => renderMarkdown(fold ? cardsForReading(body) : body, {
    resolve: (t) => resolve(ix, t, from),
    title: (p) => { const d = ix.docs.get(p); return d && isLockedName(d.name) ? d.title : undefined; },
    sketch: (t) => { const p = findSketch(t); const svg = p ? readFile(p) : undefined; return p && svg != null ? { path: p, svg } : undefined; },
    embed: (t, heading) => {
      const p = resolve(ix, t, from);
      const d = p ? ix.docs.get(p) : undefined;
      if (!d || d.sealed || d.kind === "hub") return undefined;
      const text = heading ? sectionOf(d.body, heading) : d.body;
      return text == null ? undefined : { path: d.path, title: d.title, body: text };
    },
    self: from,
    lines: !!fold,
  }), [body, ix, from, fold]);
  useLayoutEffect(() => { if (fold) applyFolds(box.current, fold); }, [html, fold]);
  // locked files: each embed's place in the HTML gets its card (decrypted on this device only)
  const [files, setFiles] = useState<HTMLElement[]>([]);
  useLayoutEffect(() => {
    const found = [...(box.current?.querySelectorAll<HTMLElement>("[data-file]") ?? [])];
    setFiles((cur) => (cur.length || found.length ? found : cur));
  }, [html]);
  if (!body.trim()) return empty ? <p className="muted small">{empty}</p> : null;

  function onClick(e: MouseEvent<HTMLDivElement>) {
    const el = e.target as HTMLElement;
    if (fold && box.current && foldClick(box.current, fold, el)) return;
    if (el instanceof HTMLInputElement && el.classList.contains("task-box")) {
      if (!onToggle) { e.preventDefault(); return; }
      onToggle(Number(el.dataset.line));
      return;
    }
    const sk = el.closest<HTMLElement>("[data-sketch]");
    if (sk?.dataset.sketch) { openSheet({ kind: "sketch", path: sk.dataset.sketch, note: from }); return; }
    const a = el.closest("a");
    const create = a?.getAttribute("data-create");
    if (create) {
      e.preventDefault();
      const name = create.split("/").pop()!;
      go(docHref(createNote({ title: name, folder: create.includes("/") ? create.slice(0, create.lastIndexOf("/")) : undefined })));
    }
  }

  return (
    <>
      <div ref={box} data-fold={fold} className={`prose ${className ?? ""}`} onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />
      {files.map((el, i) => createPortal(<FileEmbed path={el.dataset.file!} note={from} />, el, `${i}:${el.dataset.file}`))}
    </>
  );
}
