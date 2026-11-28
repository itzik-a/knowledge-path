/* #train/settings: Training's own settings. Workout Path (its gist token on this device, bringing its data in),
   and a backup file of the training data (Workout Path's format, so either app reads it). */
import { useRef, useState, type FormEvent } from "react";
import { exportBackup, importBackup, readBackup } from "../lib/backup";
import { getState, importWorkoutPath, useAppState, type AppState } from "../state/store";
import { connectGist, forgetGist, GistError, readWorkoutPath, TOKEN_URL, useGist, watchAddress, workoutPathToken } from "../state/gist";
import { sendWatchNow, startWatchSync, switchOver, undoSwitchOver, useWatchStatus } from "../state/watchSync";
import { confirmAsk } from "../../lib/confirm";
import { IconExternal } from "../components/Icons";

const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const countOf = (s: AppState) => ({
  workouts: s.workouts.filter((w) => !w.deletedAt).length,
  routines: s.routines.filter((r) => !r.deletedAt).length,
  sessions: s.sessions.length,
  notes: Object.values(s.exerciseNotes).filter((n) => n.note || n.links?.length).length,
});
const when = (t: number) => new Date(t).toLocaleString(undefined, { day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });

/** The gist token for this device: Workout Path's own (classic, gist scope). */
function TokenForm() {
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const theirs = workoutPathToken();
  const connect = async (t: string) => {
    setBusy(true); setErr("");
    try { await connectGist(t); setToken(""); startWatchSync(); } catch (x) { setErr(x instanceof GistError ? x.message : String(x)); } finally { setBusy(false); }
  };
  const submit = (e: FormEvent) => { e.preventDefault(); if (token.trim()) void connect(token); };
  return (
    <>
      <p className="muted small">
        Workout Path keeps everything in a private gist. Paste the token it uses (a classic token with the <code>gist</code> scope),
        once on each device that should reach the gist. It stays on this device.
      </p>
      {theirs && (
        <button type="button" className="btn primary" disabled={busy} onClick={() => void connect(theirs)}>Use the token Workout Path saved in this browser</button>
      )}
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

function WorkoutPathCard() {
  const s = useAppState();
  const gist = useGist();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const bringIn = async () => {
    setBusy(true); setNote("");
    try {
      const wp = await readWorkoutPath();
      const c = countOf(wp);
      const ok = await confirmAsk({
        title: s.importedAt ? "Bring in Workout Path's changes?" : "Bring in Workout Path?",
        body: `It has ${plural(c.workouts, "workout")}, ${plural(c.routines, "routine")}, ${plural(c.sessions, "saved workout")} and ${plural(c.notes, "exercise note")}. `
          + "They're merged with what's here: for anything in both, the newer edit is kept, and nothing here is removed. Exercise notes become notes in Training/Exercises.",
        ok: "Bring in",
      });
      if (!ok) return;
      const a = countOf(getState());
      const next = importWorkoutPath(wp);
      const b = countOf(next);
      const added = [
        b.workouts - a.workouts && plural(b.workouts - a.workouts, "workout"),
        b.routines - a.routines && plural(b.routines - a.routines, "routine"),
        b.sessions - a.sessions && plural(b.sessions - a.sessions, "saved workout"),
        b.notes - a.notes && plural(b.notes - a.notes, "exercise note"),
      ].filter(Boolean);
      setNote(added.length ? `Brought in: ${added.join(", ")} new here.` : "Brought in. Nothing new: it was all here already (newer edits kept).");
    } catch (x) {
      setNote(x instanceof GistError ? x.message : String(x));
    } finally { setBusy(false); }
  };
  const doSwitch = async () => {
    const ok = await confirmAsk({
      title: "Switch over to Training?",
      body: "Workout Path's latest is brought in once more. Then Workout Path shows \"Moved to Knowledge Hub\" and stops changing anything, "
        + "and Training writes the Garmin watch's files from now on (the watch keeps its address). You can undo this here.",
      ok: "Switch over",
    });
    if (!ok) return;
    setBusy(true); setNote("");
    try { await switchOver(); setNote("Switched over. Training is where workouts live now."); }
    catch (x) { setNote(x instanceof GistError ? x.message : String(x)); }
    finally { setBusy(false); }
  };
  if (s.switchedAt) return null;
  return (
    <section className="card">
      <h2>Workout Path</h2>
      {!gist?.gistId ? <TokenForm /> : (
        <>
          <p className="muted small">
            {s.importedAt ? <>Last brought in {when(s.importedAt)}. </> : null}
            Bringing it in merges Workout Path's workouts, routines, history and exercise notes into Training. It can be done again
            to catch up while you still use Workout Path; nothing here is removed.
          </p>
          <div className="row-btns">
            <button type="button" className="btn primary" disabled={busy} onClick={() => void bringIn()}>
              {busy ? "Reading the gist…" : s.importedAt ? "Bring in changes again" : "Bring in Workout Path"}
            </button>
          </div>
          {s.importedAt && (
            <>
              <h3 className="train-sub">Switch over</h3>
              <p className="muted small">
                When Training has everything you need: Workout Path stops (it shows where things moved and changes nothing more) and
                Training keeps the Garmin watch up to date instead.
              </p>
              <div className="row-btns"><button type="button" className="btn" disabled={busy} onClick={() => void doSwitch()}>Switch over to Training</button></div>
            </>
          )}
        </>
      )}
      {gist?.gistId && (
        <p className="muted small">
          Gist token on this device{gist.owner ? <> ({gist.owner})</> : null}.{" "}
          <button type="button" className="text-btn" onClick={() => { void confirmAsk({ title: "Forget the gist token on this device?", body: "Training's data stays in the vault. Paste the token again to bring in more or to update the watch.", ok: "Forget", danger: true }).then((ok) => { if (ok) forgetGist(); }); }}>Forget it</button>
        </p>
      )}
      {note && <p className="small" role="status">{note}</p>}
    </section>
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

/** After the switch-over: the Garmin watch's files, written from devices with the gist token. */
function WatchCard() {
  const s = useAppState();
  const gist = useGist();
  const st = useWatchStatus();
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState("");
  if (!s.switchedAt) return null;
  const url = watchAddress(gist);
  const copy = async () => { if (!url) return; try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* select it by hand */ } };
  const undo = async () => {
    const ok = await confirmAsk({ title: "Undo the switch-over?", body: "Workout Path works again and writes the watch's files itself; Training stops writing them. What's in Training stays.", ok: "Undo the switch-over", danger: true });
    if (!ok) return;
    try { await undoSwitchOver(); setNote("Workout Path is back in charge of the watch."); } catch (x) { setNote(x instanceof GistError ? x.message : String(x)); }
  };
  return (
    <section className="card">
      <h2>Garmin watch</h2>
      <p className="muted small">Moved over from Workout Path on {when(s.switchedAt)}. The watch app downloads your workouts and routines from the gist; Training updates them there a moment after a change, from devices with the gist token.</p>
      {!gist?.gistId ? <TokenForm /> : (
        <>
          <p className="small" role="status">
            {st.kind === "busy" ? "Updating the watch's files…"
              : st.kind === "waiting" ? st.text ?? "Changes waiting to go to the watch's files…"
              : st.kind === "error" ? st.text
              : st.at ? `Watch files up to date (${when(st.at)}).` : "Watch files up to date."}
          </p>
          <div className="row-btns">
            <button type="button" className="btn" disabled={st.kind === "busy"} onClick={() => void sendWatchNow(true)}>Update the watch now</button>
          </div>
          {url && (
            <div className="watch-address">
              <span className="muted small">Watch app address (already in the watch's settings: Connect IQ app on the phone → Workout Path → Settings):</span>
              <code className="small">{url}</code>
              <button type="button" className="btn ghost" onClick={() => void copy()}>{copied ? "Copied" : "Copy"}</button>
            </div>
          )}
          <p className="muted small">
            Gist token on this device{gist.owner ? <> ({gist.owner})</> : null}.{" "}
            <button type="button" className="text-btn" onClick={() => { void confirmAsk({ title: "Forget the gist token on this device?", body: "This device stops updating the watch's files; others with the token still do.", ok: "Forget", danger: true }).then((ok) => { if (ok) forgetGist(); }); }}>Forget it</button>
            {" · "}<button type="button" className="text-btn" onClick={() => void undo()}>Undo the switch-over</button>
          </p>
        </>
      )}
      {note && <p className="small" role="status">{note}</p>}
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
      <WorkoutPathCard />
      <WatchCard />
      <BackupCard />
    </div>
  );
}
