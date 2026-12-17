/* Images in a note (PLAN.md §44; src/state/images.ts): the picture an embed becomes in the reading view and in the
   editor (drawn by blocks.ts through Markdown), with its ⋯ (Small / Medium / Full width, Alt text, Replace, Open,
   Remove) when it's in a note, and the full-screen viewer (sheet { kind: "image" }): pinch, double-tap or ⌘+ to
   zoom, Share or save, Copy, Delete, and the alt text under it. */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from "react";
import { baseName, IMAGE_SIZES, imageEmbeds } from "../../shared/images.ts";
import { splitFrontmatter } from "../../shared/vault.ts";
import { readFile, useVault } from "../state/store";
import { confirmAsk } from "../lib/confirm";
import { openSheet } from "../lib/sheets";
import { showToast } from "../lib/toast";
import { pickFiles } from "../state/attachments";
import { copyImage, imageDims, imagePath, removeImageFromNote, replaceImage, saveImageCopy, setImageOpts, useImage } from "../state/images";
import { IconClose, IconCopy, IconDownload, IconImage, IconMore } from "./Icons";
import { Menu } from "./ui";

export interface ImageRef { target: string; alt?: string; width?: number; note?: string }

/** How wide a picture shows: its own width at most (never blown up), and the embed's width when it has one. */
function boxStyle(path: string | undefined, width?: number): CSSProperties {
  const d = path ? imageDims(path) : undefined;
  const max = Math.min(width ?? Infinity, d?.[0] ?? Infinity);
  return { maxWidth: Number.isFinite(max) ? `min(100%, ${max}px)` : "100%", aspectRatio: d ? `${d[0]} / ${d[1]}` : undefined };
}

const sizeOf = (w?: number) => (!w ? "full" : w <= IMAGE_SIZES.small ? "small" : w <= IMAGE_SIZES.medium ? "medium" : "full");

export function imageMenu(r: ImageRef, open: () => void) {
  const { target, note } = r;
  const cur = sizeOf(r.width);
  const size = (label: string, w: number | undefined, key: string) => ({ label: `${cur === key ? "✓ " : ""}${label}`, run: () => { if (note) setImageOpts(note, target, { width: w }); } });
  return [
    { label: "Open", run: open },
    ...(note ? [
      "-" as const,
      size("Small", IMAGE_SIZES.small, "small"),
      size("Medium", IMAGE_SIZES.medium, "medium"),
      size("Full width", undefined, "full"),
      "-" as const,
      { label: r.alt ? "Change the alt text…" : "Alt text…", run: () => openSheet({ kind: "image", target, note, alt: true }) },
      { label: "Replace…", run: async () => { const [f] = await pickFiles("image/*"); if (f) await replaceImage(note, target, f); } },
      { label: "Remove", danger: true, run: () => void removeImageFromNote(note, target) },
    ] : []),
  ];
}

export function ImageEmbed(r: ImageRef) {
  const s = useImage(r.target);
  const path = s.kind === "ready" || s.kind === "error" ? s.path : imagePath(r.target);
  const open = () => openSheet({ kind: "image", target: r.target, note: r.note });
  if (s.kind === "missing") {
    return <span className="img-missing"><IconImage /> <span dir="auto">{r.target}</span> <span className="muted">isn't on this device or in the vault</span></span>;
  }
  if (s.kind === "error") {
    return <span className="img-missing"><IconImage /> <span className="muted" dir="auto">{s.message}</span></span>;
  }
  return (
    <span className={`img-embed${s.kind === "loading" ? " loading" : ""}`} style={boxStyle(path, r.width)}>
      {s.kind === "ready" && (
        <button type="button" className="img-open" onClick={open} aria-label={r.alt ? `${r.alt}: open` : "Picture: open"}>
          <img src={s.url} alt={r.alt ?? ""} decoding="async" />
        </button>
      )}
      {r.note && s.kind === "ready" && <span className="img-more"><Menu label="Picture" icon={<IconMore />} items={imageMenu(r, open)} /></span>}
    </span>
  );
}

