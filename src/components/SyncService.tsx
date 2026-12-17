/* Vault & settings → Vault & sync: the sync service (PLAN.md §43; src/state/hubsync.ts, src/state/move.ts).
   Signed out: set it up (the setup code, a passkey, the recovery code shown once), sign in with a passkey or a code
   from a signed-in device, or recover with the recovery code. Signed in: move the vault there (once) or use it on this
   device, then this device's sync state, devices and passkeys. */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { confirmAsk } from "../lib/confirm";
import { ago } from "../lib/dates";
import { showToast } from "../lib/toast";
import { useHasPassphrase } from "../lib/passphrase";
import {
  HUB_SYNC_URL, beginLogin, beginRegister, finishLogin, finishRegister, freshChallenge, hubApi, listPasskeys, listSessions, newRecoveryCode,
  pairCode, passkeysWork, removePasskey, rollBackTo, serviceVault, showRecoveryCode, signInWithCode, signOutHere, signOutSession,
  useHubConfig, useNewRecoveryCode, type Begun, type PasskeyInfo, type SessionInfo,
} from "../state/hubsync";
import { joinVault, moveProblem, moveVault, type MoveProgress } from "../state/move";
import { githubBackup, syncNow, useSyncStatus } from "../state/sync";
import { How } from "./ui";
import { DeletedFiles } from "./DeletedFiles";
import { BackupSection, ExportSection } from "./Backup";
import { DeviceStorage } from "./Storage";

const msg = (e: unknown) => (e as Error)?.message || String(e);

/** The service's section, under "Your vault". */
/** The app's own address: the only one the service answers, and the one passkeys belong to. */
export const HUB_HOME = "https://minervault-hub.pages.dev";

