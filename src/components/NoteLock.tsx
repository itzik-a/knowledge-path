/* The PIN lock's screens (PLAN.md §58; src/state/privacy.ts, src/lib/notelock.ts): asking for the PIN, turning the lock
   on, its settings, and the cover over a form about a locked page that isn't saved yet. The PIN's field is text masked in
   CSS, not a password field, so the browser doesn't offer to keep it. */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ago } from "../lib/dates";
import { confirmAsk } from "../lib/confirm";
import {
  changeNotePin, dropFace, faceWorks, keepFace, makeFace, MAX_TRIES, needsPin, PIN_LENGTH, useLockView, useNoteLock, validPin, weakPin, WrongPin,
} from "../lib/notelock";
import { openSheet } from "../lib/sheets";
import { showToast } from "../lib/toast";
import { lastBackup } from "../state/backup";
import { foodLocked, foodOpen, openFoodLog } from "../state/foodlog";
import { dropHeld, lockNotes, setPrivate, turnOffNoteLock, turnOnNoteLock, unlockByFace, unlockByPassphrase, unlockByPin, useNotesGate } from "../state/privacy";
import { useVault } from "../state/store";
import { IconLock } from "./Icons";
import { Sheet, Switch } from "./ui";

const msg = (e: unknown) => (e as Error)?.message || String(e);
/** What this device calls it (a Mac has Touch ID, an iPhone nearly always Face ID, an iPad one or the other). */
const faceName = () => {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return "Face ID";
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "Face ID or Touch ID";
  return /Macintosh/.test(ua) ? "Touch ID" : "fingerprint or face";
};

function PinInput({ value, onChange, label, focus, invalid }: { value: string; onChange: (v: string) => void; label: string; focus?: boolean; invalid?: boolean }) {
  return (
    <input className="text-input note-pin-input" type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" autoCorrect="off" spellCheck={false}
      maxLength={PIN_LENGTH} aria-label={label} placeholder={label} value={value} data-autofocus={focus || undefined} autoFocus={focus} aria-invalid={invalid || undefined}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, PIN_LENGTH))} />
  );
}

function PassInput({ value, onChange, focus, invalid }: { value: string; onChange: (v: string) => void; focus?: boolean; invalid?: boolean }) {
  return <input className="text-input" type="password" autoComplete="current-password" autoCapitalize="off" spellCheck={false} placeholder="Your passphrase" aria-label="Your passphrase"
    value={value} onChange={(e) => onChange(e.target.value)} data-autofocus={focus || undefined} autoFocus={focus} aria-invalid={invalid || undefined} />;
}

/** Open the locked notes: the PIN (the last digit opens them), Face ID, or the passphrase, after which a new PIN is
    chosen (NoteLockSheet: this pad is gone once they're open). `onOpened` once they're open; `then`: the note to lock,
    handed on to that sheet. `gate`: over a form that must stay, so no other sheet opens. */
export function NotePin({ onOpened, then, gate, focus = true, children }: { onOpened?: () => void; then?: string; gate?: boolean; focus?: boolean; children?: ReactNode }) {
  const view = useLockView();
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [byPass, setByPass] = useState(false);
  const [pass, setPass] = useState("");

  async function go(open: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true); setErr("");
    try { await open(); onOpened?.(); }
    catch (e) { setPin(""); setErr(msg(e)); }
    finally { setBusy(false); }
  }
  async function withPass(e: FormEvent) {
    e.preventDefault();
    if (busy || !pass) return;
    setBusy(true); setErr("");
    try { if (!(await unlockByPassphrase(pass))) setErr("That passphrase doesn't open them.");
      else if (!gate) openSheet({ kind: "noteLock", pass, then });
    }
    catch (x) { setErr(msg(x)); }
    finally { setBusy(false); }
  }

  if (byPass || !view.pin) {
    return (
      <form className="note-pin" onSubmit={(e) => void withPass(e)}>
        {children}
        {!view.pin && <p className="small">Too many wrong PINs. Your passphrase opens your locked notes, and you choose a new PIN.</p>}
        <PassInput value={pass} onChange={(v) => { setPass(v); setErr(""); }} focus={focus} invalid={!!err} />
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn primary" type="submit" disabled={!pass || busy}>{busy ? "Opening…" : "Open locked notes"}</button>
        {view.pin && <button type="button" className="text-btn small" onClick={() => { setByPass(false); setErr(""); }}>Use the PIN</button>}
      </form>
    );
  }
  return (
    <form className="note-pin" onSubmit={(e) => { e.preventDefault(); if (validPin(pin)) void go(() => unlockByPin(pin)); }}>
      {children}
      <PinInput value={pin} label="PIN" focus={focus} invalid={!!err} onChange={(v) => { setPin(v); setErr(""); if (validPin(v)) void go(() => unlockByPin(v)); }} />
      {busy ? <p className="muted small" role="status">Opening…</p>
        : err ? <p className="form-error" role="alert">{err}</p>
          : view.left < MAX_TRIES ? <p className="muted small">{view.left} {view.left === 1 ? "try" : "tries"} left before it asks for your passphrase.</p> : null}
      {view.face && <button type="button" className="btn" disabled={busy} onClick={() => void go(unlockByFace)}>Use {faceName()}</button>}
      <button type="button" className="text-btn small" onClick={() => { setByPass(true); setErr(""); }}>Forgot the PIN?</button>
    </form>
  );
}

