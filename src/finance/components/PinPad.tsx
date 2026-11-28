/* The PIN (src/finance/state/lock.ts): asking for it, and choosing one when Finance is set up on a device.
   The field is text with its digits masked in CSS (-webkit-text-security), not a password field, so the browser
   doesn't offer to save a "password" for the hub. */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { confirmAsk } from "../../lib/confirm";
import { MAX_TRIES, WrongPin, changePin, forget, pinLength, setUp, triesLeft, unlock, validPin, type SyncCfg } from "../state/lock";
import { IconLock } from "./Icons";

const digits = (v: string) => v.replace(/\D/g, "").slice(0, 8);

function PinInput({ value, onChange, label, autoFocus, invalid }: { value: string; onChange: (v: string) => void; label: string; autoFocus?: boolean; invalid?: boolean }) {
  return (
    <input className="text-input pin-input" type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" autoCorrect="off" spellCheck={false}
      maxLength={8} aria-label={label} placeholder="••••" value={value} autoFocus={autoFocus} aria-invalid={invalid || undefined}
      onChange={(e) => onChange(digits(e.target.value))} />
  );
}

/** Ask for the PIN. `compact` is the Home card's version (no heading). */
export function PinPad({ compact, onOpened }: { compact?: boolean; onOpened?: () => void }) {
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const len = pinLength();
  const tried = useRef("");

  async function go(p: string) {
    if (busy || !validPin(p)) return;
    tried.current = p;
    setBusy(true); setErr("");
    try { await unlock(p); onOpened?.(); }
    catch (x) {
      setPin("");
      setErr(x instanceof WrongPin && x.left === 0 ? "Too many wrong PINs: Finance was forgotten on this device." : (x as Error).message);
    } finally { setBusy(false); }
  }
  // the last digit opens it, without Enter
  useEffect(() => { if (len && pin.length === len && pin !== tried.current) void go(pin); }, [pin]); // eslint-disable-line react-hooks/exhaustive-deps

  const left = triesLeft();
  async function onForget() {
    const ok = await confirmAsk({
      title: "Forget Finance on this device?",
      body: "Its copy here is removed. If this device syncs, the gist keeps everything: set Finance up again with a new PIN and your passphrase. If it doesn't, what's here is lost unless you have a backup.",
      ok: "Forget it", danger: true,
    });
    if (ok) forget();
  }
  return (
    <form className={`pin-pad${compact ? " compact" : ""}`} onSubmit={(e: FormEvent) => { e.preventDefault(); void go(pin); }}>
      {!compact && <span className="pin-icon"><IconLock width={22} height={22} /></span>}
      {!compact && <h1 className="display">Finance is locked</h1>}
      <PinInput value={pin} onChange={(v) => { setPin(v); if (v.length < pin.length) tried.current = ""; }} label="PIN" autoFocus={!compact} invalid={!!err} />
      {err ? <p className="form-error" role="alert">{err}</p>
        : left < MAX_TRIES ? <p className="muted small">{left} {left === 1 ? "try" : "tries"} left before this device forgets Finance.</p>
        : null}
      <button className="btn primary" type="submit" disabled={busy || !validPin(pin)}>{busy ? "Opening…" : "Open"}</button>
      {!compact && <button type="button" className="text-btn muted small" onClick={() => void onForget()}>Forgot the PIN?</button>}
    </form>
  );
}

/** Choose a PIN: Finance set up on this device. `from` brings Finance Path's copy along (same browser). */
export function PinSetup({ from, children }: { from?: () => { sync?: SyncCfg | null; state?: unknown } | null; children?: React.ReactNode }) {
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const mismatch = again.length >= pin.length && again.length > 0 && again !== pin;
  const ok = validPin(pin) && pin === again;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ok) return;
    setBusy(true); setErr("");
    try { await setUp(pin, from?.() ?? {}); }
    catch (x) { setErr((x as Error).message); setBusy(false); }
  }
  return (
    <form className="pin-pad setup" onSubmit={submit}>
      <span className="pin-icon"><IconLock width={22} height={22} /></span>
      <h1 className="display">Set up Finance</h1>
      <p className="muted">Balances, cash flow, loans and projections. Everything Finance keeps on this device is encrypted, and a PIN opens it: choose one for this device, 4 to 8 digits.</p>
      {children}
      <PinInput value={pin} onChange={setPin} label="New PIN" autoFocus />
      <PinInput value={again} onChange={setAgain} label="The same PIN again" invalid={mismatch} />
      <p className={`small ${mismatch ? "form-error" : "muted"}`}>
        {mismatch ? "The two don't match." : `Finance asks for it when the app opens and after 5 minutes away. ${MAX_TRIES} wrong tries and this device forgets Finance (the gist keeps it).`}
      </p>
      {err && <p className="form-error" role="alert">{err}</p>}
      <button className="btn primary" type="submit" disabled={!ok || busy}>{busy ? "Encrypting…" : "Set the PIN"}</button>
    </form>
  );
}

/** Change the PIN (Finance settings). */
export function ChangePin({ onDone }: { onDone: () => void }) {
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const ok = validPin(pin) && pin === again;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ok) return;
    setBusy(true); setErr("");
    try { await changePin(pin); onDone(); }
    catch (x) { setErr((x as Error).message); }
    finally { setBusy(false); }
  }
  return (
    <form className="form-grid sub-form" onSubmit={submit}>
      <PinInput value={pin} onChange={setPin} label="New PIN" autoFocus />
      <PinInput value={again} onChange={setAgain} label="The same PIN again" invalid={again.length >= pin.length && again.length > 0 && again !== pin} />
      {err && <p className="form-error" role="alert">{err}</p>}
      <button type="submit" className="btn primary" disabled={!ok || busy}>{busy ? "Encrypting…" : "Change the PIN"}</button>
    </form>
  );
}