export function SyncServiceSection() {
  const cfg = useHubConfig();
  const recovery = useNewRecoveryCode();
  const home = location.origin === HUB_HOME || "__TAURI_INTERNALS__" in window || "__audit" in window;
  return (
    <section className="dlg-section" aria-labelledby="hub-title">
      <h3 id="hub-title">Sync service</h3>
      {!home && !cfg?.session && <p className="small">The sync service works from the app's own address: open <a href={HUB_HOME}>{HUB_HOME.replace("https://", "")}</a> (and add that one to the Home Screen).</p>}
      {recovery ? <RecoveryCode code={recovery} onDone={() => showRecoveryCode(null)} /> : <>
        {home && (!cfg?.session ? <SignedOut /> : !cfg.active ? <NotYetHere /> : null)}
        {cfg?.session && <Devices />}
      </>}
      <How label="What it is">
        <p>Your own sync service on Cloudflare: changes reach your other devices within seconds, and PDFs and other big files have room. Every file is sealed on the device before it leaves, with a key only your passphrase opens: the service keeps sealed data and never sees a key, a file name or a word of your notes.</p>
        <p>Each device keeps its own readable copy. The GitHub vault stays as a read-only copy from the day it moved.</p>
      </How>
    </section>
  );
}

/** "Your vault" when this device syncs with the service. */
export function ServiceConnected() {
  const s = useSyncStatus();
  const gh = githubBackup();
  return (
    <>
      <div className="sync-state">
        <span className={`dot ${s.kind === "ok" ? "ok" : s.kind === "busy" ? "busy" : s.kind === "pending" ? "pending" : s.kind === "error" ? "err" : ""}`} />
        <div>
          <b>{s.text}</b>
          <span className="muted small">Syncs with your sync service · last {s.last ? ago(s.last) : "not yet"}</span>
        </div>
      </div>
      {s.detail && s.kind !== "ok" && s.kind !== "busy" && <p className="small">{s.detail}</p>}
      <p className="muted small">Changes go a couple of seconds after you stop typing, and other devices' changes come in as they happen while the app is open.</p>
      <div className="dlg-actions">
        <button type="button" className="btn primary" disabled={s.kind === "busy"} onClick={() => void syncNow(true)}>Sync now</button>
      </div>
      <BackupSection />
      <ExportSection />
      <DeviceStorage />
      <DeletedFiles />
      {gh && <p className="small muted">GitHub: <a href={`https://github.com/${gh.owner}/${gh.repo}`} target="_blank" rel="noopener">{gh.owner}/{gh.repo}</a> is a read-only copy from the day the vault moved. This device no longer writes to it.</p>}
    </>
  );
}

function SignedOut() {
  const [setUp, setSetUp] = useState<boolean | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [mode, setMode] = useState<"in" | "recover">("in");
  const [begun, setBegun] = useState<Begun | null>(null);
  const login = useRef<Begun | null>(null);
  const works = passkeysWork();
  useEffect(() => {
    let live = true;
    hubApi({ url: HUB_SYNC_URL })<{ setUp: boolean }>("GET", "/auth/state")
      .then((r) => { if (live) setSetUp(r.setUp); })
      .catch((e) => { if (live) setErr(`Couldn't reach the sync service: ${msg(e)}`); });
    return () => { live = false; };
  }, []);
  // a sign-in challenge ready before the tap (and again every few minutes), so the passkey comes straight from it
  const prefetch = () => { beginLogin().then((b) => { login.current = b; }).catch(() => { login.current = null; }); };
  useEffect(() => {
    if (!setUp || !works) return;
    prefetch();
    const t = setInterval(prefetch, 3 * 60_000);
    return () => clearInterval(t);
  }, [setUp, works]);

  const run = async (f: () => Promise<void>) => {
    setBusy(true); setErr("");
    try { await f(); } catch (e) { setErr(msg(e)); } finally { setBusy(false); }
  };
  // step one checks the code and gets a challenge; step two (its own tap) makes the passkey
  const check = (how: { setupCode: string } | { recoveryCode: string }) => (e: FormEvent) => {
    e.preventDefault();
    void run(async () => setBegun(await beginRegister(how)));
  };
  const makeIt = () => {
    if (!freshChallenge(begun)) { setBegun(null); setErr("That took a while: continue again."); return; }
    const b = begun;
    void run(async () => { try { await finishRegister(b, "code"); } catch (e) { setBegun(null); throw e; } });
  };
  const signIn = () => {
    const b = login.current;
    login.current = null;
    void run(async () => { try { await finishLogin(freshChallenge(b) ? b : await beginLogin()); } finally { prefetch(); } });
  };

  if (setUp == null) return err ? <p className="form-error" role="alert">{err}</p> : <p className="muted small">Checking the sync service…</p>;

  const noPasskeys = !works && (
    <p className="small">Passkeys can't be made in the Mac app. Set the service up in Safari at <a href={HUB_HOME} target="_blank" rel="noopener">{HUB_HOME.replace("https://", "")}</a>, then sign this app in with a code from there (Sync service → Add a device with a code).</p>
  );
  const makeStep = (
    <div className="form-grid">
      <p className="small">The code is right. Now make the passkey with Face ID, Touch ID or your device's code.</p>
      <div className="btn-row">
        <button type="button" className="btn primary" disabled={busy} onClick={makeIt}>{busy ? "Making the passkey…" : "Make the passkey"}</button>
        <button type="button" className="btn ghost" disabled={busy} onClick={() => { setBegun(null); setErr(""); }}>Back</button>
      </div>
      {err && <p className="form-error" role="alert">{err}</p>}
    </div>
  );

  if (!setUp) {
    if (!works) return noPasskeys;
    if (begun) return makeStep;
    return (
      <form className="form-grid" onSubmit={check({ setupCode: code.trim() })}>
        <p className="small">Set it up from this device: type the setup code (from hub-sync's setup), then make a passkey with Face ID, Touch ID or your device's code.</p>
        <input className="text-input" autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="Setup code" aria-label="Setup code" value={code} onChange={(e) => setCode(e.target.value)} />
        <button className="btn primary" type="submit" disabled={busy || !code.trim()}>{busy ? "Checking…" : "Continue"}</button>
        {err && <p className="form-error" role="alert">{err}</p>}
      </form>
    );
  }

  if (mode === "recover" && begun) return makeStep;
  return (
    <>
      {works && mode === "in" && (
        <div className="dlg-actions">
          <button type="button" className="btn primary" disabled={busy} onClick={signIn}>{busy ? "Signing in…" : "Sign in with a passkey"}</button>
        </div>
      )}
      {mode === "in" ? (
        <form className="form-grid" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(() => signInWithCode(code.trim())); }}>
          <p className="small muted">{works ? "Or with" : "Sign in with"} a code from a signed-in device (Vault & sync → Sync service → Add a device with a code there).</p>
          <input className="text-input" autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} placeholder="Code from another device" aria-label="Code from another device" value={code} onChange={(e) => setCode(e.target.value)} />
          <button className="btn ghost" type="submit" disabled={busy || !code.trim()}>Sign in with the code</button>
        </form>
      ) : works ? (
        <form className="form-grid" onSubmit={check({ recoveryCode: code.trim() })}>
          <p className="small">The recovery code makes a new passkey on this device. It's then used up, and you get a new one.</p>
          <input className="text-input" autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="Recovery code" aria-label="Recovery code" value={code} onChange={(e) => setCode(e.target.value)} />
          <button className="btn ghost" type="submit" disabled={busy || !code.trim()}>{busy ? "Checking…" : "Continue"}</button>
        </form>
      ) : noPasskeys}
      {err && <p className="form-error" role="alert">{err}</p>}
      <button type="button" className="text-btn small" onClick={() => { setMode(mode === "in" ? "recover" : "in"); setCode(""); setErr(""); setBegun(null); }}>
        {mode === "in" ? "Lost every passkey? Use the recovery code" : "Back to signing in"}
      </button>
    </>
  );
}

