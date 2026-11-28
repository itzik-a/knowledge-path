/* #finance/settings: the PIN, sync with the gist, display and projection settings, the encrypted backup, examples.
   (Finance Path's Data & settings sheet, as a page; its theme and style pickers are the hub's own now.) */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { buildBackup, importBackup, keyForPassphrase, openLocked, readBackup, saveBackup, type BackupInfo } from "../lib/backup";
import { WrongKey, type Envelope } from "../lib/crypto";
import { ago } from "../lib/dates";
import { refreshRate } from "../lib/fx";
import { parseAmount } from "../lib/money";
import { confirmAsk } from "../../lib/confirm";
import { hasExamples, removeExamples, setRate, setSettings } from "../state/actions";
import { forget, lock } from "../state/lock";
import { getState, useAppState } from "../state/store";
import { deviceKey, useSyncStatus } from "../state/sync";
import type { Currency } from "../types";
import { IconLock } from "../components/Icons";
import { ChangePin } from "../components/PinPad";
import { SyncSection } from "../components/SyncSection";
import { Seg, Stepper, Switch } from "../components/ui";

export function FinSettings() {
  const [, tick] = useState(0);
  useEffect(() => { const iv = setInterval(() => tick((n) => n + 1), 10_000); return () => clearInterval(iv); }, []);
  return (
    <>
      <header className="page-head"><h1 className="display">Finance settings</h1></header>
      <div className="card fin-settings">
        <PinSection />
        <SyncSection />
        <SettingsSection />
        <BackupSection />
      </div>
    </>
  );
}

function PinSection() {
  const [changing, setChanging] = useState(false);
  const [done, setDone] = useState(false);
  async function onForget() {
    const ok = await confirmAsk({
      title: "Forget Finance on this device?",
      body: "Its encrypted copy here, the gist token and the keys are removed. The gist keeps everything: set Finance up again with a PIN and your passphrase. If this device doesn't sync, what's here is lost unless you have a backup.",
      ok: "Forget it", danger: true,
    });
    if (ok) forget();
  }
  return (
    <section className="dlg-section" aria-labelledby="pin-title">
      <h3 id="pin-title">PIN</h3>
      <p className="muted small"><IconLock /> Finance's copy on this device is encrypted, and this device's PIN opens it. It's asked when the app opens and after 5 minutes away; while locked, Finance doesn't sync.</p>
      <div className="dlg-actions">
        <button type="button" className="btn" onClick={() => lock()}>Lock now</button>
        <button type="button" className="btn ghost" onClick={() => { setChanging((x) => !x); setDone(false); }}>Change the PIN</button>
        {changing && <ChangePin onDone={() => { setChanging(false); setDone(true); }} />}
        {done && <p className="small" role="status">PIN changed on this device.</p>}
        <button type="button" className="btn ghost danger" onClick={() => void onForget()}>Forget Finance on this device</button>
      </div>
    </section>
  );
}

