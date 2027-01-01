/* Locked files in a note (PLAN.md §25; src/state/attachments.ts): the card an embed becomes in the reading
   view (a picture shows itself; a PDF, text or other file is a row), and the full-screen viewer for pictures
   and text (sheet { kind: "file", path, note }). PDFs open in the PDF reader. Nothing here is kept readable:
   the decrypted bytes live in memory while the app is open. */
import { useEffect, useRef, useState } from "react";
import { notesLocked } from "../lib/notelock";
import { openSheet } from "../lib/sheets";
import { confirmAsk } from "../lib/confirm";
import { mb } from "../lib/format";
import { fileKind, removeAttachment, saveCopy, useAttachment, type Opened } from "../state/attachments";
import { showToast } from "../lib/toast";
import { bookPageFor } from "../state/epubs";
import { IconBook, IconClose, IconDownload, IconFile, IconLock, IconMore, IconPdf } from "./Icons";
import { Menu } from "./ui";

/** An EPUB in a note opens in the EPUB reader from its book page: the Library's book that has it, else one made now
    (so its place and highlights are kept like any book's). */
async function openEpubFile(f: Opened) {
  try {
    const { page, added } = await bookPageFor(new File([f.blob], f.meta.name, { type: f.meta.type }));
    if (added) showToast("Added to the Library, to keep your place and highlights");
    openSheet({ kind: "epub", path: page });
  } catch (e) {
    showToast((e as Error).message || "Couldn't open the EPUB");
  }
}

function openFile(f: Opened, path: string, note?: string) {
  const k = fileKind(f.meta);
  if (k === "epub") void openEpubFile(f);
  else if (k === "pdf") openSheet({ kind: "pdf", path: note ?? "", file: path });
  else if (k === "image" || k === "text") openSheet({ kind: "file", path, note });
  else saveCopy(f);
}

const kindLabel = (f: Opened) => {
  const k = fileKind(f.meta);
  const ext = /\.([a-z0-9]{1,6})$/i.exec(f.meta.name)?.[1]?.toUpperCase();
  return k === "pdf" ? "PDF" : k === "epub" ? "EPUB" : k === "image" ? "Picture" : k === "text" ? "Text" : ext ?? "File";
};

/** `alt` and `width`: a picture's, from before its note was locked. */
export function FileEmbed({ path, note, alt, width }: { path: string; note?: string; alt?: string; width?: number }) {
  const s = useAttachment(path);
  const remove = async () => {
    const name = s.kind === "ready" ? `“${s.file.meta.name}”` : "this file";
    if (await confirmAsk({ title: `Remove ${name}?`, body: "It's taken out of this note and deleted from the vault. You can undo for a few seconds after.", ok: "Remove" })) void removeAttachment(path, note);
  };
  if (s.kind === "loading") {
    return <span className="file-card loading"><span className="file-ic"><IconLock /></span><span className="file-text"><span className="file-name muted">Opening a locked file…</span></span></span>;
  }
  if (s.kind === "error") {
    return (
      <span className="file-card locked">
        <span className="file-ic"><IconLock /></span>
        <span className="file-text">
          <span className="file-name">Locked file</span>
          <span className="file-sub muted">{s.message}</span>
        </span>
        {(s.reason === "nopass" || s.reason === "wrong") && <button type="button" className="btn sm" onClick={() => openSheet({ kind: "private" })}>{notesLocked() ? "Open" : "Passphrase"}</button>}
        {note && (s.reason === "missing" || s.reason === "damaged") && <Menu label="File" icon={<IconMore />} items={[{ label: "Remove", danger: true, run: remove }]} />}
      </span>
    );
  }
  const f = s.file;
  const items = [
    { label: "Open", run: () => openFile(f, path, note) },
    { label: matchMedia("(pointer: coarse)").matches ? "Share or save a copy" : "Download a copy", run: () => saveCopy(f) },
    note ? { label: "Remove", danger: true, run: remove } : null,
  ];
  if (fileKind(f.meta) === "image") {
    return (
      <span className="file-pic" style={width ? { maxWidth: `min(100%, ${width}px)` } : undefined}>
        <button type="button" className="file-pic-btn" onClick={() => openFile(f, path, note)} aria-label={`${alt ?? f.meta.name}: open`}>
          <img src={f.url} alt={alt ?? f.meta.name} />
        </button>
        <span className="file-pic-foot">
          <span className="file-ic small"><IconLock /></span>
          <span className="file-name small" dir="auto">{f.meta.name}</span>
          <Menu label="File" icon={<IconMore />} items={items} />
        </span>
      </span>
    );
  }
  return (
    <span className="file-card">
      <button type="button" className="file-open" onClick={() => openFile(f, path, note)}>
        <span className="file-ic">{fileKind(f.meta) === "pdf" ? <IconPdf /> : fileKind(f.meta) === "epub" ? <IconBook /> : <IconFile />}</span>
        <span className="file-text">
          <span className="file-name" dir="auto">{fileKind(f.meta) === "epub" ? f.meta.name.replace(/\.zip$/i, "") : f.meta.name}</span>
          <span className="file-sub muted"><IconLock width={13} height={13} /> {kindLabel(f)} · {mb(f.meta.size)}</span>
        </span>
      </button>
      <Menu label="File" icon={<IconMore />} items={items} />
    </span>
  );
}

/** A picture or a text file, full screen. */
export function FileViewer({ path, note, onClose }: { path: string; note?: string; onClose: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const s = useAttachment(path);
  const [text, setText] = useState<string | null>(null);
  useEffect(() => { dlg.current?.showModal(); }, []);
  const f = s.kind === "ready" ? s.file : null;
  const kind = f ? fileKind(f.meta) : null;
  useEffect(() => {
    if (!f || kind !== "text") return;
    let alive = true;
    void f.blob.arrayBuffer().then((b) => { if (alive) setText(new TextDecoder().decode(b)); });
    return () => { alive = false; };
  }, [f, kind]);
  return (
    <dialog ref={dlg} className="cook-dlg file-dlg" aria-label={f ? f.meta.name : "A locked file"} onClose={onClose}>
      <header className="cook-bar">
        <button type="button" className="icon-btn" onClick={() => dlg.current?.close()} aria-label="Close"><IconClose /></button>
        <h2 className="cook-title" dir="auto">{f?.meta.name ?? "Locked file"}</h2>
        {f && <button type="button" className="icon-btn subtle" onClick={() => saveCopy(f)} aria-label="Save a copy" title="Save a copy"><IconDownload /></button>}
        {f && note && (
          <Menu label="File" icon={<IconMore />} items={[{
            label: "Remove", danger: true,
            run: async () => {
              if (await confirmAsk({ title: `Remove “${f.meta.name}”?`, body: "It's taken out of this note and deleted from the vault. You can undo for a few seconds after.", ok: "Remove" })) {
                dlg.current?.close();
                void removeAttachment(path, note);
              }
            },
          }]} />
        )}
      </header>
      <div className="file-view">
        {s.kind === "loading" && <p className="muted">Opening…</p>}
        {s.kind === "error" && <p>{s.message}</p>}
        {f && kind === "image" && <img src={f.url} alt={f.meta.name} />}
        {f && kind === "text" && (text == null ? <p className="muted">Opening…</p> : <pre className="file-textview" dir="auto">{text}</pre>)}
      </div>
    </dialog>
  );
}
