/* A note body rendered for reading. [[Links]] go to their page; a link to a note that doesn't exist yet
   creates it; ticking a checkbox changes the line in the file. */
import { useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { FileEmbed } from "./Attachments";
import { ImageEmbed } from "./Images";
import { linkTarget, resolve } from "../../shared/index.ts";
import { sameImage } from "../../shared/images.ts";
import { isLockedName } from "../../shared/private.ts";
import { renderMarkdown, sectionOf } from "../lib/markdown";
import { linkInfoOf } from "../lib/linkinfo";
import { docHref, go } from "../lib/route";
import { openSheet } from "../lib/sheets";
import { findSketch } from "../state/sketches";
import { createNote } from "../state/actions";
import { readFile, useIndex } from "../state/store";

/** `answer`: Claude's text, whose pictures from the web are never loaded. `before`: how many times the note shows a
    picture before this part of it (the editor draws a note's blocks one by one). */
export function Markdown({ body, from, className, answer, before }: { body: string; before?: (target: string) => number; from?: string; className?: string; answer?: boolean }) {
  const ix = useIndex();
  const box = useRef<HTMLDivElement>(null);
  const html = useMemo(() => renderMarkdown(body, {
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
    linkInfo: (url) => linkInfoOf(ix, url),
    answer,
  }), [body, ix, from, answer]);
  // locked files: each embed's place in the HTML gets its card (decrypted on this device only)
  const [files, setFiles] = useState<HTMLElement[]>([]);
  // pictures (components/Images.tsx): each embed's place gets its picture
  const [images, setImages] = useState<HTMLElement[]>([]);
  useLayoutEffect(() => {
    const found = [...(box.current?.querySelectorAll<HTMLElement>("[data-file]") ?? [])];
    setFiles((cur) => (cur.length || found.length ? found : cur));
    const pics = [...(box.current?.querySelectorAll<HTMLElement>("[data-image]") ?? [])];
    setImages((cur) => (cur.length || pics.length ? pics : cur));
  }, [html]);
  if (!body.trim()) return null;

  function onClick(e: MouseEvent<HTMLDivElement>) {
    const el = e.target as HTMLElement;
    if (el instanceof HTMLInputElement && el.classList.contains("task-box")) {
      e.preventDefault(); // a task is ticked in the editor, not here
      return;
    }
    const sk = el.closest<HTMLElement>("[data-sketch]");
    if (sk?.dataset.sketch) { openSheet({ kind: "sketch", path: sk.dataset.sketch, note: from }); return; }
    const a = el.closest("a");
    const create = a?.getAttribute("data-create");
    if (create) {
      e.preventDefault();
      // [[../Ideas]] and the like: a path the vault can hold (a "../Ideas.md" file stopped every sync)
      const t = linkTarget(create, from);
      if (!t) return;
      const name = t.split("/").pop()!;
      go(docHref(createNote({ title: name, folder: t.includes("/") ? t.slice(0, t.lastIndexOf("/")) : undefined })));
    }
  }

  // a picture shown twice: which one this is (those inside an embedded note are that note's)
  const nth = (i: number) => (before?.(images[i].dataset.image!) ?? 0)
    + images.slice(0, i).filter((x) => sameImage(x.dataset.image!, images[i].dataset.image!) && !x.closest(".note-embed")).length;

  return (
    <>
      <div ref={box} className={`prose ${className ?? ""}`} onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />
      {files.map((el, i) => createPortal(
        <FileEmbed path={el.dataset.file!} alt={el.dataset.alt} width={el.dataset.width ? Number(el.dataset.width) : undefined} note={from} />, el, `${i}:${el.dataset.file}`))}
      {images.map((el, i) => createPortal(
        <ImageEmbed target={el.dataset.image!} alt={el.dataset.alt} width={el.dataset.width ? Number(el.dataset.width) : undefined} note={el.closest(".note-embed") ? undefined : from} nth={() => nth(i)} />,
        el, `${i}:${el.dataset.image}:${el.dataset.width ?? ""}:${el.dataset.alt ?? ""}`))}
    </>
  );
}
