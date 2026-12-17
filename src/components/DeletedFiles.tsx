/* Vault & sync → Deleted in the last 90 days (the sync service; PLAN.md §43, milestone 176; src/state/history.ts). */
import { useEffect, useState } from "react";
import { deletedFiles, restoreDeleted, type DeletedInfo } from "../state/history";

const when = (t: number) => new Date(t).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const nameOf = (p: string) => p.split("/").pop()!.replace(/\.md$/, "");
const msg = (e: unknown) => (e as Error)?.message || String(e);

/** Vault & sync → Deleted in the last 90 days. */
export function DeletedFiles() {
  const [list, setList] = useState<DeletedInfo[] | null>(null);
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!show) return;
    let live = true;
    setList(null);
    deletedFiles().then((d) => { if (live) setList(d); }).catch((e) => { if (live) setErr(msg(e)); });
    return () => { live = false; };
  }, [show, n]);
  if (!show) return <button type="button" className="text-btn small" onClick={() => setShow(true)}>Deleted in the last 90 days</button>;
  return (
    <>
      <h4 className="hub-sub">Deleted in the last 90 days</h4>
      {err && <p className="form-error" role="alert">{err}</p>}
      {list == null ? !err && <p className="muted small">Looking…</p> : !list.length ? <p className="muted small">Nothing deleted.</p> : (
        <ul className="hub-list">
          {list.map((d) => (
            <li key={d.id}>
              <span><b dir="auto">{nameOf(d.path)}</b><br /><span className="muted small">{d.path.includes("/") ? d.path.slice(0, d.path.lastIndexOf("/")) + " · " : ""}deleted {when(d.at)}</span></span>
              <button type="button" className="btn ghost sm" onClick={() => void restoreDeleted(d).then(() => setN((x) => x + 1)).catch((e) => setErr(msg(e)))}>Bring back</button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
