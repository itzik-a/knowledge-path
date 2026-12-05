/* Small shared UI pieces. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { parseAmount, inputValue, SYMBOL } from "../lib/money";
import type { Currency } from "../types";
import { IconChevronDown, IconMinus, IconPlus } from "./Icons";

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

/** A number with − and + buttons. `editable`: the number is also a box to type any value in (kept within
    min / max when the box is left); without min or max it has no limit that way. */
export function Stepper({ value, onChange, min = -Infinity, max = Infinity, step, label, unit, format, editable }: {
  value: number; onChange: (v: number) => void; min?: number; max?: number; step: number; label: string; unit?: string; format?: (v: number) => string; editable?: boolean;
}) {
  const round = (v: number) => Math.round(v * 1000) / 1000;
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  const [text, setText] = useState<string | null>(null); // what's typed, while the box has focus
  const shown = format ? format(value) : String(value);
  const read = (raw: string) => { const c = raw.replace(/[−–]/g, "-").replace(/[^\d.\-]/g, ""); const n = Number(c); return /\d/.test(c) && Number.isFinite(n) ? n : NaN; };
  return (
    <div className="stepper">
      <span className="stepper-label">{label}</span>
      <div className="stepper-ctl">
        <button type="button" aria-label={`Lower ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(round(clamp(value - step)))}><IconMinus /></button>
        {editable ? (
          <span className="stepper-value">
            <input
              className="stepper-input" aria-label={label} autoComplete="off" enterKeyHint="done"
              inputMode={min < 0 ? "text" : "decimal"}
              value={text ?? shown} style={{ width: `${Math.max(3, (text ?? shown).length) + 1}ch` }}
              onFocus={(e) => { setText(inputValue(value)); const el = e.currentTarget; requestAnimationFrame(() => { if (document.activeElement === el) el.select(); }); }}
              onChange={(e) => { setText(e.target.value); const n = read(e.target.value); if (!Number.isNaN(n) && n >= min && n <= max) onChange(n); }}
              onBlur={() => { const n = read(text ?? ""); if (!Number.isNaN(n)) onChange(round(clamp(n))); setText(null); }}
              onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
            />
            {unit && <span className="unit">{unit}</span>}
          </span>
        ) : (
          <span className="stepper-value" aria-live="polite"><b className="num-static">{shown}</b>{unit && <span className="unit">{unit}</span>}</span>
        )}
        <button type="button" aria-label={`Raise ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(round(clamp(value + step)))}><IconPlus /></button>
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

/** An amount box: decimal keypad on phones, keeps what's typed as text so "12." isn't eaten. */
export function AmountInput({ value, onChange, currency, id, autoFocus, invalid, placeholder = "0" }: {
  value: number | undefined; onChange: (v: number) => void; currency?: Currency; id?: string; autoFocus?: boolean; invalid?: boolean; placeholder?: string;
}) {
  const [text, setText] = useState(() => inputValue(value));
  const last = useRef(value);
  useEffect(() => {
    if (value !== last.current) { last.current = value; if (parseAmount(text) !== value) setText(inputValue(value)); }
  }, [value, text]);
  return (
    <div className={`amount-box${invalid ? " invalid" : ""}`}>
      {currency && <span className="amount-sym" aria-hidden="true">{SYMBOL[currency]}</span>}
      <input
        id={id} className="text-input amount-input" inputMode="decimal" autoComplete="off" data-autofocus={autoFocus || undefined}
        placeholder={placeholder} value={text} aria-invalid={invalid || undefined}
        onChange={(e) => { setText(e.target.value); const n = parseAmount(e.target.value); last.current = n; onChange(n); }}
      />
    </div>
  );
}

/** A percent box with a % sign (accepts decimals). */
export function PercentInput({ value, onChange, id }: { value: number; onChange: (v: number) => void; id?: string }) {
  const [text, setText] = useState(() => inputValue(value));
  return (
    <div className="amount-box pct">
      <input id={id} className="text-input amount-input" inputMode="decimal" autoComplete="off" value={text}
        onChange={(e) => { setText(e.target.value); const n = parseAmount(e.target.value); onChange(Number.isNaN(n) ? 0 : n); }} />
      <span className="amount-sym after" aria-hidden="true">%</span>
    </div>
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

/** A modal sheet (bottom sheet on phones, centred dialog on wider screens). */
export function Sheet({ title, onClose, children, actions, wide }: { title: string; onClose: () => void; children: ReactNode; actions?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  // Tapping the dimmed backdrop closes the sheet. The dialog element is also the target of a click on its own
  // scrollbar, on a gap in the sheet, or of a text selection that ends outside a field, so a close needs both the
  // press and the release outside the sheet's box (the backdrop is everything around it).
  const downOnBackdrop = useRef(false);
  const onBackdrop = (e: { target: EventTarget; clientX: number; clientY: number }) => {
    const d = ref.current;
    if (!d || e.target !== d) return false;
    const r = d.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    // Focus the field marked data-autofocus, else nothing (rather than a ring on the Done button).
    const af = d?.querySelector<HTMLElement>("[data-autofocus]");
    if (af) af.focus(); else (document.activeElement as HTMLElement | null)?.blur();
    document.documentElement.classList.add("sheet-open");
    return () => document.documentElement.classList.remove("sheet-open");
  }, []);
  return (
    <dialog ref={ref} className={`dlg${wide ? " wide" : ""}`} aria-labelledby="sheet-title" onClose={onClose}
      onPointerDown={(e) => { downOnBackdrop.current = onBackdrop(e); }}
      onClick={(e) => { if (downOnBackdrop.current && onBackdrop(e)) ref.current?.close(); downOnBackdrop.current = false; }}>
      <div className="dlg-body">
        <div className="dlg-grip" aria-hidden="true" />
        <div className="card-head">
          <h2 id="sheet-title">{title}</h2>
          {actions ?? <button type="button" className="btn ghost sm" onClick={() => ref.current?.close()}>Done</button>}
        </div>
        {children}
      </div>
    </dialog>
  );
}

/** Close the sheet this element is in (lets the dialog's own close animation and onClose run). */
export const closeSheet = (el: HTMLElement | null) => el?.closest("dialog")?.close();
