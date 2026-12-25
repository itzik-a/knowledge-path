/* A quick expense (PLAN.md §28), in ⌘K and the Mac app's launcher: the amount and currency, what it was for, the day,
   and the category (guessed from earlier expenses and keywords; ↑ ↓ change it). Finance's PIN first when it's locked.
   ↩ adds, ⌘Z undoes, Esc goes back. No store here: the launcher window has none, so everything goes through `host`
   (src/finance/quick.ts in the window that has Finance). */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { guessCategory, type ExpenseQuery } from "../../shared/expense.ts";
import type { LaunchResult } from "../../shared/launch.ts";
import type { QuickExpense, QuickState } from "../finance/quick";
import { IconBack } from "./Icons";

export interface ExpenseHost {
  state: () => Promise<QuickState>;
  unlock: (pin: string) => Promise<{ ok: boolean; text?: string; state?: QuickState }>;
  add: (e: QuickExpense) => Promise<LaunchResult>;
  undo: () => Promise<boolean>;
  openFinance: () => void;
}

interface Msg { text: string; undo?: boolean; error?: boolean }

const dateStr = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
function dayOf(offset: number): { date: string; label: string } {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const label = offset === 0 ? "Today" : offset === -1 ? "Yesterday" : d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  return { date: dateStr(d), label };
}