/** The PIN inside another form (a new note to lock, while the locked notes are locked). */
export function PinInForm() {
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  return (
    <div className="note-pin" data-value="">
      <p className="small">Your locked notes are locked. Type the PIN to add one.</p>
      <PinInput value={pin} label="PIN" invalid={!!err} onChange={(v) => {
        setPin(v); setErr("");
        if (validPin(v)) void unlockByPin(v).catch((e: unknown) => { setPin(""); setErr(msg(e)); });
      }} />
      {err && <p className="form-error" role="alert">{err}</p>}
    </div>
  );
}

/** Choose a PIN, twice. With `pass`, it makes the lock. */
function ChoosePin({ pass, ok, intro, onDone, onPin }: { pass?: string; ok: string; intro?: string; onDone?: (pin: string) => void; onPin?: (pin: string) => Promise<void> }) {
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const differ = again.length === PIN_LENGTH && again !== pin;
  const weak = validPin(pin) && weakPin(pin);
  const ready = validPin(pin) && pin === again && !weak;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true); setErr("");
    try {
      if (onPin) await onPin(pin);
      else if (!(await turnOnNoteLock(pass!, pin))) throw new Error("That isn't this device's passphrase.");
      onDone?.(pin);
    } catch (x) { setErr(msg(x)); setBusy(false); }
  }
  return (
    <form className="note-pin" onSubmit={(e) => void submit(e)}>
      {intro && <p className="small">{intro}</p>}
      <PinInput value={pin} onChange={setPin} label="New PIN" focus />
      <PinInput value={again} onChange={setAgain} label="The same PIN again" invalid={differ} />
      <p className={`small ${differ || weak ? "form-error" : "muted"}`}>{weak ? "That one is guessed first: choose another." : differ ? "The two don't match." : `${PIN_LENGTH} digits, then the same again.`}</p>
      {err && <p className="form-error" role="alert">{err}</p>}
      <button className="btn primary" type="submit" disabled={!ready || busy}>{busy ? "Encrypting…" : ok}</button>
    </form>
  );
}