function SettingsSection() {
  const s = useAppState();
  const st = s.settings;
  const [rateText, setRateText] = useState(String(st.usdIls));
  const [rateErr, setRateErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setRateText(String(st.usdIls)); }, [st.usdIls]);

  return (
    <section className="dlg-section" aria-labelledby="set-title">
      <h3 id="set-title">Settings</h3>
      <div className="field">
        <span className="field-label">Show totals in</span>
        <Seg<Currency> label="Show totals in" value={st.display} onChange={(c) => setSettings((x) => { x.display = c; })}
          options={[{ id: "ILS", label: "₪ Shekels" }, { id: "USD", label: "$ Dollars" }]} />
      </div>
      <div className="field">
        <span className="field-label">Dollar rate</span>
        <div className="rate-row">
          <span className="muted">$1 =</span>
          <input className="text-input rate-input" inputMode="decimal" aria-label="Shekels per dollar" value={rateText}
            onChange={(e) => setRateText(e.target.value)}
            onBlur={() => { const n = parseAmount(rateText); if (n > 0 && n !== st.usdIls) setRate(n); else setRateText(String(st.usdIls)); }} />
          <span className="muted">₪</span>
        </div>
        <label className="switch-row">
          <Switch on={st.rateAuto} onChange={(on) => { setSettings((x) => { x.rateAuto = on; }); if (on) void refreshRate(true).catch(() => {}); }} label="Update the rate by itself" />
          <span>Update by itself <span className="muted small">{st.rateAuto && st.rateAt ? `· ${ago(st.rateAt)}` : ""}</span></span>
        </label>
        <span className="muted small">
          The European Central Bank's daily reference rate (via frankfurter.dev). Typing a rate turns this off.
          {" "}<button type="button" className="text-btn" disabled={busy} onClick={async () => { setBusy(true); setRateErr(""); try { await refreshRate(true); } catch (e) { setRateErr((e as Error).message); } finally { setBusy(false); } }}>{busy ? "Updating…" : "Update now"}</button>
        </span>
        {rateErr && <span className="form-error">{rateErr}</span>}
      </div>
      <div className="form-row">
        <Stepper label="Inflation" unit="%" value={st.inflationPct} min={0} max={10} step={0.5} onChange={(v) => setSettings((x) => { x.inflationPct = v; })} />
        <Stepper label="Range ±" unit="%" value={st.spreadPct} min={0.5} max={5} step={0.5} onChange={(v) => setSettings((x) => { x.spreadPct = v; })} />
      </div>
      <p className="muted small">Inflation turns future amounts into today's money in the projection. The range shows the projection with the expected returns lower and higher by this much.</p>
      {hasExamples(s) && <button type="button" className="btn ghost" onClick={removeExamples}>Remove the examples</button>}
    </section>
  );
}

function BackupSection() {
  const s = useSyncStatus();
  const synced = s.kind !== "off" && s.kind !== "locked"; // this device holds the sync key
  const [note, setNote] = useState("");
  const [choosing, setChoosing] = useState(false); // export on a device without sync: choose a passphrase
  const [ready, setReady] = useState<File | null>(null); // sealed with that passphrase, waiting for a tap to save
  const [locked, setLocked] = useState<Envelope | null>(null); // import that needs its passphrase
  const file = useRef<HTMLInputElement>(null);

  const saved = (r: "shared" | "downloaded" | "cancelled", how: string) =>
    setNote(r === "cancelled" ? "" : `Encrypted backup ${r === "shared" ? "shared" : "downloaded"}. ${how}`);

  async function onExport() {
    setNote(""); setLocked(null);
    try {
      const k = await deviceKey();
      if (!k) { setChoosing(true); setReady(null); return; }
      saved(await saveBackup(await buildBackup(k)), "It opens with your sync passphrase (the one in use today).");
    } catch (x) { setNote((x as Error).message); }
  }

  async function merge(b: BackupInfo) {
    const when = b.exportedAt ? new Date(b.exportedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "an unknown date";
    const old = b.encrypted ? "" : " This is an old unencrypted backup: once it's merged, delete that file and export an encrypted one.";
    if (!(await confirmAsk({ title: `Merge the backup from ${when}?`, ok: "Merge", body: `${b.sources} investments, ${b.txns} transactions. Nothing here is removed; for anything in both, the newer edit is kept.${old}` }))) return;
    const before = getState().txns.filter((t) => !t.deletedAt).length;
    importBackup(b);
    const after = getState().txns.filter((t) => !t.deletedAt).length;
    setNote(after > before ? `Backup merged: ${after - before} transactions added.` : "Backup merged.");
  }

  async function onFile(f?: File) {
    if (!f) return;
    setNote(""); setChoosing(false); setReady(null); setLocked(null);
    try {
      const r = await readBackup(f, await deviceKey());
      if ("locked" in r) setLocked(r.locked);
      else await merge(r);
    } catch (x) {
      setNote((x as Error).message);
    } finally {
      if (file.current) file.current.value = "";
    }
  }

  return (
    <section className="dlg-section" aria-labelledby="bk-title">
      <h3 id="bk-title">Backup</h3>
      <p className="muted small">
        <IconLock /> An encrypted file with everything, to keep in Files or iCloud Drive.{" "}
        {synced ? "It opens with your sync passphrase." : "You choose a passphrase for it when you export."}
        {" "}Lose the passphrase and the file can't be opened.
      </p>
      <div className="dlg-actions row">
        <button type="button" className="btn" onClick={() => void onExport()}>Export backup</button>
        <button type="button" className="btn ghost" onClick={() => file.current?.click()}>Import backup</button>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => void onFile(e.target.files?.[0])} />
      </div>
      {choosing && !ready && <BackupPassphrase onSealed={(f) => setReady(f)} onCancel={() => setChoosing(false)} />}
      {ready && (
        <div className="form-grid sub-form">
          <p className="small"><IconLock /> Encrypted. Save the file somewhere private; it opens with the passphrase you just chose.</p>
          <button type="button" className="btn primary" onClick={() => void saveBackup(ready).then((r) => {
            if (r !== "cancelled") { setReady(null); setChoosing(false); }
            saved(r, "It opens with the passphrase you chose for it.");
          })}>Save backup file</button>
        </div>
      )}
      {locked && <OpenBackup env={locked} onOpened={(b) => { setLocked(null); void merge(b); }} onCancel={() => setLocked(null)} />}
      {note && <p className="small" role="status">{note}</p>}
    </section>
  );
}

