/* A file's earlier versions on the sync service (sheet `{ kind: "versions", path }`, from More → Versions…).
   PLAN.md §43, milestone 176; src/state/history.ts. Deleted files are DeletedFiles.tsx. */
import { useEffect, useMemo, useState } from "react";
import { diffCounts, wordDiff } from "../../shared/essay.ts";
import { restoreVersion, versionText, versionsOf, type VersionInfo } from "../state/history";
import { readFile, useVault } from "../state/store";
import { Sheet } from "./ui";

const when = (t: number) => new Date(t).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const nameOf = (p: string) => p.split("/").pop()!.replace(/\.md$/, "");
const msg = (e: unknown) => (e as Error)?.message || String(e);

export function VersionsSheet({ path, onClose }: { path: string; onClose: () => void }) {
  useVault();
  const [list, setList] = useState<VersionInfo[] | null>(null);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState<VersionInfo | null>(null);
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    versionsOf(path).then((v) => { if (live) setList(v); }).catch((e) => { if (live) setErr(msg(e)); });
    return () => { live = false; };
  }, [path]);
  useEffect(() => {
    setText(null);
    if (!open) return;
    let live = true;
    versionText(path, open.ver).then((t) => { if (live) setText(t); }).catch((e) => { if (live) setErr(msg(e)); });
    return () => { live = false; };
  }, [path, open?.ver]);
  const now = readFile(path) ?? "";
  const parts = useMemo(() => (text == null ? [] : wordDiff(text, now)), [text, now]);
  const counts = diffCounts(parts);

  return (
    <Sheet title={open ? when(open.at) : `Versions of ${nameOf(path)}`} onClose={onClose} wide>
      {err && <p className="form-error" role="alert">{err}</p>}
      {!open ? (
        <>
          <p className="muted small">Kept on your sync service for 90 days: one for every 10 minutes of editing. Pick one to compare it with the note as it is and put it back.</p>
          {list == null ? !err && <p className="muted small">Loading…</p> : list.length < 2 ? <p className="muted small">No earlier versions yet.</p> : (
            <ul className="hub-list">
              {list.map((v) => (
                <li key={v.ver}>
                  <span><b>{when(v.at)}</b>{v.current && <span className="muted"> · now</span>}</span>
                  {!v.current && <button type="button" className="btn ghost sm" onClick={() => setOpen(v)}>Look</button>}
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <>
          <div className="btn-row">
            <button type="button" className="btn ghost sm" onClick={() => setOpen(null)}>All versions</button>
            <button type="button" className="btn primary sm" disabled={text == null || text === now} onClick={() => { restoreVersion(path, text!, open.at); onClose(); }}>Put this version back</button>
          </div>
          {text == null ? <p className="muted small">Opening it…</p> : text === now ? <p className="muted small">The same as now.</p> : (
            <>
              <p className="muted small">Struck out: in this version, not now ({counts.removed} words). Marked: added since ({counts.added} words).</p>
              <div className="write-diff" dir="auto">
                {parts.map((p, i) => (p.kind === "same" ? <span key={i}>{p.text}</span> : p.kind === "add" ? <ins key={i}>{p.text}</ins> : <del key={i}>{p.text}</del>))}
              </div>
            </>
          )}
        </>
      )}
    </Sheet>
  );
}
