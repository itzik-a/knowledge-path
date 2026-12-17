/* Finance settings → Sync: the sync service (hub-sync's /x/finance, when this device is signed in to it), or the gist
   (Finance Path's, finance-path.json), encrypted either way, per device. The token and the key are kept sealed with
   the PIN (src/finance/state/lock.ts). A gist device can move to the service, and delete the gist after. Shortcuts:
   Finance Path's connection from this browser, Training's gist token. */
import { useState, type FormEvent } from "react";
import { confirmAsk } from "../../lib/confirm";
import { ago } from "../lib/dates";
import {
  TOKEN_URL, ServiceHasOther, adopt, changePassphrase, connectService, deleteOldGist, disconnect, hasRemote, moveToService, oldGist, probe,
  serviceAvailable, syncNow, syncsVia, unlock, useSyncStatus,
} from "../state/sync";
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
  const [svcErr, setSvcErr] = useState("");
  const [svcBusy, setSvcBusy] = useState(false);
  const [fromGist, setFromGist] = useState(false);
  async function viaService() {
    setSvcBusy(true); setSvcErr("");
    try { await connectService(); } catch (x) { setSvcErr((x as Error).message); } finally { setSvcBusy(false); }
  }
  if (!serviceAvailable()) {
    return (
      <>
        <p className="muted small">
          Everything is saved on this device. To have it on your other devices too, sign in to the sync service on this device
          (Vault & settings → Sync service), or connect each one to the private gist Finance Path uses (or a new one) on your GitHub
          account. The data is encrypted with your passphrase before it leaves the device, so either only holds ciphertext. It never
          goes into the vault.
        </p>
        <GistConnect />
      </>
    );
  }
  return (
    <div className="form-grid">
      <p className="muted small">
        Everything is saved on this device. To have it on your other devices too, sync it through your sync service. It's
        encrypted with Finance's own passphrase before it leaves the device, so the service only holds ciphertext, kept apart
        from your notes.
      </p>
      <button type="button" className="btn primary" disabled={svcBusy} onClick={() => void viaService()}>{svcBusy ? "Checking…" : "Sync through the sync service"}</button>
      {svcErr && <p className="form-error" role="alert">{svcErr}</p>}
      {fromGist ? (
        <>
          <p className="small"><b>From your GitHub gist.</b> Connect to the gist Finance synced with before, with its passphrase: your data comes in (in place of the examples, if that's all this device has), then Move to the sync service takes it there.</p>
          <GistConnect />
          <button type="button" className="text-btn small" onClick={() => setFromGist(false)}>Back</button>
        </>
      ) : (
        <button type="button" className="text-btn small" onClick={() => setFromGist(true)}>Finance synced with a GitHub gist before? Bring it in from there</button>
      )}
    </div>
  );
}

/** Connecting to a gist: Finance Path's or Training's connection from this browser, or a pasted token. */
function GistConnect() {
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
  const via = syncsVia();
  return (
    <>
      <div className="sync-state">
        <span className={`dot ${dotClass(s)}`} />
        <div>
          <b>{s.text}</b>
          <span className="muted small">Last synced {s.last ? ago(s.last) : "not yet"} · <IconLock /> encrypted · {via === "hub" ? "through the sync service" : "a GitHub gist"}</span>
        </div>
      </div>
      {s.detail && (s.kind === "error" || s.kind === "offline") && <p className="small">{s.detail}</p>}
      {via === "gist" && serviceAvailable() && <MoveToService />}
      {oldGist() && <OldGist />}
      <div className="dlg-actions">
        <button type="button" className="btn primary" disabled={s.kind === "busy"} onClick={() => void syncNow(true)}>Sync now</button>
        <button type="button" className="btn ghost" onClick={() => setChanging((x) => !x)}>Change passphrase</button>
        {changing && <ChangePass onDone={() => setChanging(false)} />}
        <button type="button" className="btn ghost danger" onClick={() => { void confirmAsk({ title: "Stop syncing on this device?", body: via === "hub" ? "Everything stays here and on the sync service. The key is removed from this device." : "Everything stays here and in the gist. The token and the key are removed from this device.", ok: "Disconnect", danger: true }).then((ok) => { if (ok) disconnect(); }); }}>
          Disconnect this device
        </button>
      </div>
    </>
  );
}

/** A gist device signed in to the sync service: move Finance's sync there (the others follow by themselves). */
function MoveToService() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function move() {
    const ok = await confirmAsk({
      title: "Move Finance's sync to the sync service?",
      body: "The gist's latest comes in first, then everything goes to your sync service, encrypted with the same passphrase. Your other devices switch by themselves the next time Finance syncs there (when they're signed in to the sync service). The gist is kept until you delete it.",
      ok: "Move it",
      danger: false,
    });
    if (!ok) return;
    setBusy(true); setErr("");
    try { await moveToService(); }
    catch (x) {
      if (x instanceof ServiceHasOther) {
        setBusy(false);
        const replace = await confirmAsk({
          title: "Replace Finance's data on the sync service?",
          body: `${x.message} Replace it with this device's data, from the gist? What's there now is removed. (If you changed Finance's passphrase on another device after moving, don't: disconnect here and use Sync through the sync service with the new passphrase.)`,
          ok: "Replace it",
          danger: true,
        });
        if (!replace) { setErr(x.message); return; }
        setBusy(true);
        try { await moveToService(true); } catch (y) { setErr((y as Error).message); }
      } else setErr((x as Error).message);
    } finally { setBusy(false); }
  }
  return (
    <div className="sub-form form-grid">
      <p className="small">This device is signed in to your sync service: Finance can sync there instead of the gist, at once and without a GitHub token.</p>
      <button type="button" className="btn primary" disabled={busy} onClick={() => void move()}>{busy ? "Moving…" : "Move to the sync service"}</button>
      {err && <p className="form-error" role="alert">{err}</p>}
    </div>
  );
}

/** After the move: the gist Finance moved from, until it's deleted. */
function OldGist() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function remove() {
    const ok = await confirmAsk({
      title: "Delete the old gist?",
      body: "Do it once every device that uses Finance has opened it since the move (each one switches when it syncs). A device still on the gist after this says so and asks to sign in to the sync service; nothing on it is lost.",
      ok: "Delete the gist",
      danger: true,
    });
    if (!ok) return;
    setBusy(true); setErr("");
    try { await deleteOldGist(); } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  }
  return (
    <div className="sub-form form-grid">
      <p className="small">Finance moved from a GitHub gist, which is still there.</p>
      <button type="button" className="btn ghost danger" disabled={busy} onClick={() => void remove()}>{busy ? "Deleting…" : "Delete the old gist"}</button>
      {err && <p className="form-error" role="alert">{err}</p>}
    </div>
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

