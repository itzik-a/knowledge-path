/* Private notes: the passphrase form (in Vault & settings, and as its own sheet when a note is made private
   before this device has one), and what a private note shows while this device can't read it. */
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { filesReport, mb, removeUnused, useFilesVersion, type FilesReport } from "../state/attachments";
import { showToast } from "../lib/toast";
import { confirmAsk } from "../lib/confirm";
import { useNoteLock } from "../lib/notelock";
import { useHasPassphrase } from "../lib/passphrase";
import { openSheet } from "../lib/sheets";
import { changePassphrase, enterPassphrase, lockDevice, MIN_PASSPHRASE, sealedHere, setPrivate } from "../state/privacy";
import { leftOpen, lockLeft } from "../state/lockparts";
import { useImagesVersion } from "../state/images";
import { kindOf } from "../../shared/vault.ts";
import { useIndex } from "../state/store";
import { IconLock } from "./Icons";
import { FoodLockLine, NoteLockSettings, NotePin } from "./NoteLock";
import { Sheet } from "./ui";

/** `then`: a note to make private once the passphrase is set. */
export function PrivateSheet({ then, onClose }: { then?: string; onClose: () => void }) {
  return (
    <Sheet title="Locked notes" onClose={onClose}>
      <PrivateForm then={then} />
    </Sheet>
  );
}

export function PrivateForm({ then }: { then?: string }) {
  const ix = useIndex();
  const has = useHasPassphrase();
  const pinLock = useNoteLock();
  const [changing, setChanging] = useState(false);
  const [newer, setNewer] = useState(false);
  const form = useRef<HTMLDivElement>(null);
  const sealed = sealedHere().filter((r) => kindOf(r.path) !== "food").length;
  const count = [...ix.docs.values()].filter((d) => d.private && d.kind !== "food").length;
  const notes = (n: number) => (n === 1 ? "1 locked note" : `${n} locked notes`);
  const done = (dlg: HTMLDialogElement | null) => { if (then) { void setPrivate(then, true); dlg?.close(); } };

  if (pinLock === "locked") {
    return (
      <div ref={form}>
        <NotePin then={then} onOpened={() => done(form.current?.closest("dialog") ?? null)}>
          <p className="small"><IconLock className="inline-icon" /> {then ? "Your locked notes are locked. Open them to lock this one too." : count ? `${notes(count)}, locked on this device.` : "Locked notes are locked on this device."}</p>
        </NotePin>
      </div>
    );
  }
  if (has && !changing) {
    return (
      <>
        {pinLock === "open"
          ? <p className="small"><IconLock className="inline-icon" /> {count ? `${notes(count)}, open now` : "Locked notes are open now"}. On this device they're always kept encrypted, and in the vault, an export and Obsidian they're encrypted with your passphrase.</p>
          : <p className="small"><IconLock className="inline-icon" /> {count ? `${notes(count)}, readable on this device` : "Locked notes are readable on this device"} because it has your passphrase. A device without it, an export and Obsidian without the passphrase see only encrypted text.</p>}
        {sealed > 0 && (
          <>
            <p className="small">{notes(sealed)} here {sealed === 1 ? "was" : "were"} encrypted with another passphrase and can't be read.{" "}
              {!newer && <button type="button" className="link-btn" onClick={() => setNewer(true)}>Type that passphrase</button>}</p>
            {newer && <PassForm confirm={false} ok="Use it on this device" onCancel={() => setNewer(false)} onSubmit={async (pass) => {
              if (!(await enterPassphrase(pass))) return "That passphrase doesn't open them.";
              setNewer(false);
              return null;
            }} />}
          </>
        )}
        <LockedFiles />
        <LeftOpen />
        <FoodLockLine />
        {pinLock === "open" ? <NoteLockSettings /> : (
          <div className="row-between">
            <span className="small">A PIN or Face ID can keep them locked on this device too.</span>
            <button type="button" className="btn primary sm" onClick={() => openSheet({ kind: "noteLock" })}>PIN lock…</button>
          </div>
        )}
        <div className="dlg-actions">
          <button type="button" className="btn" onClick={() => setChanging(true)}>Change passphrase</button>
          {pinLock === "off" && <button type="button" className="btn ghost danger" onClick={async () => {
            if (await confirmAsk({ title: "Forget the passphrase on this device?", body: "Locked notes and files stay encrypted here until you type it again.", ok: "Forget it" })) void lockDevice();
          }}>Forget the passphrase here</button>}
        </div>
      </>
    );
  }
  if (!has && sealed) {
    return (
      <>
        <p className="small">{notes(sealed)} came from your vault encrypted. Type your passphrase to read and edit {sealed === 1 ? "it" : "them"} on this device.</p>
        <PassForm confirm={false} ok="Open them" onSubmit={async (pass, dlg) => {
          if (!(await enterPassphrase(pass))) return "That passphrase doesn't open them.";
          done(dlg);
          return null;
        }} />
      </>
    );
  }
  return (
    <>
      {changing ? (
        <p className="small">Every locked note goes to the vault again, encrypted with the new passphrase, and the key of your locked files is wrapped with it (the files stay as they are). Your other devices then need the new one.</p>
      ) : (
        <>
          <p className="small">
            Your whole vault is encrypted on the sync service. Locking a note goes further: its text and title are encrypted with your
            passphrase, so only a device where you've typed it can read the note, an export keeps it encrypted, and Claude and Google
            voices leave it out. Choose a passphrase, and type the same one on each of your devices.
          </p>
          <p className="small"><b>Nothing can recover a lost passphrase:</b> keep it in your password manager.</p>
          <p className="muted small">
            Its earlier versions from before it was locked stay in the vault's history (sealed on the sync service; readable in the old
            GitHub copy). In Obsidian, the Meld Encrypt plugin opens locked notes with the same passphrase.
          </p>
          <p className="muted small">The passphrase also locks the files you attach to notes and the pictures in locked notes: they're always encrypted, on this device too, and open only while they're shown.</p>
        </>
      )}
      <PassForm confirm ok={changing ? "Change passphrase" : then ? "Lock the note" : "Save passphrase"} onCancel={changing ? () => setChanging(false) : undefined}
        onSubmit={async (pass, dlg) => {
          if (changing) {
            try { await changePassphrase(pass); } catch (e) { return `The passphrase hasn't changed: ${(e as Error).message}.`; }
            setChanging(false);
            return null;
          }
          if (!(await enterPassphrase(pass))) return "That passphrase doesn't open the locked notes or files in your vault.";
          done(dlg);
          return null;
        }} />
    </>
  );
}