/** Shown once: the code that makes a new passkey when every one is lost. */
function RecoveryCode({ code, onDone }: { code: string; onDone: () => void }) {
  return (
    <div className="sub-form form-grid">
      <p className="small"><b>Your recovery code.</b> Keep it somewhere safe outside this app (a password manager, or on paper). It's shown only now. It's the way back in if every passkey is lost; it doesn't open your notes (your passphrase does).</p>
      <p className="hub-code" aria-label="Recovery code">{code}</p>
      <div className="btn-row">
        <button type="button" className="btn ghost sm" onClick={() => void navigator.clipboard.writeText(code).then(() => showToast("Copied"))}>Copy</button>
        <button type="button" className="btn primary sm" onClick={onDone}>I've kept it</button>
      </div>
    </div>
  );
}

/** Signed in, but this device still syncs with GitHub: move the vault, or use the service's. */
function NotYetHere() {
  const [has, setHas] = useState<"none" | "started" | "ready" | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<MoveProgress | null>(null);
  const [pass, setPass] = useState("");
  const hasPass = useHasPassphrase();
  useEffect(() => {
    let live = true;
    serviceVault().then((v) => { if (live) setHas(v); }).catch((e) => { if (live) setErr(msg(e)); });
    return () => { live = false; };
  }, []);

  async function move() {
    setErr("");
    try {
      const p = await moveProblem();
      if (p) { setErr(p); return; }
    } catch (e) { setErr(msg(e)); return; }
    const ok = await confirmAsk({
      title: "Move the vault to the sync service?",
      body: "Every note and file is sealed here and sent, then checked. Your other devices stop writing to GitHub; each one is switched from here, on its own Vault & sync page. GitHub keeps a read-only copy. Keep the app open until it's done.",
      ok: "Move it",
    });
    if (!ok) return;
    setBusy(true);
    try {
      await moveVault(setProgress);
      showToast("The vault is on the sync service");
    } catch (e) { setErr(msg(e)); } finally { setBusy(false); setProgress(null); }
  }

  async function join(e?: FormEvent) {
    e?.preventDefault();
    setBusy(true); setErr("");
    try {
      if (!(await joinVault(hasPass ? undefined : pass))) setErr(hasPass ? "This device's passphrase doesn't open the vault: it was changed elsewhere. Enter the new one under Locked notes." : "That passphrase doesn't open the vault.");
      else showToast("This device syncs with the sync service now");
    } catch (x) { setErr(msg(x)); } finally { setBusy(false); }
  }

  if (has == null) return err ? <p className="form-error" role="alert">{err}</p> : <p className="muted small">Signed in. Checking for the vault…</p>;
  if (has !== "ready") {
    return (
      <>
        <p className="small">{has === "started"
          ? "Signed in. A move to the sync service started but didn't finish. Finish it from a device connected to the GitHub vault, with your passphrase: nothing is lost, and GitHub keeps refusing changes until it's done."
          : "Signed in. The vault isn't on the sync service yet: move it from the device with the most up-to-date copy (best the Mac)."}</p>
        {progress && <p className="small" role="status">{progress.step}{progress.of ? ` · ${progress.done ?? 0} of ${progress.of}` : "…"}</p>}
        <div className="dlg-actions"><button type="button" className="btn primary" disabled={busy} onClick={() => void move()}>{busy ? "Moving…" : has === "started" ? "Finish the move here" : "Move the vault here"}</button></div>
        {err && <p className="form-error" role="alert">{err}</p>}
      </>
    );
  }
  return (
    <form className="form-grid" onSubmit={join}>
      <p className="small">Signed in. The vault is on the sync service: switch this device to it. Anything not sent from here yet comes along and merges.</p>
      {!hasPass && <input className="text-input" type="password" autoComplete="current-password" placeholder="Your passphrase" aria-label="Your passphrase" value={pass} onChange={(e) => setPass(e.target.value)} />}
      <button className="btn primary" type="submit" disabled={busy || (!hasPass && !pass)}>{busy ? "Switching…" : "Use it on this device"}</button>
      {err && <p className="form-error" role="alert">{err}</p>}
    </form>
  );
}