export function ExpenseView({ start, host, onBack, onDone, onTyped, shown }: {
  start: ExpenseQuery; host: ExpenseHost; onBack: () => void;
  /** whether I changed something and it isn't added yet, for the launcher to keep it when it's put away */
  onTyped?: (yes: boolean) => void;
  /** goes up each time it's shown again */
  shown?: number;
  /** after adding or undoing: how long to keep the message up (the launcher closes then) */
  onDone?: (ms: number) => void;
}) {
  const [st, setSt] = useState<QuickState | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [pin, setPin] = useState("");
  const [pinErr, setPinErr] = useState("");
  const [amount, setAmount] = useState(String(start.amount));
  const [currency, setCurrency] = useState<"ILS" | "USD">(start.currency);
  const [note, setNote] = useState(start.note);
  const [day, setDay] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg | null>(null);
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(false);
  const adding = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const pinRef = useRef<HTMLInputElement>(null);
  const noteRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    host.state().then(setSt, (e: unknown) => setLoadErr(e instanceof Error ? e.message : "Finance didn't answer"));
    setPin(""); // (Finance may have locked itself meanwhile)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);
  const mine = !added && (amount !== String(start.amount) || currency !== start.currency || note !== start.note || day !== 0 || picked != null);
  useEffect(() => { onTyped?.(mine); return () => onTyped?.(false); }, [mine]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (st?.lock === "locked") pinRef.current?.focus();
    else if (st?.lock === "open") noteRef.current?.focus();
    else root.current?.focus();
  }, [st?.lock]);

  const cats = useMemo(() => st?.categories ?? [], [st]);
  const guess = useMemo(() => guessCategory(note, cats, st?.past ?? []), [note, cats, st]);
  const cat = picked && cats.some((c) => c.id === picked) ? picked : guess;
  const d = dayOf(day);
  const n = Number(amount.replace(/,/g, ""));

  async function submitPin(p: string) {
    if (busy || !p) return;
    setBusy(true);
    const r = await host.unlock(p);
    setBusy(false);
    if (r.ok && r.state) { setPinErr(""); setPin(""); setSt(r.state); }
    else { setPinErr(r.text ?? "Wrong PIN"); setPin(""); pinRef.current?.focus(); }
  }

  async function add() {
    // once added, ↩ again does nothing (the Add button is gone too) until it's undone
    if (busy || adding.current || added || st?.lock !== "open" || !cat) return;
    if (!(n > 0)) { setMsg({ text: "The amount should be more than 0", error: true }); return; }
    adding.current = true;
    setBusy(true);
    try {
      const r = await host.add({ amount: n, currency, note: note.trim(), categoryId: cat, date: d.date });
      setMsg(r.ok ? { text: r.text ?? "Added", undo: r.undo } : { text: r.text ?? "That didn't work", error: true });
      if (r.ok) { setAdded(true); onDone?.(r.undo ? 2600 : 1200); }
    } finally {
      adding.current = false;
      setBusy(false);
    }
  }

  async function undo() {
    const ok = await host.undo();
    if (ok) setAdded(false);
    setMsg({ text: ok ? "Undone" : "Nothing to undo" });
    onDone?.(900);
  }

  function onKey(e: KeyboardEvent) {
    const cmd = e.metaKey || e.ctrlKey;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onBack(); return; }
    if (st?.lock !== "open") return;
    if (cmd && e.key.toLowerCase() === "z" && msg?.undo) { e.preventDefault(); void undo(); return; }
    if (e.key === "Enter") { e.preventDefault(); void add(); return; }
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && cats.length) {
      e.preventDefault();
      const i = Math.max(0, cats.findIndex((c) => c.id === cat));
      setPicked(cats[(i + (e.key === "ArrowDown" ? 1 : cats.length - 1)) % cats.length].id);
      return;
    }
    if (cmd && (e.key === "ArrowLeft" || e.key === "ArrowRight")) { e.preventDefault(); setDay((x) => Math.min(0, x + (e.key === "ArrowRight" ? 1 : -1))); }
  }

  return (
    <div ref={root} className="expense-view" tabIndex={-1} onKeyDown={onKey} aria-label="Add an expense">
      <div className="word-head">
        <button type="button" className="icon-btn" aria-label="Back to the search" onClick={onBack}><IconBack /></button>
        <h2>Add an expense</h2>
        <span className="grow" />
        <button type="button" className="btn ghost sm" onClick={host.openFinance}>Open Finance</button>
      </div>

      <div className="expense-body">
        {loadErr && <p className="form-error">{loadErr}</p>}
        {!st && !loadErr && <p className="muted">Opening Finance…</p>}
        {st?.lock === "none" && (
          <p className="muted">Finance isn't set up on this device yet. <button type="button" className="text-btn" onClick={host.openFinance}>Set it up</button></p>
        )}
        {st?.lock === "locked" && (
          <form className="expense-pin" onSubmit={(e) => { e.preventDefault(); void submitPin(pin); }}>
            <label htmlFor="exp-pin">Finance is locked. Its PIN:</label>
            <input id="exp-pin" ref={pinRef} className="text-input" type="password" inputMode="numeric" autoComplete="off" maxLength={8}
              value={pin} disabled={busy} aria-invalid={!!pinErr}
              onChange={(e) => {
                const v = e.target.value.replace(/\D/g, "");
                setPin(v);
                if (st.pinLen && v.length === st.pinLen) void submitPin(v);
              }} />
            {pinErr && <p className="form-error" role="alert">{pinErr}</p>}
            <p className="muted small">It opens Finance in this app until 5 minutes after your last quick expense. It isn't kept.</p>
          </form>
        )}
        {st?.lock === "open" && (
          <>
            <div className="expense-row">
              <div className="seg sm" role="group" aria-label="Currency">
                <button type="button" aria-pressed={currency === "ILS"} onClick={() => setCurrency("ILS")}>₪</button>
                <button type="button" aria-pressed={currency === "USD"} onClick={() => setCurrency("USD")}>$</button>
              </div>
              <input className="text-input expense-amount" inputMode="decimal" aria-label="Amount" value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^\d.,]/g, ""))} />
              <input ref={noteRef} className="text-input grow" dir="auto" placeholder="What for?" aria-label="What for" value={note}
                onChange={(e) => setNote(e.target.value)} />
            </div>
            <div className="expense-row">
              <button type="button" className="icon-btn" aria-label="A day earlier" onClick={() => setDay((x) => x - 1)}>‹</button>
              <span className="expense-day">{d.label}</span>
              <button type="button" className="icon-btn" aria-label="A day later" disabled={day >= 0} onClick={() => setDay((x) => Math.min(0, x + 1))}>›</button>
            </div>
            <div className="expense-cats" role="radiogroup" aria-label="Category">
              {cats.map((c) => (
                <button key={c.id} type="button" role="radio" aria-checked={c.id === cat} className={`chip${c.id === cat ? " on" : ""}`}
                  onClick={() => { setPicked(c.id); noteRef.current?.focus(); }}>
                  <span aria-hidden="true">{c.emoji}</span> {c.name}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      <div className="word-foot expense-foot">
        {msg ? (
          <span className={msg.error ? "form-error" : "launcher-msg"} role="status">{msg.text}{msg.undo && <> · <button type="button" className="text-btn" onClick={() => void undo()}>Undo</button> <kbd>⌘Z</kbd></>}</span>
        ) : st?.lock === "open" ? (
          <span className="muted">↩ Add · ↑ ↓ category · ⌘← ⌘→ day · Esc back</span>
        ) : (
          <span className="muted">Esc back</span>
        )}
        {st?.lock === "open" && !added && <button type="button" className="btn primary sm" disabled={busy || !(n > 0)} onClick={() => void add()}>Add</button>}
      </div>
    </div>
  );
}
