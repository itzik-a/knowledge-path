/* Parts of the app loaded on first use (cook mode, the session timer, PDFs, sketches, the editor). A deploy replaces
   their files, so an app left open since an older version asks for a file that's gone: the import
   fails ("Failed to fetch dynamically imported module", Safari: "Importing a module script failed"). Instead of
   letting that blank the page, save what's pending, remember the sheet that was being opened, and reload once
   onto the new version, which opens it again (`reopenSheet`, from App once the vault is ready).
   Every other `import()` (Run now's feed reader, a sheet's helper…) fails the same way, and Safari's message for it
   is "'text/html' is not a valid JavaScript MIME type": a missing file under assets/ gets the site's page back.
   Vite's preload helper reports each failed import as `vite:preloadError`; `reloadOnStaleParts` answers it with
   the same reload (the caller still gets its error, but its toast is held back while the page goes). */
import { lazy, type ComponentType } from "react";
import { closeSheetReq, currentSheet, openSheet, type SheetReq } from "./sheets";
import { holdToasts, showToast } from "./toast";

const RELOADED = "knowledgePath.reloadedForUpdate";
const REOPEN = "knowledgePath.reopenSheet";
/** Don't reload again within this long (a file that's really broken must not loop). */
const GAP_MS = 60_000;

export function canReloadForUpdate(now = Date.now(), last = Number(sessionStorage.getItem(RELOADED) || 0)) {
  return !last || now - last > GAP_MS;
}

let reloading = false;
const never = () => new Promise<never>(() => { /* stays loading until the page goes */ });

/** Save what's pending, remember the open sheet, and reload onto the new version (once, however many ask). */
export async function reloadForUpdate(): Promise<never> {
  if (reloading) return never();
  reloading = true;
  sessionStorage.setItem(RELOADED, String(Date.now()));
  const s = currentSheet();
  if (s) sessionStorage.setItem(REOPEN, JSON.stringify(s));
  try { const { flush } = await import("../state/store"); await flush(); } catch { /* reload anyway */ }
  location.reload();
  return never();
}

/** Any part that fails to load (an app left open across a deploy) reloads onto the new version. Called once, from
    boot.tsx, before anything is loaded on demand. */
export function reloadOnStaleParts() {
  window.addEventListener("vite:preloadError", () => {
    if (reloading || !canReloadForUpdate()) return;
    showToast("A new version is out: updating…");
    holdToasts();
    void reloadForUpdate();
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyPart<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return lazy(() => load().catch((e: unknown) => {
    if (reloading || canReloadForUpdate()) return reloadForUpdate();
    throw e;
  }));
}

/** After a reload for an update: open the sheet that was being opened (once). */
export function reopenSheet() {
  const raw = sessionStorage.getItem(REOPEN);
  if (!raw) return;
  sessionStorage.removeItem(REOPEN);
  try { openSheet(JSON.parse(raw) as SheetReq); } catch { closeSheetReq(); }
}