/** Signed in: devices (sessions), adding one, passkeys, the recovery code, signing out. */
function Devices() {
  const [sessions, setSessions] = useState<SessionInfo[] | null>(null);
  const [keys, setKeys] = useState<PasskeyInfo[] | null>(null);
  const [pair, setPair] = useState<{ code: string; minutes: number } | null>(null);
  const [adding, setAdding] = useState<Begun | null>(null);
  const [err, setErr] = useState("");
  const [n, setN] = useState(0);
  useEffect(() => {
    let live = true;
    Promise.all([listSessions(), listPasskeys()])
      .then(([s, k]) => { if (live) { setSessions(s); setKeys(k); } })
      .catch((e) => { if (live) setErr(msg(e)); });
    return () => { live = false; };
  }, [n]);
  const run = async (f: () => Promise<unknown>) => { setErr(""); try { await f(); setN((x) => x + 1); } catch (e) { setErr(msg(e)); } };

  // two taps, like setting up: the challenge first, then the passkey straight from the second tap (Safari)
  const makeIt = () => {
    const b = adding;
    setAdding(null);
    if (!freshChallenge(b)) { setErr("That took a while: try again."); return; }
    void run(async () => { await finishRegister(b, "add"); showToast("Passkey added"); });
  };
  return (
    <>
      <h4 className="hub-sub">Devices</h4>
      {sessions ? (
        <ul className="hub-list">
          {sessions.map((s) => (
            <li key={s.id}>
              <span><b>{s.name}</b>{s.current && <span className="muted"> · this device</span>}<br /><span className="muted small">Last seen {ago(s.used)}</span></span>
              {s.current
                ? <button type="button" className="btn ghost sm danger" onClick={async () => { if (await confirmAsk({ title: "Sign out on this device?", body: "It stops syncing. Its copy of the vault stays here; signing in again picks up from it.", ok: "Sign out" })) void signOutHere(); }}>Sign out</button>
                : <button type="button" className="btn ghost sm" onClick={async () => { if (await confirmAsk({ title: `Sign out ${s.name}?`, body: "It stops syncing until it signs in again. Its copy stays on it.", ok: "Sign out" })) void run(() => signOutSession(s.id)); }}>Sign out</button>}
            </li>
          ))}
        </ul>
      ) : !err && <p className="muted small">Loading…</p>}
      {pair ? (
        <div className="sub-form form-grid">
          <p className="small">On the other device, open Vault & sync → Sync service and type this code. It works once, for {pair.minutes} minutes.</p>
          <p className="hub-code" aria-label="Code for the other device">{pair.code}</p>
          <div className="btn-row"><button type="button" className="btn ghost sm" onClick={() => { setPair(null); setN((x) => x + 1); }}>Done</button></div>
        </div>
      ) : (
        <div className="btn-row"><button type="button" className="btn ghost sm" onClick={() => void run(async () => setPair(await pairCode()))}>Add a device with a code</button></div>
      )}

      <h4 className="hub-sub">Passkeys</h4>
      {keys && (
        <ul className="hub-list">
          {keys.map((k) => (
            <li key={k.id}>
              <span><b>{k.name}</b><br /><span className="muted small">Made {ago(k.created)}{k.used ? ` · used ${ago(k.used)}` : ""}</span></span>
              <button type="button" className="btn ghost sm" disabled={keys.length < 2} title={keys.length < 2 ? "The last passkey can't be removed" : undefined}
                onClick={async () => { if (await confirmAsk({ title: `Remove the passkey “${k.name}”?`, body: "It no longer signs in. Devices already signed in stay signed in.", ok: "Remove" })) void run(() => removePasskey(k.id)); }}>Remove</button>
            </li>
          ))}
        </ul>
      )}
      <div className="btn-row">
        {passkeysWork() && (adding
          ? <button type="button" className="btn primary sm" onClick={makeIt}>Make the passkey</button>
          : <button type="button" className="btn ghost sm" onClick={() => void run(async () => setAdding(await beginRegister(null)))}>Add a passkey here</button>)}
        <button type="button" className="btn ghost sm" onClick={async () => { if (await confirmAsk({ title: "Make a new recovery code?", body: "The old one stops working.", ok: "Make a new one" })) void run(async () => showRecoveryCode(await newRecoveryCode())); }}>New recovery code</button>
      </div>
      {err && <p className="form-error" role="alert">{err}</p>}
      <RollBack />
    </>
  );
}

