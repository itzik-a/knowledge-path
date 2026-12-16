/* The iPhone's tabs, chosen per device on the More page (#more): localStorage knowledgePath.tabs, a list of place ids
   (src/lib/nav.ts). One store, so the tab bar and the More page follow the same choice. */
import { useSyncExternalStore } from "react";
import { cleanTabs, DEFAULT_TABS, MAX_TABS, type DestId } from "../lib/nav";

const KEY = "knowledgePath.tabs";
const subs = new Set<() => void>();
let current: DestId[] = read();

function read(): DestId[] {
  try { const raw = localStorage.getItem(KEY); return raw ? cleanTabs(JSON.parse(raw)) : DEFAULT_TABS; } catch { return DEFAULT_TABS; }
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => { if (e.key === KEY) { current = read(); subs.forEach((f) => f()); } });
}

export function useTabs(): DestId[] {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => current);
}

export function setTabs(next: DestId[]) {
  current = cleanTabs(next);
  try {
    if (current.join() === DEFAULT_TABS.join()) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(current));
  } catch { /* private mode: this session only */ }
  subs.forEach((f) => f());
}

export const addTab = (tabs: DestId[], id: DestId) => { if (tabs.length < MAX_TABS && !tabs.includes(id)) setTabs([...tabs, id]); };
export const removeTab = (tabs: DestId[], id: DestId) => { if (tabs.length > 1) setTabs(tabs.filter((t) => t !== id)); };
/** Move a tab one place left (-1) or right (+1). */
export function moveTab(tabs: DestId[], id: DestId, by: -1 | 1) {
  const i = tabs.indexOf(id), j = i + by;
  if (i < 0 || j < 0 || j >= tabs.length) return;
  const next = [...tabs];
  [next[i], next[j]] = [next[j], next[i]];
  setTabs(next);
}