/** Turning the PIN lock on: a backup first, the food log, the passphrase, the PIN, then Face ID. */
export function NoteLockSheet({ pass: typed, then, onClose: close }: { pass?: string; then?: string; onClose: () => void }) {
  useVault();
  /** a new PIN for a forgotten one: the lock is on, and the notes are open */
  const [again] = useState(needsPin);
  const [step, setStep] = useState<"before" | "pass" | "pin" | "done">(typed ? "pin" : again ? "pass" : "before");
  const [pass, setPass] = useState(typed ?? "");
  const onClose = () => { close(); if (then) void setPrivate(then, true); };
  const [pin, setPin] = useState("");
  const food = foodLocked();
  const [openFood, setOpenFood] = useState(true);
  const last = lastBackup();
  const fresh = Date.now() - last < 86_400_000;
  const askFood = food.files > 0 && !foodOpen();
  return (
    <Sheet title="PIN lock" onClose={onClose}>
      {step === "before" && (
        <>
          <p className="small"><IconLock className="inline-icon" /> Locked notes stay encrypted on this device, and a {PIN_LENGTH}-digit PIN opens them. They lock again after 5 minutes away, when the app restarts, and when you tap Lock now.</p>
          <p className="small">While they're locked, no title or text of theirs shows, here or in search. Files attached to notes open with them too. The PIN is for this device alone; your passphrase stays the way in if you forget it.</p>
          <div className="row-between">
            <span className="small"><b>Make a backup first.</b> {last ? `The last one: ${ago(last)}.` : "There's none yet."}</span>
            {!fresh && <button type="button" className="btn sm" onClick={() => openSheet({ kind: "data", section: "backup" })}>Back up</button>}
          </div>
          {askFood && (
            <>
              <label className="row-between small"><span>Leave the food log out of it</span><Switch on={openFood} onChange={setOpenFood} label="Leave the food log out of it" /></label>
              <p className="muted small">It's encrypted like a locked note now, so logging lunch would need the PIN. Left out, it's encrypted like the rest of your vault, on all your devices; exports still lock it.</p>
            </>
          )}
          <div className="dlg-actions"><button type="button" className="btn primary" onClick={() => setStep("pass")}>{fresh ? "Go on" : "Go on without a new backup"}</button></div>
        </>
      )}
      {step === "pass" && (
        <form className="note-pin" onSubmit={(e) => { e.preventDefault(); if (pass) setStep("pin"); }}>
          <p className="small">Type your passphrase. It opens your notes if you forget the PIN, so this also checks that you have it.</p>
          <PassInput value={pass} onChange={setPass} focus />
          <button className="btn primary" type="submit" disabled={!pass}>Go on</button>
        </form>
      )}
      {step === "pin" && (
        <>
          <ChoosePin pass={pass} ok={again ? "Set the new PIN" : "Turn it on"} intro={again ? "Your locked notes are open. Choose a new PIN for this device." : undefined} onDone={(p) => { if (askFood && openFood && !again) openFoodLog(false); setPass(""); setPin(p); setStep("done"); }} />
          {!typed && <button type="button" className="text-btn small" onClick={() => setStep("pass")}>Change the passphrase I typed</button>}
        </>
      )}
      {step === "done" && (
        <>
          <p className="small" role="status"><IconLock className="inline-icon" /> {again ? "The new PIN is set." : "The PIN lock is on for this device."} Your locked notes are open until they lock.</p>
          <FaceSetup pin={pin} onDone={onClose} />
          <div className="dlg-actions"><button type="button" className="btn ghost" onClick={onClose}>Close</button></div>
        </>
      )}
    </Sheet>
  );
}

/** Face ID or Touch ID too, where the browser can. `pin`: the one just chosen; else it's asked for. */
function FaceSetup({ pin: known, onDone }: { pin?: string; onDone: () => void }) {
  const [can, setCan] = useState(false);
  const [made, setMade] = useState<Awaited<ReturnType<typeof makeFace>> | null>(null);
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { let live = true; void faceWorks().then((x) => { if (live) setCan(x); }); return () => { live = false; }; }, []);
  if (!can) return null;
  const run = async (f: () => Promise<void>) => { setBusy(true); setErr(""); try { await f(); } catch (e) { setErr(msg(e)); } finally { setBusy(false); } };
  const finish = (m: NonNullable<typeof made>, p: string) => keepFace(m, p).then(() => { showToast(`${faceName()} opens them now`); onDone(); });
  // two taps where making it gave no key yet: Safari asks for a passkey only straight from a tap
  if (!made) {
    return (
      <div className="note-pin">
        <p className="small">Open them with {faceName()} too? It makes a passkey for this app on this device; the PIN keeps working.</p>
        {err && <p className="form-error" role="alert">{err}</p>}
        <button type="button" className="btn primary" disabled={busy} onClick={() => void run(async () => { const m = await makeFace(); if (m.out && known) await finish(m, known); else setMade(m); })}>Set up {faceName()}</button>
      </div>
    );
  }
  return (
    <form className="note-pin" onSubmit={(e) => { e.preventDefault(); void run(() => finish(made, known ?? pin)); }}>
      <p className="small">{known ? "Once more, to check that it opens them." : "Your PIN, to finish."}</p>
      {!known && <PinInput value={pin} onChange={setPin} label="PIN" focus invalid={!!err} />}
      {err && <p className="form-error" role="alert">{err}</p>}
      <button className="btn primary" type="submit" disabled={busy || (!known && !validPin(pin))}>{busy ? "Checking…" : `Finish ${faceName()}`}</button>
    </form>
  );
}

