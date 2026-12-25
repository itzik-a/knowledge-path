/* Switching a device to the vault on the sync service (PLAN.md §43): the vault key opened with the passphrase, then
   a fresh sync: files the same on both sides just take the service's version number, and an edit made here and never
   sent merges with the service's copy. */
import { setMeta } from "./db";
import { notesLocked } from "../lib/notelock";
import { getPassphrase, savePassphrase } from "../lib/passphrase";
import { hubConfig, loadVaultKeys, openVaultKey, resetMirror, setHubConfig, startLive } from "./hubsync";
import { refreshSyncStatus, syncNow, whenIdle } from "./sync";

/** Use the service's vault on this device (once, after signing in). `pass`: typed when this device has none. */
export async function joinVault(pass?: string): Promise<boolean> {
  await loadVaultKeys();
  if (!(await openVaultKey(pass ?? getPassphrase()))) return false;
  if (pass && !getPassphrase() && !notesLocked()) await savePassphrase(pass); // the same passphrase opens locked notes
  await whenIdle();
  await resetMirror({ seq: 0, files: {} });
  await setMeta("sync", {});
  const c = hubConfig()!;
  await setHubConfig({ ...c, active: true });
  refreshSyncStatus();
  await syncNow(true);
  void startLive();
  return true;
}