/** The picture full screen. */
export function ImageViewer({ target, note, alt: focusAlt, onClose }: { target: string; note?: string; alt?: boolean; onClose: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const s = useImage(target);
  const path = s.kind === "ready" ? s.path : undefined;
  const [zoom, setZoom] = useState(1);
  const anchor = useRef<{ fx: number; fy: number; x: number; y: number } | null>(null);
  useEffect(() => { dlg.current?.showModal(); }, []);
  const embedAlt = useEmbedAlt(note, target);
  const [alt, setAlt] = useState(embedAlt ?? "");
  useEffect(() => { setAlt(embedAlt ?? ""); }, [embedAlt]);
  const saveAlt = () => { if (note && alt.trim() !== (embedAlt ?? "")) setImageOpts(note, target, { alt: alt.trim() || undefined }); };

  // zoom about a point: the same spot of the picture stays under it
  const zoomTo = (z: number, x?: number, y?: number) => {
    const el = box.current;
    const nz = Math.min(6, Math.max(1, z));
    if (!el) { setZoom(nz); return; }
    const r = el.getBoundingClientRect();
    const px = (x ?? r.left + r.width / 2) - r.left, py = (y ?? r.top + r.height / 2) - r.top;
    anchor.current = { fx: (el.scrollLeft + px) / (el.scrollWidth || 1), fy: (el.scrollTop + py) / (el.scrollHeight || 1), x: px, y: py };
    setZoom(nz);
  };
  useLayoutEffect(() => {
    const el = box.current, a = anchor.current;
    if (!el || !a) return;
    el.scrollLeft = a.fx * el.scrollWidth - a.x;
    el.scrollTop = a.fy * el.scrollHeight - a.y;
    anchor.current = null;
  }, [zoom]);

  // two fingers pinch; the Mac's trackpad pinch is a ctrl wheel
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; z: number } | null>(null);
  const dist = () => { const [a, b] = [...pts.current.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const down = (e: RPointerEvent) => {
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.current.size === 2) pinch.current = { d: dist(), z: zoom };
  };
  const move = (e: RPointerEvent) => {
    if (!pts.current.has(e.pointerId)) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pts.current.size === 2) {
      const [a, b] = [...pts.current.values()];
      zoomTo(pinch.current.z * (dist() / pinch.current.d), (a.x + b.x) / 2, (a.y + b.y) / 2);
    }
  };
  const up = (e: RPointerEvent) => { pts.current.delete(e.pointerId); if (pts.current.size < 2) pinch.current = null; };
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => { if (!e.ctrlKey) return; e.preventDefault(); zoomTo(zoom * Math.exp(-e.deltaY / 100), e.clientX, e.clientY); };
    const stop = (e: Event) => e.preventDefault(); // Safari's own page zoom
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("gesturestart", stop);
    return () => { el.removeEventListener("wheel", wheel); el.removeEventListener("gesturestart", stop); };
  });

  const remove = async () => {
    if (!note) return;
    if (!(await confirmAsk({ title: "Remove this picture?", body: "It's taken out of this note (and deleted from the vault when no other note shows it). You can undo for a few seconds after.", ok: "Remove" }))) return;
    dlg.current?.close();
    void removeImageFromNote(note, target);
  };
  const keys = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).tagName === "INPUT") return;
    if ((e.metaKey || e.ctrlKey) && (e.key === "=" || e.key === "+")) { e.preventDefault(); zoomTo(zoom * 1.5); }
    else if ((e.metaKey || e.ctrlKey) && e.key === "-") { e.preventDefault(); zoomTo(zoom / 1.5); }
    else if ((e.metaKey || e.ctrlKey) && e.key === "0") { e.preventDefault(); zoomTo(1); }
  };
  return (
    <dialog ref={dlg} className="cook-dlg img-dlg" aria-label={embedAlt || "Picture"} onClose={() => { saveAlt(); onClose(); }} onKeyDown={keys}>
      <header className="cook-bar">
        <button type="button" className="icon-btn" onClick={() => dlg.current?.close()} aria-label="Close"><IconClose /></button>
        <h2 className="cook-title" dir="auto">{embedAlt || "Picture"}</h2>
        {path && <button type="button" className="icon-btn subtle" onClick={async () => showToast((await copyImage(path)) ? "Copied the picture" : "Couldn't copy it here")} aria-label="Copy" title="Copy"><IconCopy /></button>}
        {path && <button type="button" className="icon-btn subtle" onClick={() => void saveImageCopy(path)} aria-label="Share or save a copy" title="Share or save a copy"><IconDownload /></button>}
        {note && path && <Menu label="Picture" icon={<IconMore />} items={[{ label: "Remove from the note", danger: true, run: remove }]} />}
      </header>
      <div
        ref={box}
        className={`img-view${zoom > 1 ? " zoomed" : ""}`}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onDoubleClick={(e) => zoomTo(zoom > 1 ? 1 : 2.5, e.clientX, e.clientY)}
      >
        {s.kind === "loading" && <p className="muted">Opening…</p>}
        {s.kind === "missing" && <p className="muted">This picture isn't on this device or in the vault.</p>}
        {s.kind === "error" && <p>{s.message}</p>}
        {s.kind === "ready" && <img src={s.url} alt={embedAlt ?? ""} draggable={false} style={zoom > 1 ? { width: `${zoom * 100}%`, maxWidth: "none", maxHeight: "none" } : undefined} />}
      </div>
      {note && s.kind === "ready" && (
        <form className="img-alt" onSubmit={(e) => { e.preventDefault(); saveAlt(); (document.activeElement as HTMLElement)?.blur(); }}>
          <input
            className="text-input" dir="auto" value={alt} placeholder="Describe the picture (alt text, found by search)" aria-label="Alt text"
            autoFocus={focusAlt} onChange={(e) => setAlt(e.target.value)} onBlur={saveAlt}
          />
        </form>
      )}
    </dialog>
  );
}

/** The alt text the note's embed of this picture has now (follows the vault, so it's current after a change). */
function useEmbedAlt(note: string | undefined, target: string): string | undefined {
  useVault();
  if (!note) return undefined;
  const c = readFile(note);
  if (c == null) return undefined;
  const t = baseName(target).toLowerCase();
  return imageEmbeds(splitFrontmatter(c).body).find((e) => baseName(e.target).toLowerCase() === t)?.alt;
}
