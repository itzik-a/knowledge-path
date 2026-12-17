/* The old address (itzik-a.github.io) after the move (PLAN.md §43, milestone 168): built with VITE_MOVED_TO, it
   only sends what this device still has unsent to the vault, then says where the hub is now. It writes nothing
   else and doesn't sync again. */
import { useEffect, useState } from "react";
import { allRecords, init } from "../state/store";
import { getConfig, syncNow, whenIdle, useSyncStatus } from "../state/sync";
import { isSynced } from "../../shared/vault";

type Step = "sending" | "sent" | "nothing" | "failed";

export function Moved({ to }: { to: string }) {
  const [step, setStep] = useState<Step>("sending");
  const status = useSyncStatus();
  useEffect(() => {
    void (async () => {
      await init();
      const unsent = allRecords().some((r) => r.dirty && isSynced(r.path));
      if (!getConfig() || !unsent) { setStep("nothing"); return; }
      await syncNow();
      await whenIdle();
      setStep(allRecords().some((r) => r.dirty && isSynced(r.path)) ? "failed" : "sent");
    })().catch(() => setStep("failed"));
  }, []);
  const host = new URL(to).host;
  return (
    <main className="moved">
      <div className="card">
        <h1>Knowledge Hub has moved</h1>
        <p>It now lives at <a href={to}><b>{host}</b></a>, an address of its own.</p>
        {step === "sending" && <p className="muted">Sending this device's last changes to the vault…</p>}
        {step === "sent" && <p className="muted">This device's last changes went to the vault, so they're there for the new address too.</p>}
        {step === "nothing" && <p className="muted">Nothing on this device was waiting to be sent.</p>}
        {step === "failed" && (
          <p className="muted">Some changes here couldn't be sent ({status.detail ?? status.text}). Keep this page and try again online:
            {" "}<button type="button" className="btn sm" onClick={() => location.reload()}>Try again</button></p>
        )}
        <p>Open the new address, sign in there, and add it to the Home Screen (Share → Add to Home Screen); then remove this one.</p>
        <div className="btn-row"><a className="btn primary" href={to}>Open {host}</a></div>
      </div>
    </main>
  );
}