/** In Locked notes, with the lock on and the notes open. */
export function NoteLockSettings() {
  const view = useLockView();
  const [part, setPart] = useState<"" | "pin" | "face" | "off">("");
  const [old, setOld] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [canFace, setCanFace] = useState(false);
  useEffect(() => { let live = true; void faceWorks().then((x) => { if (live) setCanFace(x); }); return () => { live = false; }; }, []);
  const close = () => { setPart(""); setOld(""); setErr(""); };

  if (needsPin()) {
    return (
      <div className="row-between">
        <span className="small">You opened them with your passphrase: choose a new PIN.</span>
        <button type="button" className="btn sm" onClick={() => openSheet({ kind: "noteLock" })}>New PIN</button>
      </div>
    );
  }
  async function off(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    try { await turnOffNoteLock(old); showToast("The PIN lock is off on this device"); } catch (x) { setErr(msg(x)); setOld(""); setBusy(false); }
  }
  return (
    <div className="note-lock">
      <p className="small">The PIN lock is on. They lock after 5 minutes away, when the app restarts, or now.</p>
      <div className="btn-row">
        <button type="button" className="btn primary sm" onClick={() => void lockNotes()}>Lock now</button>
        <button type="button" className="btn ghost sm" onClick={() => { close(); setPart("pin"); }}>Change PIN</button>
        {view.face
          ? <button type="button" className="btn ghost sm" onClick={() => void dropFace().then(() => showToast(`${faceName()} is off for locked notes`))}>Stop using {faceName()}</button>
          : canFace && <button type="button" className="btn ghost sm" onClick={() => { close(); setPart("face"); }}>Use {faceName()} too</button>}
        <button type="button" className="btn ghost danger sm" onClick={() => { close(); setPart("off"); }}>Turn off</button>
      </div>
      {part === "face" && <FaceSetup onDone={close} />}
      {part === "pin" && (validPin(old)
        ? <ChoosePin key="new" ok="Change the PIN" onPin={async (p) => { try { await changeNotePin(old, p); } catch (e) { if (e instanceof WrongPin) { setOld(""); setErr(msg(e)); } throw e; } }} onDone={() => { close(); showToast("PIN changed"); }} />
        : <div className="note-pin"><p className="small">The PIN you have now.</p><PinInput key="old" value={old} onChange={(v) => { setOld(v); setErr(""); }} label="PIN now" focus invalid={!!err} />{err && <p className="form-error" role="alert">{err}</p>}</div>)}
      {part === "off" && (
        <form className="note-pin" onSubmit={(e) => void off(e)}>
          <p className="small">Your locked notes then open with this device, without a PIN. They stay encrypted in the vault and in exports.</p>
          <PinInput value={old} onChange={(v) => { setOld(v); setErr(""); }} label="PIN" focus invalid={!!err} />
          {err && <p className="form-error" role="alert">{err}</p>}
          <button className="btn danger" type="submit" disabled={!validPin(old) || busy}>{busy ? "Turning it off…" : "Turn the PIN lock off"}</button>
        </form>
      )}
    </div>
  );
}

/** The food log's second encryption, where it still has one. */
export function FoodLockLine() {
  useVault();
  const f = foodLocked();
  if (!f.files || foodOpen()) return null;
  return (
    <div className="row-between">
      <span className="small">Your food log is encrypted like a locked note too, inside your encrypted vault.</span>
      <button type="button" className="btn ghost sm" disabled={!!f.sealed} onClick={async () => {
        if (await confirmAsk({ title: "Encrypt the food log like the rest of your vault?", body: "It then needs no passphrase or PIN of its own, on any of your devices. The sync service still sees only encrypted text, and exports still lock it.", ok: "Do that", danger: false })) openFoodLog();
      }}>Leave it out</button>
    </div>
  );
}

/** Something that needs the locked notes open (an export): the PIN, in its place. Nothing when they are. */
export function NeedsNotes({ why }: { why: string }) {
  if (useNoteLock() !== "locked") return null;
  return <NotePin focus={false}><p className="small">{why}</p></NotePin>;
}

/** Back after 5 minutes to a drawing or a form about a locked page that isn't saved: the PIN brings it back. */
export function NotesGate() {
  return useNotesGate() ? <Gate /> : null;
}
function Gate() {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current!.showModal(); }, []);
  return (
    <dialog ref={ref} className="note-gate" aria-label="Locked notes are locked" onCancel={(e) => e.preventDefault()} onKeyDown={(e) => { if (e.key === "Escape") e.preventDefault(); }}>
      <NotePin gate>
        <IconLock width={26} height={26} />
        <h2>Locked</h2>
        <p className="small">You left a locked note with something that isn't saved yet. The PIN brings it back.</p>
      </NotePin>
      <button type="button" className="text-btn danger-text small" onClick={async () => {
        if (await confirmAsk({ title: "Drop what isn't saved?", body: "The note stays as it was before.", ok: "Drop it" })) dropHeld();
      }}>Drop it and lock</button>
    </dialog>
  );
}
