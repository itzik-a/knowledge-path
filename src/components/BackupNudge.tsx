/* Home's reminder to back up (PLAN.md §49): when the vault is on the sync service and no device has made a backup in
   30 days. Back up opens the Backup part of Vault & sync; nothing is made by itself. Later hides it here for a week. */
import { useEffect } from "react";
import { iso, medDate } from "../lib/dates";
import { openSheet } from "../lib/sheets";
import { backupLate, lastBackup, LATER_MS, shareLastBackup } from "../state/backup";
import { useHubConfig } from "../state/hubsync";
import { useSettings } from "../state/settings";
import { useSyncStatus } from "../state/sync";
import { useLocalState } from "./ui";

export function BackupNudge() {
  const active = !!useHubConfig()?.active;
  const last = lastBackup(useSettings());
  const { kind, last: syncedAt } = useSyncStatus();
  const [later, setLater] = useLocalState("knowledgePath.backupLater", 0);
  // after a sync since the app opened (or without one, offline): another device's backup may not have reached this one yet
  const ready = !!syncedAt || kind === "offline" || kind === "error";
  useEffect(() => { if (active && syncedAt) shareLastBackup(); }, [active, syncedAt]);
  if (!active || !ready || !backupLate(last, later)) return null;
  return (
    <section className="card notice backup-nudge" aria-label="Backup reminder">
      <p>
        <b>{last ? `The last backup is from ${medDate(iso(new Date(last)))}.` : "There's no backup of the vault yet."}</b>{" "}
        <span className="muted">It's a sealed copy that opens with your passphrase, kept outside the sync service.</span>
      </p>
      <div className="btn-row">
        <button type="button" className="btn primary sm" onClick={() => openSheet({ kind: "data", section: "backup" })}>Back up</button>
        <button type="button" className="btn ghost sm" onClick={() => setLater(Date.now() + LATER_MS)}>Later</button>
      </div>
    </section>
  );
}
