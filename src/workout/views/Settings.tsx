/* #train/settings: Training's own settings. A backup file of the training data (Workout Path's format, so either
   app reads it). */
import { useRef, useState } from "react";
import { exportBackup, importBackup, readBackup } from "../lib/backup";
import { getState } from "../state/store";
import { confirmAsk } from "../../lib/confirm";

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

export function TrainSettings() {
  return (
    <div className="today">
      <header className="page-head">
        <p className="eyebrow">Training</p>
        <h1 className="display">Settings</h1>
      </header>
      <BackupCard />
    </div>
  );
}
