
/* Small shared UI pieces. */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { IconCheck, IconChevronDown, IconMinus, IconPlus } from "./Icons";
import { backdropClose, swallowClick } from "../lib/backdrop";
import { watchSheet, type SheetWatch, type Unsaved } from "../lib/unsaved";

/** State kept in sessionStorage, so a filter survives switching tabs but not closing the app. */
export function useSessionState<T>(key: string, initial: T) {
  const [v, setV] = useState<T>(() => {
    try { const raw = sessionStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : initial; } catch { return initial; }
  });
  useEffect(() => { try { sessionStorage.setItem(key, JSON.stringify(v)); } catch { /* ignore */ } }, [key, v]);
  return [v, setV] as const;
}

/** State kept in localStorage (this device only, not synced). */
export function useLocalState<T>(key: string, initial: T) {
  const [v, setV] = useState<T>(() => {
    try { const raw = localStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : initial; } catch { return initial; }
  });
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* ignore */ } }, [key, v]);
  return [v, setV] as const;
}

export function useMedia(q: string) {
  const [on, setOn] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const f = () => setOn(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, [q]);
  return on;
}

export function Seg<T extends string | number>({ value, options, onChange, label, className }: { value: T; options: { id: T; label: ReactNode }[]; onChange: (v: T) => void; label: string; className?: string }) {
  return (
    <div className={`seg ${className ?? ""}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.id)} type="button" aria-pressed={value === o.id} onClick={() => onChange(o.id)}>{o.label}</button>
      ))}
    </div>
  );
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className="switch" onClick={() => onChange(!on)}>
      <span />
    </button>
  );
}

export function Stepper({ value, onChange, min, max, step, label, unit, format }: { value: number; onChange: (v: number) => void; min: number; max: number; step: number; label: string; unit?: string; format?: (v: number) => string }) {
  const round = (v: number) => Math.round(v * 1000) / 1000;
  return (
    <div className="stepper" data-value={value}>
      <span className="stepper-label">{label}</span>
      <div className="stepper-ctl">
        <button type="button" aria-label={`Lower ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(round(Math.max(min, value - step)))}><IconMinus /></button>
        <span className="stepper-value" aria-live="polite"><b className="num-static">{format ? format(value) : value}</b>{unit && <span className="unit">{unit}</span>}</span>
        <button type="button" aria-label={`Raise ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(round(Math.min(max, value + step)))}><IconPlus /></button>
      </div>
    </div>
  );
}

/** A labelled field. */
export function Field({ label, hint, children, id }: { label: string; hint?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <label className="field" htmlFor={id}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="muted small">{hint}</span>}
    </label>
  );
}

export function Select<T extends string>({ value, onChange, options, id, label }: { value: T; onChange: (v: T) => void; options: { id: T; label: string }[]; id?: string; label?: string }) {
  return (
    <span className="select-box">
      <select id={id} aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
      <IconChevronDown />
    </span>
  );
}

/** The longer explanation of a setting, folded: privacy, cost and how it works (settings pages). */
export function How({ children, label = "How it works" }: { children: ReactNode; label?: string }) {
  return (
    <details className="how">
      <summary>{label}</summary>
      <div className="how-body muted small">{children}</div>
    </details>
  );
}

/** A modal sheet (bottom sheet on phones, centred dialog on wider screens). A form in it marked `data-unsaved` is never
    lost by closing: Done becomes Cancel and Save, and leaving any other way asks (src/lib/unsaved.ts). */
export function Sheet({ title, onClose, children, actions, wide }: { title: string; onClose: () => void; children: ReactNode; actions?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const watch = useRef<SheetWatch | null>(null);
  const [unsaved, setUnsaved] = useState<Unsaved | null>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    // Focus the field marked data-autofocus, else nothing (rather than a ring on the Done button).
    const af = d.querySelector<HTMLElement>("[data-autofocus]");
    if (af) af.focus(); else (document.activeElement as HTMLElement | null)?.blur();
    // a box with text in it already (a draft that was kept): I go on after it, not in front of it
    if (af?.tagName === "TEXTAREA") { const t = af as HTMLTextAreaElement; t.setSelectionRange(t.value.length, t.value.length); }
    document.documentElement.classList.add("sheet-open");
    const w = (watch.current = watchSheet(d, setUnsaved));
    return () => { w.stop(); document.documentElement.classList.remove("sheet-open"); };
  }, []);
  const leave = () => { void (watch.current?.leave() ?? Promise.resolve(true)).then((yes) => { if (yes) ref.current?.close(); }); };
  return (
    <dialog ref={ref} className={`dlg${wide ? " wide" : ""}`} aria-labelledby="sheet-title" onClose={onClose} {...backdropClose(ref, leave)}
      // Esc: from the key itself, since the browser may close a dialog on a second Esc whatever `cancel` is told
      onKeyDown={(e) => { if (e.key === "Escape" && !e.defaultPrevented && !e.nativeEvent.isComposing && watch.current?.now()) { e.preventDefault(); leave(); } }}
      // (a file picker's own `cancel` bubbles up here too)
      onCancel={(e) => { if (e.target === e.currentTarget && watch.current?.now()) { e.preventDefault(); leave(); } }}>
      <div className="dlg-body">
        <div className="dlg-grip" aria-hidden="true" />
        <div className="card-head">
          <h2 id="sheet-title">{title}</h2>
          {actions ?? (unsaved === "save" ? (
            <span className="sheet-acts">
              <button type="button" className="btn ghost sm" onClick={leave}>Cancel</button>
              <button type="button" className="btn primary sm" onClick={() => watch.current?.save()}>Save</button>
            </span>
          ) : <button type="button" className="btn ghost sm" onClick={leave}>Done</button>)}
        </div>
        {children}
      </div>
    </dialog>
  );
}

/** Close the sheet this element is in (lets the dialog's own close animation and onClose run). */
export const closeSheet = (el: HTMLElement | null) => el?.closest("dialog")?.close();

export type MenuItem = { label: string; run: () => void; danger?: boolean; checked?: boolean; icon?: ReactNode; note?: ReactNode };
/** The element where it is, or on the page (document.body) when `lift`. */
const portalIf = (lift: boolean, el: ReactNode) => (lift ? createPortal(el, document.body) : el);

/** Bars that float over the page at the bottom, which an open menu stays above. */
const FLOATING_BARS = ".fmt-bar, .tabbar";
/** Bars stuck at the top of the page (the phone's top bar, a note's head), which an open menu stays below. */
const TOP_BARS = ".topbar, .note-top";

/** A small ⋯ menu. Items close it when chosen; "-" separates groups (dropped at the ends and where a group is empty),
    `checked` puts a tick before an item, `icon` an icon. A menu inside a note's editor (a file card's ⋯) opens on
    the page itself (a portal, `position: fixed`): CodeMirror's scroller is a stacking context (`z-index: 0`), so the
    list drawn there went under the note's sticky head and the format bar whatever its own z-index. */

export function Menu({ label, items, up, icon, className, text, start, lift: onPage, button }: {
  label: string; items: (MenuItem | "-" | false | null | undefined)[]; up?: boolean; icon?: ReactNode; className?: string;
  /** a text button ("Newest first ▾", PLAN.md §35's filter menus) in place of the icon */
  text?: ReactNode;
  /** open from the button's start edge (a menu at the left of a row) */
  start?: boolean;
  /** the list on the page itself (as in the editor): the button is in something that clips it */
  lift?: boolean;
  /** a button of the caller's own look */
  button?: { className: string; face: ReactNode };
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  // the list fits on screen: opened upward when there's no room below and more above, and scrolling when neither has
  // room for it all
  const [flip, setFlip] = useState<{ up: boolean; max?: number; fixed?: CSSProperties } | null>(null);
  // inside a note's editor and not in a sheet: the list goes on the page (see above)
  const [lifted, setLifted] = useState(false);
  useLayoutEffect(() => {
    if (!open) { setFlip(null); setLifted(false); return; }
    const btn = ref.current;
    if (!btn) return;
    const lift = (onPage || !!btn.closest(".cm-editor")) && !btn.closest("dialog");
    if (lift !== lifted) { setLifted(lift); return; } // measured again once the list is where it will be
    const el = list.current;
    if (!el) return;
    const place = () => {
      const b = btn.getBoundingClientRect();
      const vh = window.visualViewport?.height ?? window.innerHeight;
      const vw = document.documentElement.clientWidth;
      // a bar floating over the page below the button (the note's format bar, the tab bar) is where the room ends:
      // the list would open under it. The editor's lifted list is drawn over those bars, so only the window ends it.
      let floor = vh;
      if (!lift || onPage) {
        for (const bar of document.querySelectorAll<HTMLElement>(FLOATING_BARS)) {
          if (bar.contains(btn)) continue;
          const r = bar.getBoundingClientRect();
          if (r.height && r.top > b.bottom && r.top < floor && r.right > b.left - 240 && r.left < b.right + 240) floor = r.top;
        }
      }
      // and a bar stuck at the top above the button is where the room above ends
      let ceil = 0;
      for (const bar of document.querySelectorAll<HTMLElement>(TOP_BARS)) {
        if (bar.contains(btn)) continue;
        const r = bar.getBoundingClientRect();
        if (r.height && r.bottom <= b.top && r.bottom > ceil && getComputedStyle(bar).position !== "static") ceil = r.bottom;
      }
      const below = floor - b.bottom - 12, above = b.top - ceil - 12;
      const h = el.scrollHeight;
      const goUp = up ? !(h > above && below > above) : h > below && above > below;
      const room = goUp ? above : below;
      let fixed: CSSProperties | undefined;
      if (lift) {
        const w = el.offsetWidth;
        const left = start ? Math.min(b.left, vw - w - 8) : Math.max(8, b.right - w);
        fixed = goUp ? { position: "fixed", left, top: "auto", right: "auto", bottom: vh - b.top + 4, zIndex: 30 }
          : { position: "fixed", left, top: b.bottom + 4, right: "auto", bottom: "auto", zIndex: 30 };
      }
      setFlip({ up: goUp, max: h > room ? Math.max(120, room) : undefined, fixed });
    };
    place();
    if (!lift) return;
    // a lifted list follows its button when the page scrolls or the window changes
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => { window.removeEventListener("scroll", place, true); window.removeEventListener("resize", place); };
  }, [open, up, start, lifted, onPage]);
  useEffect(() => {
    if (!open) return;
    const off = (e: Event) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !list.current?.contains(t)) { setOpen(false); swallowClick(); }
    };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", off);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", off); document.removeEventListener("keydown", esc); };
  }, [open]);
  const shown: (MenuItem | "-")[] = [];
  for (const it of items) {
    if (!it) continue;
    if (it === "-") { if (shown.length && shown[shown.length - 1] !== "-") shown.push(it); }
    else shown.push(it);
  }
  if (shown[shown.length - 1] === "-") shown.pop();
  const marks = shown.some((x) => x !== "-" && (x.checked != null || x.icon));
  return (
    <div className={`menu${className ? ` ${className}` : ""}`} ref={ref}>
      {button
        ? <button type="button" className={button.className} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{button.face}</button>
        : text != null
        ? <button type="button" className="menu-pick" title={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}><span className="clamp1">{text}</span><IconChevronDown width={14} height={14} /></button>
        : <button type="button" className="icon-btn subtle" aria-label={label} title={label} aria-expanded={open} onClick={() => setOpen((o) => !o)}>{icon}</button>}
      {open && portalIf(lifted,
        <div ref={list} className={`menu-list${(flip ? flip.up : up) ? " up" : ""}${start ? " start" : ""}${marks ? " has-marks" : ""}${lifted ? " lifted" : ""}`} role="menu"
          style={{ ...flip?.fixed, ...(lifted && !flip?.fixed ? { visibility: "hidden" } : null), ...(flip?.max ? { maxHeight: flip.max, overflowY: "auto", overscrollBehavior: "contain" } : null) }}>
          {shown.map((it, i) => it === "-"
            ? <hr key={`sep${i}`} role="separator" />
            : (
              <button key={it.label} type="button" role={it.checked != null ? "menuitemcheckbox" : "menuitem"} aria-checked={it.checked ?? undefined}
                className={it.danger ? "danger" : undefined} onClick={() => { setOpen(false); it.run(); }}>
                {marks && <span className="menu-mark" aria-hidden="true">{it.checked ? <IconCheck width={15} height={15} /> : it.icon}</span>}
                {it.label}
                {it.note != null && <span className="menu-note">{it.note}</span>}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
