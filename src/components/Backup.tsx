/* Vault & sync → Backup (on the sync service): Back up now, Restore from a backup (src/state/backup.ts), and Export as
   Markdown; Backup and more → Export backup and Import backup, one plain .json (src/state/exportmd.ts). The file is
   made first, then Save hands it over from its own tap (iOS opens the share sheet only from a tap). */
import { useRef, useState, type FormEvent } from "react";
import { ago } from "../lib/dates";
import { confirmAsk } from "../lib/confirm";
import { handOver } from "../lib/handover";
import { showToast } from "../lib/toast";
import { backupMade, lastBackup, makeBackup, openBackup, restoreBackup, type Opened } from "../state/backup";
import { exportJson, exportMarkdown, openJson, type Exported } from "../state/exportmd";
import { mb } from "../state/pdfs";
import { NeedsNotes } from "./NoteLock";
import { Switch } from "./ui";
import { useNoteLock } from "../lib/notelock";

const msg = (e: unknown) => (e as Error)?.message || String(e);

export function BackupSection() {
  const [withFiles, setWithFiles] = useState(false);
  const [busy, setBusy] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState("");
  const locked = useNoteLock() === "locked";
  const [last, setLast] = useState(lastBackup());
  const [pick, setPick] = useState<File | null>(null);
  const [pass, setPass] = useState("");
  const input = useRef<HTMLInputElement>(null);

  async function make() {
    setErr(""); setFile(null); setBusy("Gathering");
    try { setFile(await makeBackup(withFiles, setBusy)); } catch (e) { setErr(msg(e)); } finally { setBusy(""); }
  }
  async function save() {
    if (!file) return;
    if (!(await handOver(file))) return;
    backupMade(); setLast(Date.now()); setFile(null);
    showToast("Backup saved");
  }
  async function restore(f: File, typed?: string) {
    setErr("");
    try {
      const o = await openBackup(f, typed ?? undefined);
      if (!o) { setPick(f); if (typed) setErr("That passphrase doesn't open this backup."); return; }
      setPick(null); setPass("");
      await apply(o);
    } catch (e) { setErr(msg(e)); }
    finally { if (input.current) input.current.value = ""; }
  }
  async function apply(o: Opened) {
    const n = o.add.length + o.change.length + o.bigAdd.length;
    if (!n) { showToast("This device already has everything in that backup"); return; }
    const parts = [o.add.length && `add ${o.add.length} files`, o.change.length && `put back ${o.change.length} as they were then`, o.bigAdd.length && `send ${o.bigAdd.length} PDFs and files`].filter(Boolean).join(", ");
    if (!(await confirmAsk({ title: `Restore the backup from ${new Date(o.at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}?`, body: `It will ${parts}. Files made since are kept.`, ok: "Restore", danger: false }))) return;
    setBusy("Restoring");
    try {
      const undo = await restoreBackup(o, setBusy);
      showToast("Backup restored", { label: "Undo", run: undo });
    } catch (e) { setErr(msg(e)); } finally { setBusy(""); }
  }

  return (
    <>
      <h4 className="hub-sub" id="backup-title">Backup</h4>
      <p className="muted small">A copy of the whole vault outside Cloudflare: to Files or iCloud Drive on the iPhone and iPad, to Downloads on the Mac (Time Machine keeps it). It's sealed: it opens with your passphrase. {last ? `Last one, on any device: ${ago(last)}.` : "None made yet."}</p>
      <label className="row-between small"><span>With PDFs and files</span><Switch on={withFiles} onChange={setWithFiles} label="With PDFs and files" /></label>
      <div className="btn-row">
        {file
          ? <button type="button" className="btn primary sm" onClick={() => void save()}>Save the backup ({mb(file.size)})</button>
          : <button type="button" className="btn primary sm" disabled={!!busy} onClick={() => void make()}>{busy ? `${busy}…` : "Back up now"}</button>}
        <button type="button" className="btn ghost sm" disabled={!!busy || locked} onClick={() => input.current?.click()}>Restore from a backup</button>
        <input ref={input} type="file" accept=".khbackup,application/octet-stream" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void restore(f); }} />
      </div>
      {locked && <p className="muted small">To restore one, open your locked notes first.</p>}
      {pick && (
        <form className="form-grid" onSubmit={(e: FormEvent) => { e.preventDefault(); void restore(pick, pass); }}>
          <input className="text-input" type="password" autoComplete="current-password" placeholder="The passphrase it was made with" aria-label="Passphrase" value={pass} onChange={(e) => setPass(e.target.value)} />
          <button className="btn ghost sm" type="submit" disabled={!pass}>Open it</button>
        </form>
      )}
      {err && <p className="form-error" role="alert">{err}</p>}
    </>
  );
}