/** The whole vault as it was at a time in the last 30 days (hub-sync's point-in-time recovery). */
function RollBack() {
  const [open, setOpen] = useState(false);
  const [when, setWhen] = useState("");
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  if (!open) return <button type="button" className="text-btn small" onClick={() => setOpen(true)}>Roll the whole vault back…</button>;
  const min = new Date(Date.now() - 30 * 86_400_000 + 3_600_000);
  const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  async function go(e: FormEvent) {
    e.preventDefault();
    const at = new Date(when).getTime();
    if (!(at > 0)) return;
    if (!(await confirmAsk({ title: `Roll the whole vault back to ${new Date(at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}?`, body: "Every note, on every device, goes back to how it was then: what was changed since goes back, what was made since goes. Changes not yet sent from a device are kept. For one note, use its Versions… instead.", ok: "Roll back" }))) return;
    setBusy(true); setErr("");
    try {
      await rollBackTo(at, code.trim());
      showToast("Rolled back: syncing again");
      setTimeout(() => void syncNow(true), 3000);
      setOpen(false);
    } catch (x) { setErr(msg(x)); } finally { setBusy(false); }
  }
  return (
    <form className="sub-form form-grid" onSubmit={go}>
      <p className="small">For when something went wrong everywhere. It needs the setup code (from hub-sync's setup).</p>
      <input className="text-input" type="datetime-local" aria-label="Roll back to" min={local(min)} max={local(new Date())} value={when} onChange={(e) => setWhen(e.target.value)} />
      <input className="text-input" autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="Setup code" aria-label="Setup code" value={code} onChange={(e) => setCode(e.target.value)} />
      <div className="btn-row">
        <button className="btn primary sm danger" type="submit" disabled={busy || !when || !code.trim()}>{busy ? "Rolling back…" : "Roll back"}</button>
        <button type="button" className="btn ghost sm" onClick={() => setOpen(false)}>Cancel</button>
      </div>
      {err && <p className="form-error" role="alert">{err}</p>}
    </form>
  );
}

/** Save from other apps → iPhone, on the sync service: the Shortcut posts to the capture inbox with a key that can only add. */
export function CaptureShortcutSteps() {
  const [key, setKey] = useState<string | null>(null);
  const [has, setHas] = useState<boolean | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let live = true;
    void import("../jobs/inbox").then((m) => m.hasCaptureKey()).then((v) => { if (live) setHas(v); }).catch(() => {});
    return () => { live = false; };
  }, []);
  const make = async () => {
    if (has && !(await confirmAsk({ title: "Make a new capture key?", body: "The Shortcut's old key stops working: paste the new one into it.", ok: "Make a new one" }))) return;
    setErr("");
    try { const m = await import("../jobs/inbox"); setKey(await m.newCaptureKey()); setHas(true); } catch (e) { setErr(msg(e)); }
  };
  return (
    <ol className="steps small">
      <li>In <b>Shortcuts</b>, make a new shortcut. Tap ⓘ → <i>Show in Share Sheet</i>; set it to receive <i>URLs</i> and <i>Safari web pages</i>.</li>
      <li>Add <b>Get Contents of URL</b>: <code>{HUB_SYNC_URL}/inbox</code>. Method <i>POST</i>; header <code>Authorization</code> = <code>Bearer</code> + the capture key; Request Body <i>JSON</i> with <code>url</code> = <i>Shortcut Input</i>.
        <div className="btn-row">
          <button type="button" className="btn ghost sm" onClick={() => void make()}>{has ? "New capture key" : "Make the capture key"}</button>
        </div>
        {key && (
          <div className="sub-form form-grid">
            <p className="small">The capture key, shown only now. It can only add links to the inbox: it can't read anything.</p>
            <p className="hub-code" aria-label="Capture key">{key}</p>
            <div className="btn-row"><button type="button" className="btn ghost sm" onClick={() => void navigator.clipboard.writeText(`Bearer ${key}`).then(() => showToast("Copied with “Bearer ” in front"))}>Copy for the header</button></div>
          </div>
        )}
        {err && <p className="form-error" role="alert">{err}</p>}
      </li>
      <li>Add <b>Show Notification</b>: <i>Saved</i>. The link waits on your sync service until a device opens the app, which files it in the Inbox and fills it in.</li>
    </ol>
  );
}