function PassForm({ confirm, ok, onSubmit, onCancel }: {
  confirm: boolean; ok: string; onCancel?: () => void;
  /** An error to show, or null when it worked. */
  onSubmit: (pass: string, dialog: HTMLDialogElement | null) => Promise<string | null>;
}) {
  const [pass, setPass] = useState("");
  const [again, setAgain] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const short = confirm && pass.length > 0 && pass.length < MIN_PASSPHRASE;
  const differ = confirm && again.length > 0 && again !== pass;
  const ready = confirm ? pass.length >= MIN_PASSPHRASE && again === pass : !!pass;

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!ready || busy) return;
    const dialog = e.currentTarget.closest("dialog"); // now: the form may be gone once the passphrase is saved
    setBusy(true); setErr("");
    const msg = await onSubmit(pass, dialog);
    setBusy(false);
    if (msg) setErr(msg); else { setPass(""); setAgain(""); }
  }

  return (
    <form className="form-grid" onSubmit={submit}>
      <input className="text-input" type="password" autoComplete={confirm ? "new-password" : "current-password"} autoCapitalize="off" spellCheck={false}
        data-autofocus placeholder="Passphrase" aria-label="Passphrase" aria-invalid={short || !!err} value={pass} onChange={(e) => { setPass(e.target.value); setErr(""); }} />
      {confirm && (
        <input className="text-input" type="password" autoComplete="new-password" autoCapitalize="off" spellCheck={false}
          placeholder="The same again" aria-label="Passphrase again" aria-invalid={differ} value={again} onChange={(e) => setAgain(e.target.value)} />
      )}
      {short && <p className="muted small">At least {MIN_PASSPHRASE} characters; a few words is best.</p>}
      {differ && <p className="form-error">The two don't match.</p>}
      {err && <p className="form-error" role="alert">{err}</p>}
      <div className={onCancel ? "dlg-actions row" : "dlg-actions"}>
        {onCancel && <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>}
        <button className="btn primary" type="submit" disabled={!ready || busy}>{busy ? "Working…" : ok}</button>
      </div>
    </form>
  );
}

