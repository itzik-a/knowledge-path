/* Finance's own sync pill (the hub's pill is the vault's), opening Finance settings. Shown only when something needs
   attention (offline, a failure, the passphrase needed); a sync that works says nothing. */
import { useSyncStatus, type SyncStatus } from "../state/sync";
import { finHref } from "../nav";

export const dotClass = (s: SyncStatus) => (s.kind === "ok" ? "ok" : s.kind === "busy" ? "busy" : s.kind === "pending" ? "pending" : s.kind === "error" || s.kind === "locked" ? "err" : "");

const NOTICE = new Set<SyncStatus["kind"]>(["error", "offline", "locked"]);

export function SyncPill() {
  const s = useSyncStatus();
  if (!NOTICE.has(s.kind)) return null;
  return (
    <a className="sync" href={finHref("settings")} aria-label={`Finance sync: ${s.text}. Open Finance settings`}>
      <span className={`dot ${dotClass(s)}`} />
      <span role="status">{s.text}</span>
    </a>
  );
}
