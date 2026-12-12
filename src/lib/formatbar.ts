/* Whether the Mac's format bar shows under a note (PLAN.md §33, Bear's BIU button): per device, on at first. */
import { useSyncExternalStore } from "react";

const KEY = "knowledgePath.formatBar";
let on = (() => { try { return localStorage.getItem(KEY) !== "0"; } catch { return true; } })();
const subs = new Set<() => void>();

export const useFormatBar = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => on);

export function setFormatBar(v: boolean) {
  on = v;
  try { localStorage.setItem(KEY, v ? "1" : "0"); } catch { /* ignore */ }
  subs.forEach((f) => f());
}