/** What an export has in it, and the locked notes that had to stay out. */
function InExport({ made }: { made: Exported }) {
  return (
    <p className="small" role="status">
      {made.files} files{made.locked ? `, ${made.locked} of them locked` : ""}.
      {made.left.length > 0 && ` ${made.left.length} locked ${made.left.length === 1 ? "note isn't" : "notes aren't"} in it: this device has no passphrase to keep ${made.left.length === 1 ? "it" : "them"} locked.`}
    </p>
  );
}

/** Backup and more: every note in one .json, and what's missing here put back from one. */
export function JsonBackup() {
  const [made, setMade] = useState<Exported | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const locked = useNoteLock() === "locked";
  const input = useRef<HTMLInputElement>(null);

  async function make() {
    setNote(""); setBusy(true);
    try { setMade(await exportJson()); } catch (e) { setNote(msg(e)); } finally { setBusy(false); }
  }
  async function save() {
    if (!made || !(await handOver(made.file))) return;
    setMade(null); setNote("Backup saved.");
  }
  async function bringIn(f: File) {
    setNote("");
    try {
      const o = await openJson(await f.text());
      if (!(await confirmAsk({ title: `Add ${o.missing} files from the backup?`, body: o.differ ? `${o.differ} files that are here with other text are left as they are.` : undefined, ok: "Add", danger: false }))) return;
      o.add();
      setNote(`Added ${o.missing} files.`);
    } catch (e) { setNote(msg(e)); }
    finally { if (input.current) input.current.value = ""; }
  }

  return (
    <>
      <p className="muted small">A backup is one JSON file with every note, for Files or iCloud Drive. Locked notes stay locked in it; the rest is readable, so keep it somewhere private. The sync service keeps earlier versions too (Versions… in a note's menu).</p>
      <NeedsNotes why="Your locked notes and the food log go into a backup encrypted. Open them first." />
      {made && <InExport made={made} />}
      <div className="dlg-actions row">
        {made
          ? <button type="button" className="btn primary" onClick={() => void save()}>Save the backup ({mb(made.file.size)})</button>
          : <button type="button" className="btn" disabled={busy || locked} onClick={() => void make()}>{busy ? "Gathering…" : "Export backup"}</button>}
        <button type="button" className="btn ghost" disabled={locked} onClick={() => input.current?.click()}>Import backup</button>
        <input ref={input} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void bringIn(f); }} />
      </div>
      {note && <p className="small" role="status">{note}</p>}
    </>
  );
}

/** Vault & sync → Export as Markdown (src/state/exportmd.ts): made first, then Save from its own tap. */
export function ExportSection() {
  const [withFiles, setWithFiles] = useState(false);
  const [busy, setBusy] = useState("");
  const [made, setMade] = useState<Exported | null>(null);
  const [err, setErr] = useState("");
  const locked = useNoteLock() === "locked";

  async function make() {
    setErr(""); setMade(null); setBusy("Gathering");
    try { setMade(await exportMarkdown(withFiles, setBusy)); } catch (e) { setErr(msg(e)); } finally { setBusy(""); }
  }
  async function save() {
    if (!made) return;
    if (!(await handOver(made.file))) return;
    setMade(null);
    showToast("Export saved");
  }

  return (
    <>
      <h4 className="hub-sub">Export as Markdown</h4>
      <p className="muted small">Every note as a plain .md file in its folders, in a .zip, to open in Obsidian or any editor. Locked notes stay locked (Obsidian's Meld Encrypt plugin opens them with your passphrase); everything else in it is readable, so keep the file somewhere private.</p>
      <label className="row-between small"><span>With PDFs and files</span><Switch on={withFiles} onChange={setWithFiles} label="Export with PDFs and files" /></label>
      <NeedsNotes why="Your locked notes and the food log go into an export encrypted. Open them first." />
      {made && <InExport made={made} />}
      <div className="btn-row">
        {made
          ? <button type="button" className="btn primary sm" onClick={() => void save()}>Save the export ({mb(made.file.size)})</button>
          : <button type="button" className="btn ghost sm" disabled={!!busy || locked} onClick={() => void make()}>{busy ? `${busy}…` : "Export as Markdown"}</button>}
      </div>
      {err && <p className="form-error" role="alert">{err}</p>}
    </>
  );
}
