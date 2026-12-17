/* Finance settings → Sync: through the sync service (hub-sync's /x/finance) on a device signed in to it, encrypted
   with Finance's own passphrase before it leaves the device. The key is kept sealed with the PIN
   (src/finance/state/lock.ts). */
import { useState, type FormEvent } from "react";
import { confirmAsk } from "../../lib/confirm";
import { ago } from "../lib/dates";
import { changePassphrase, connectService, disconnect, hasRemote, serviceAvailable, syncNow, unlock, useSyncStatus } from "../state/sync";
import { IconLock } from "./Icons";
import { dotClass } from "./SyncPill";

export function SyncSection() {
  const s = useSyncStatus();
  return (
    <section className="dlg-section" aria-labelledby="sync-title">
      <h3 id="sync-title">Sync between devices</h3>
      {s.kind === "off" ? <Connect /> : s.kind === "locked" ? <Unlock detail={s.detail} /> : <Connected />}
    </section>
  );
}

function Connect() {
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function viaService() {
    setBusy(true); setErr("");
    try { await connectService(); } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  }
  if (!serviceAvailable()) {
    return (
      <p className="muted small">
        Everything is saved on this device. To have it on your other devices too, sign in to the sync service on this device
        (Vault & settings → Sync service), then come back here. It's encrypted with Finance's own passphrase before it leaves the
        device, so the service only holds ciphertext, kept apart from your notes.
      </p>
    );
  }
  return (
    <div className="form-grid">
      <p className="muted small">
        Everything is saved on this device. To have it on your other devices too, sync it through your sync service. It's
        encrypted with Finance's own passphrase before it leaves the device, so the service only holds ciphertext, kept apart
        from your notes.
      </p>
      <button type="button" className="btn primary" disabled={busy} onClick={() => void viaService()}>{busy ? "Checking…" : "Sync through the sync service"}</button>
      {err && <p className="form-error" role="alert">{err}</p>}
    </div>
  );
}

function Unlock({ detail }: { detail?: string }) {
  const found = hasRemote();
  const [pass, setPass] = useState("");
  const [again, setAgain] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const tooShort = pass.length > 0 && pass.length < 10;
  const mismatch = !found && again.length > 0 && again !== pass;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!pass || (!found && (pass.length < 10 || pass !== again))) return;
    setBusy(true); setErr("");
    try { await unlock(pass); setPass(""); setAgain(""); }
    catch (x) { setErr((x as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <form className="form-grid" onSubmit={submit}>
      <div className="sync-state">
        <IconLock width={18} height={18} />
        <div>
          <b>{found ? "Found your encrypted data" : "Choose a passphrase"}</b>
          <span className="muted small">
            {found ? "Enter the passphrase you chose on your first device." : "It encrypts your data before it leaves this device. Use the same one on every device."}
          </span>
        </div>
      </div>
      {detail && <p className="small">{detail}</p>}
      <input type="password" className="text-input" autoComplete={found ? "current-password" : "new-password"} placeholder="Passphrase" aria-label="Passphrase"
        value={pass} onChange={(e) => setPass(e.target.value)} />
      {!found && (
        <>
          <input type="password" className="text-input" autoComplete="new-password" placeholder="Same passphrase again" aria-label="Passphrase again"
            value={again} onChange={(e) => setAgain(e.target.value)} aria-invalid={mismatch || undefined} />
          <p className={`small ${tooShort || mismatch ? "form-error" : "muted"}`}>
            {mismatch ? "The two don't match." : "At least 10 characters; a few unrelated words is easiest to remember. Write it down: if it's lost, the synced copy can't be read (your devices keep their own copy)."}
          </p>
        </>
      )}
      {err && <p className="form-error" role="alert">{err}</p>}
      <button className="btn primary" type="submit" disabled={busy || !pass || (!found && (pass.length < 10 || pass !== again))}>
        {busy ? (found ? "Unlocking…" : "Encrypting…") : found ? "Unlock" : "Encrypt and sync"}
      </button>
      <button type="button" className="btn ghost" onClick={() => disconnect()}>Cancel</button>
    </form>
  );
}

function Connected() {
  const s = useSyncStatus();
  const [changing, setChanging] = useState(false);
  return (
    <>
      <div className="sync-state">
        <span className={`dot ${dotClass(s)}`} />
        <div>
          <b>{s.text}</b>
          <span className="muted small">Last synced {s.last ? ago(s.last) : "not yet"} · <IconLock /> encrypted · through the sync service</span>
        </div>
      </div>
      {s.detail && (s.kind === "error" || s.kind === "offline") && <p className="small">{s.detail}</p>}
      <div className="dlg-actions">
        <button type="button" className="btn primary" disabled={s.kind === "busy"} onClick={() => void syncNow()}>Sync now</button>
        <button type="button" className="btn ghost" onClick={() => setChanging((x) => !x)}>Change passphrase</button>
        {changing && <ChangePass onDone={() => setChanging(false)} />}
        <button type="button" className="btn ghost danger" onClick={() => { void confirmAsk({ title: "Stop syncing on this device?", body: "Everything stays here and on the sync service. The key is removed from this device.", ok: "Disconnect", danger: true }).then((ok) => { if (ok) disconnect(); }); }}>
          Disconnect this device
        </button>
      </div>
    </>
  );
}

function ChangePass({ onDone }: { onDone: () => void }) {
  const [pass, setPass] = useState("");
  const [again, setAgain] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const ok = pass.length >= 10 && pass === again;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ok) return;
    setBusy(true); setErr("");
    try { await changePassphrase(pass); onDone(); }
    catch (x) { setErr((x as Error).message); }
    finally { setBusy(false); }
  }
  return (
    <form className="form-grid sub-form" onSubmit={submit}>
      <input type="password" className="text-input" autoComplete="new-password" placeholder="New passphrase (10+ characters)" aria-label="New passphrase" value={pass} onChange={(e) => setPass(e.target.value)} />
      <input type="password" className="text-input" autoComplete="new-password" placeholder="Again" aria-label="New passphrase again" value={again} onChange={(e) => setAgain(e.target.value)} />
      <p className="muted small">Your other devices will ask for the new one on their next sync.</p>
      {err && <p className="form-error" role="alert">{err}</p>}
      <button type="submit" className="btn primary" disabled={!ok || busy}>{busy ? "Encrypting…" : "Change passphrase"}</button>
    </form>
  );
}

