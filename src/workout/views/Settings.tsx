/* #train/settings: Training's own settings. The Garmin watch (the gist token on this device, the watch's files), and
   a backup file of the training data (Workout Path's format). */
import { useRef, useState, type FormEvent } from "react";
import { exportBackup, importBackup, readBackup } from "../lib/backup";
import { getState } from "../state/store";
import { connectGist, forgetGist, GistError, TOKEN_URL, useGist, watchAddress } from "../state/gist";
import { sendWatchNow, startWatchSync, useWatchStatus } from "../state/watchSync";
import { confirmAsk } from "../../lib/confirm";
import { IconExternal } from "../components/Icons";

const when = (t: number) => new Date(t).toLocaleString(undefined, { day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });

/** The gist token for this device: Workout Path's own (classic, gist scope). */
function TokenForm() {
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const connect = async (t: string) => {
    setBusy(true); setErr("");
    try { await connectGist(t); setToken(""); startWatchSync(); void sendWatchNow(true); } catch (x) { setErr(x instanceof GistError ? x.message : String(x)); } finally { setBusy(false); }
  };
  const submit = (e: FormEvent) => { e.preventDefault(); if (token.trim()) void connect(token); };
  return (
    <>
      <p className="muted small">
        The watch's files live in a private gist. Paste its token (a classic token with the <code>gist</code> scope) once on each
        device that should update them. It stays on this device.
      </p>
      <form className="token-form" onSubmit={submit}>
        <input type="password" autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder="ghp_…" aria-label="Gist token"
          value={token} onChange={(e) => setToken(e.target.value)} />
        <button className="btn" type="submit" disabled={busy || !token.trim()}>{busy ? "Connecting…" : "Connect"}</button>
      </form>
      <a className="link" href={TOKEN_URL} target="_blank" rel="noopener">Make a new token on GitHub <IconExternal /></a>
      {err && <p className="form-error" role="alert">{err}</p>}
    </>
  );
}

function BackupCard() {
  const file = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState("");

  async function onFile(f?: File) {
    if (!f) return;
    try {
      const b = await readBackup(f);
      const when = b.exportedAt ? new Date(b.exportedAt).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : "an unknown date";
      const ok = await confirmAsk({
        title: "Merge this backup?",
        body: `From ${when}: ${b.workouts} workouts, ${b.routines} routines, ${b.sessions} saved workouts. Nothing here is removed; for anything in both, the newer edit is kept.`,
        ok: "Merge",
      });
      if (!ok) return;
      const count = () => { const s = getState(); return { w: s.workouts.filter((w) => !w.deletedAt).length, s: s.sessions.length, r: s.routines.filter((r) => !r.deletedAt).length }; };
      const a = count();
      importBackup(b);
      const c = count();
      const added = [
        c.w - a.w && `${c.w - a.w} ${c.w - a.w === 1 ? "workout" : "workouts"}`,
        c.r - a.r && `${c.r - a.r} ${c.r - a.r === 1 ? "routine" : "routines"}`,
        c.s - a.s && `${c.s - a.s} saved ${c.s - a.s === 1 ? "workout" : "workouts"}`,
      ].filter(Boolean);
      setNote(added.length ? `Backup merged: ${added.join(", ")} added.` : "Backup merged. Everything in it was already here.");
    } catch (x) {
      setNote((x as Error).message);
    } finally {
      if (file.current) file.current.value = "";
    }
  }

  return (
    <section className="card">
      <h2>Backup file</h2>
      <p className="muted small">Workouts, routines, exercises, notes and history as one JSON file, in Workout Path's backup format. Importing merges it in; nothing here is removed.</p>
      <div className="row-btns">
        <button type="button" className="btn" onClick={() => void exportBackup().then((r) => setNote(r === "downloaded" ? "Backup downloaded to your Downloads folder." : r === "shared" ? "Backup shared." : ""))}>Export backup</button>
        <button type="button" className="btn ghost" onClick={() => file.current?.click()}>Import backup…</button>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => void onFile(e.target.files?.[0])} />
      </div>
      {note && <p className="small" role="status">{note}</p>}
    </section>
  );
}

/** The Garmin watch's files, written from devices with the gist token. */
function WatchCard() {
  const gist = useGist();
  const st = useWatchStatus();
  const [copied, setCopied] = useState(false);
  const url = watchAddress(gist);
  const copy = async () => { if (!url) return; try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* select it by hand */ } };
  return (
    <section className="card">
      <h2>Garmin watch</h2>
      <p className="muted small">The watch app downloads your workouts and routines from the gist when you choose Update on the watch; Training writes them there by itself a moment after a change, from devices with the gist token.</p>
      {!gist?.gistId ? <TokenForm /> : (
        <>
          <p className="small" role="status">
            {st.kind === "busy" ? "Updating the watch's files…"
              : st.kind === "waiting" ? st.text ?? "Changes waiting to go to the watch's files…"
              : st.kind === "error" ? st.text
              : st.at ? `Watch files up to date (${when(st.at)}).` : "Watch files up to date."}
          </p>
          {url && (
            <div className="watch-address">
              <span className="muted small">Watch app address (already in the watch's settings: Connect IQ app on the phone → Workout Path → Settings):</span>
              <code className="small">{url}</code>
              <button type="button" className="btn ghost" onClick={() => void copy()}>{copied ? "Copied" : "Copy"}</button>
            </div>
          )}
          <p className="muted small">
            Gist token on this device{gist.owner ? <> ({gist.owner})</> : null}.{" "}
            <button type="button" className="text-btn" onClick={() => { void confirmAsk({ title: "Forget the gist token on this device?", body: "This device stops updating the watch's files; others with the token still do.", ok: "Forget", danger: true }).then((ok) => { if (ok) { forgetGist(); void sendWatchNow(); } }); }}>Forget it</button>
          </p>
        </>
      )}
    </section>
  );
}

export function TrainSettings() {
  return (
    <div className="today">
      <header className="page-head">
        <p className="eyebrow">Training</p>
        <h1 className="display">Settings</h1>
      </header>
      <WatchCard />
      <BackupCard />
    </div>
  );
}
