/* This Mac's apps, for the launcher window (PLAN.md §53; the rules are shared/apps.ts, the Mac's side
   src-tauri/src/apps.rs). The list and what I open stay on this Mac: it's this window's memory and its localStorage,
   never the vault. An app build before it has none of the commands: no apps, and nothing else changes. */
import type { MacApp } from "../../shared/apps.ts";
import { countUse, type Recent } from "../../shared/launch.ts";
import { mac } from "./native";

export const macApps = async (): Promise<MacApp[]> => {
  try { return await (await mac()).invoke<MacApp[]>("apps_list"); } catch { return []; }
};

/** Open it (or bring it forward), show it in Finder, or ask it to quit; what went wrong, or null. */
export async function appDo(path: string, how: string): Promise<string | null> {
  try {
    await (await mac()).invoke<void>("app_do", { path, how });
    if (how === "open") noteApp(path);
    return null;
  } catch (e) { return typeof e === "string" && e ? e : "That didn't work"; }
}

const icons = new Map<string, Promise<string | null>>();
const ready = new Map<string, string | null>();
/** Its icon, already here (undefined: not asked for yet). */
export const iconNow = (path: string) => ready.get(path);
export function appIcon(path: string): Promise<string | null> {
  let p = icons.get(path);
  if (!p) {
    p = mac().then(({ invoke }) => invoke<string | null>("app_icon", { path })).catch(() => null).then((s) => { ready.set(path, s); return s; });
    icons.set(path, p);
  }
  return p;
}

const KEY = "knowledgePath.appRecent";
export function recentApps(): Recent[] {
  try { const j = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown; return Array.isArray(j) ? j as Recent[] : []; } catch { return []; }
}
function noteApp(path: string) {
  try { localStorage.setItem(KEY, JSON.stringify(countUse(recentApps(), "app:" + path, Date.now()))); } catch { /* full or private */ }
}
