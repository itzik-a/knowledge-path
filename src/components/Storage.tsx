/* Vault & sync → On this device (the sync service; PLAN.md §43, milestone 174): what this device keeps of the vault's
   PDFs and files, and freeing that space. A copy that's in the vault is downloaded again when it's opened; one that
   isn't (not sent yet) is never removed here. */
import { useEffect, useState } from "react";
import { confirmAsk } from "../lib/confirm";
import { showToast } from "../lib/toast";
import { allBlobs, deleteBlob } from "../state/db";
import { mb } from "../lib/format";

export function DeviceStorage() {
  const [n, setN] = useState(0);
  const [r, setR] = useState<{ total: number; count: number; freeable: number; free: string[] } | null>(null);
  const [est, setEst] = useState<{ usage?: number; quota?: number } | null>(null);
  useEffect(() => {
    let live = true;
    void allBlobs().then((all) => {
      if (!live) return;
      const free = all.filter((b) => b.uploaded && !b.local);
      setR({ total: all.reduce((s, b) => s + b.size, 0), count: all.length, freeable: free.reduce((s, b) => s + b.size, 0), free: free.map((b) => b.path) });
    });
    void navigator.storage?.estimate?.().then((e) => { if (live) setEst(e); });
    return () => { live = false; };
  }, [n]);
  if (!r) return null;
  return (
    <>
      <h4 className="hub-sub">On this device</h4>
      <p className="muted small">
        {r.count ? `${r.count} PDFs and files kept here, ${mb(r.total)}` : "No PDFs or files kept here"}
        {est?.usage ? ` · the app uses ${mb(est.usage)} of this device's storage in all` : ""}.
        {" "}Notes are always kept here; a PDF or file is downloaded when it's first opened and kept.
      </p>
      {r.freeable > 0 && (
        <div className="btn-row">
          <button type="button" className="btn ghost sm" onClick={async () => {
            if (!(await confirmAsk({ title: `Free up ${mb(r.freeable)}?`, body: "The PDFs and files that are in the vault are removed from this device. Each one downloads again when it's opened (which needs the internet).", ok: "Free up", danger: false }))) return;
            for (const p of r.free) await deleteBlob(p);
            showToast(`Freed up ${mb(r.freeable)}`);
            setN((x) => x + 1);
          }}>Free up {mb(r.freeable)}</button>
        </div>
      )}
    </>
  );
}