/** What locked notes left readable: pictures, an essay's snapshots and the coach's feedback, locked before those went
    along with a note (until 2026-12-25), or a picture that couldn't be downloaded then. */
function LeftOpen() {
  const ix = useIndex();
  const v = useImagesVersion();
  const [busy, setBusy] = useState(false);
  const left = useMemo(() => leftOpen(), [ix, v]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!left.pages.length) return null;
  const what = [
    left.pictures && `${left.pictures} ${left.pictures === 1 ? "picture" : "pictures"}`,
    left.files && `${left.files} ${left.files === 1 ? "snapshot or feedback file" : "snapshots and feedback files"}`,
  ].filter(Boolean).join(" and ");
  return (
    <div className="row-between">
      <span className="small">{what} of your locked notes {left.pictures + left.files === 1 ? "isn't" : "aren't"} locked yet.</span>
      <button type="button" className="btn ghost sm" disabled={busy} onClick={() => { setBusy(true); void lockLeft().finally(() => setBusy(false)); }}>{busy ? "Locking…" : left.pictures + left.files === 1 ? "Lock it too" : "Lock them too"}</button>
    </div>
  );
}

/** In place of a private note's text while this device can't read it. */
export function LockedBody() {
  if (useNoteLock() === "locked") {
    return (
      <div className="locked-body">
        <NotePin focus={false}><IconLock /><p className="small">This note is locked.</p></NotePin>
      </div>
    );
  }
  return (
    <div className="locked-body">
      <IconLock />
      <p className="small">This note is locked. Its text is encrypted, and this device doesn't have the passphrase yet.</p>
      <button type="button" className="btn sm" onClick={() => openSheet({ kind: "private" })}>Enter passphrase</button>
    </div>
  );
}

/** How many locked files there are, what waits to go to the vault, and files no note uses any more. */
function LockedFiles() {
  const v = useFilesVersion();
  const [r, setR] = useState<FilesReport | null>(null);
  useEffect(() => { let alive = true; void filesReport().then((x) => { if (alive) setR(x); }); return () => { alive = false; }; }, [v]);
  if (!r || !r.count) return null;
  const files = (n: number) => (n === 1 ? "1 locked file" : `${n} locked files`);
  return (
    <>
      <p className="small">
        <IconLock className="inline-icon" /> {files(r.count)} attached to notes{r.here ? `, ${r.here === r.count ? "all" : r.here} kept here (${mb(r.bytes)}, still encrypted)` : ""}.
        {r.waiting > 0 && ` ${r.waiting === 1 ? "One waits" : `${r.waiting} wait`} to go to the vault.`}
      </p>
      {r.unused.length > 0 && (
        <p className="small">
          {r.unused.length === 1 ? "One isn't" : `${r.unused.length} aren't`} in any note any more.{" "}
          <button type="button" className="link-btn" onClick={async () => {
            if (!(await confirmAsk({ title: `Delete ${files(r.unused.length)} no note uses?`, body: "They're deleted from the vault and this device. You can undo for a few seconds after.", ok: "Delete" }))) return;
            const undo = await removeUnused(r.unused);
            showToast(`Deleted ${files(r.unused.length)}`, { label: "Undo", run: undo });
          }}>Delete {r.unused.length === 1 ? "it" : "them"}</button>
        </p>
      )}
    </>
  );
}
