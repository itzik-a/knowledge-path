/* Finance's own sync pill (the hub's pill is the vault's): the gist's state, opening Finance settings. */
import { useSyncStatus, type SyncStatus } from "../state/sync";
import { finHref } from "../nav";

export const dotClass = (s: SyncStatus) => (s.kind === "ok" ? "ok" : s.kind === "busy" ? "busy" : s.kind === "pending" ? "pending" : s.kind === "error" || s.kind === "locked" ? "err" : "");

export function SyncPill() {
  const s = useSyncStatus();
  return (
    <a className="sync" href={finHref("settings")} aria-label={`Finance sync: ${s.text}. Open Finance settings`}>
      <span className={`dot ${dotClass(s)}`} />
      <span role="status">{s.text}</span>
    </a>
  );
}