/** Choose a passphrase for a backup made on a device that doesn't sync. */
function BackupPassphrase({ onSealed, onCancel }: { onSealed: (f: File) => void; onCancel: () => void }) {
  const [pass, setPass] = useState("");
  const [again, setAgain] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const ok = pass.length >= 10 && pass === again;
  const mismatch = again.length > 0 && again !== pass;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ok) return;
    setBusy(true); setErr("");
    try { onSealed(await buildBackup(await keyForPassphrase(pass))); }
    catch (x) { setErr((x as Error).message); }
    finally { setBusy(false); }
  }
  return (
    <form className="form-grid sub-form" onSubmit={submit}>
      <b className="small">Choose a passphrase for this backup</b>
      <input type="password" className="text-input" autoComplete="new-password" placeholder="Passphrase (10+ characters)" aria-label="Backup passphrase" value={pass} onChange={(e) => setPass(e.target.value)} data-autofocus />
      <input type="password" className="text-input" autoComplete="new-password" placeholder="Same passphrase again" aria-label="Backup passphrase again" value={again} onChange={(e) => setAgain(e.target.value)} aria-invalid={mismatch || undefined} />
      <p className={`small ${mismatch ? "form-error" : "muted"}`}>{mismatch ? "The two don't match." : "Write it down: without it the backup can't be opened."}</p>
      {err && <p className="form-error" role="alert">{err}</p>}
      <button type="submit" className="btn primary" disabled={!ok || busy}>{busy ? "Encrypting…" : "Encrypt backup"}</button>
      <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>
    </form>
  );
}

/** The passphrase for a backup this device's key doesn't open (made elsewhere, or before a passphrase change). */
function OpenBackup({ env, onOpened, onCancel }: { env: Envelope; onOpened: (b: BackupInfo) => void; onCancel: () => void }) {
  const [pass, setPass] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!pass) return;
    setBusy(true); setErr("");
    try { onOpened(await openLocked(env, pass)); }
    catch (x) { setErr(x instanceof WrongKey ? "That passphrase doesn't open this backup. Check it and try again." : (x as Error).message); }
    finally { setBusy(false); }
  }
  return (
    <form className="form-grid sub-form" onSubmit={submit}>
      <b className="small"><IconLock /> This backup is encrypted</b>
      <span className="muted small">Enter the passphrase it was made with: the sync passphrase at the time, or the one chosen for the backup.</span>
      <input type="password" className="text-input" autoComplete="current-password" placeholder="Passphrase" aria-label="Backup passphrase" value={pass} onChange={(e) => setPass(e.target.value)} />
      {err && <p className="form-error" role="alert">{err}</p>}
      <button type="submit" className="btn primary" disabled={!pass || busy}>{busy ? "Opening…" : "Open backup"}</button>
      <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>
    </form>
  );
}
