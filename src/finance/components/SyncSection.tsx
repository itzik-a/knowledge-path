/* Finance settings → Sync: the gist (Finance Path's, finance-path.json, encrypted), per device. The token and the key
   are kept sealed with the PIN (src/finance/state/lock.ts). Shortcuts: Finance Path's connection from this browser,
   Training's gist token. */
import { useState, type FormEvent } from "react";
import { confirmAsk } from "../../lib/confirm";
import { ago } from "../lib/dates";
import { TOKEN_URL, adopt, changePassphrase, disconnect, hasGist, probe, syncNow, unlock, useSyncStatus } from "../state/sync";
import { financePathSync, trainingToken } from "../state/finpath";
import { IconExternal, IconLock } from "./Icons";
import { dotClass } from "./SyncPill";

/** Connections this browser already has: Finance Path's (with its key, no passphrase) and Training's token. */
function Shortcuts() {
  const fp = financePathSync();
  const tr = trainingToken();
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  if (!fp && !tr) return null;
  const run = async (f: () => Promise<void>) => {
    setBusy(true); setErr("");
    try { await f(); } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="form-grid">
      {fp && (
        <button type="button" className="btn primary" disabled={busy} onClick={() => void run(() => adopt(fp))}>
          {busy ? "Connecting…" : fp.key ? "Use Finance Path's sync from this browser" : "Use Finance Path's token from this browser"}
        </button>
      )}
      {tr && <button type="button" className="btn" disabled={busy} onClick={() => void run(async () => { await probe(tr); })}>Use Training's gist token</button>}
      {err && <p className="form-error" role="alert">{err}</p>}
      <p className="muted small">{fp?.key ? "Finance Path is connected in this browser: its token and key come over, so no passphrase is needed." : "Then the passphrase."} Or paste a token:</p>
    </div>
  );
}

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
  const [token, setToken] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!token.trim()) return;
    setBusy(true); setErr("");
    try { await probe(token); setToken(""); }
    catch (x) { setErr((x as Error).message); }
    finally { setBusy(false); }
  }
  return (
    <>
      <p className="muted small">
        Everything is saved on this device. To have it on your other devices too, connect each one to the private gist Finance Path
        uses (or a new one) on your GitHub account. The data is encrypted with your passphrase before it leaves the device, so the
        gist only holds ciphertext. It never goes into the vault.
      </p>
      <Shortcuts />
      <ol className="steps">
        <li>
          <b>Create a token on GitHub</b>
          <span className="muted small">
            The link opens the form with only the <code>gist</code> permission ticked. Choose an expiration, press <i>Generate token</i>,
            and copy it. The token Finance Path, Training or Piano Path uses works too.
          </span>
          <a className="link" href={TOKEN_URL} target="_blank" rel="noopener">Open GitHub token page <IconExternal /></a>
        </li>
        <li>
          <b>Paste it here</b>
          <form className="token-form" onSubmit={submit}>
            <input type="password" autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder="ghp_…" aria-label="GitHub token"
              value={token} onChange={(e) => setToken(e.target.value)} />
            <button className="btn primary" type="submit" disabled={busy || !token.trim()}>{busy ? "Checking…" : "Next"}</button>
          </form>
          {err && <p className="form-error" role="alert">{err}</p>}
        </li>
      </ol>
      <p className="muted small">The token stays on this device and can do nothing except read and write your gists.</p>
    </>
  );
}

function Unlock({ detail }: { detail?: string }) {
  const found = hasGist();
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
            {found ? "Enter the passphrase you chose on your first device." : "It encrypts your data before it goes to GitHub. Use the same one on every device."}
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
            {mismatch ? "The two don't match." : "At least 10 characters; a few unrelated words is easiest to remember. Write it down: if it's lost, the gist can't be read (your devices keep their own copy)."}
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
          <span className="muted small">Last synced {s.last ? ago(s.last) : "not yet"} · <IconLock /> encrypted</span>
        </div>
      </div>
      {s.detail && (s.kind === "error" || s.kind === "offline") && <p className="small">{s.detail}</p>}
      <div className="dlg-actions">
        <button type="button" className="btn primary" disabled={s.kind === "busy"} onClick={() => void syncNow(true)}>Sync now</button>
        <button type="button" className="btn ghost" onClick={() => setChanging((x) => !x)}>Change passphrase</button>
        {changing && <ChangePass onDone={() => setChanging(false)} />}
        <button type="button" className="btn ghost danger" onClick={() => { void confirmAsk({ title: "Stop syncing on this device?", body: "Everything stays here and in the gist. The token and the key are removed from this device.", ok: "Disconnect", danger: true }).then((ok) => { if (ok) disconnect(); }); }}>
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

