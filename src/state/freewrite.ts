/* Ten minutes of freewriting on a journal day (lesson 2; PLAN.md §57): the Reflect card's Freewrite starts it, a bell
   rings at the end, and only then come the three questions. One at a time, kept on this device so it outlives leaving
   the page. A closed app can't ring; coming back after the time shows it's over. */
import { useSyncExternalStore } from "react";
import { primeBell, ringBell } from "../lib/bell";

export const FREEWRITE_MS = 10 * 60_000;
export interface Freewrite { path: string; ends: number; rung?: boolean }

const KEY = "knowledgePath.freewrite";
const ls = new Set<() => void>();
let now: Freewrite | null = null;
try { const v = JSON.parse(localStorage.getItem(KEY) ?? "null"); if (v && typeof v.path === "string" && typeof v.ends === "number" && Date.now() - v.ends < 6 * 3600_000) now = v; } catch { /* none */ }
let timer: ReturnType<typeof setTimeout> | undefined;

function set(next: Freewrite | null) {
  now = next;
  try { if (next) localStorage.setItem(KEY, JSON.stringify(next)); else localStorage.removeItem(KEY); } catch { /* this visit only */ }
  arm();
  ls.forEach((l) => l());
}
function arm() {
  clearTimeout(timer);
  if (!now || now.rung) return;
  timer = setTimeout(() => {
    if (!now) return;
    // rung late (the phone was asleep): just say it's over
    if (Date.now() - now.ends < 5000) ringBell("end", "soft");
    set({ ...now, rung: true });
  }, Math.max(0, now.ends - Date.now()));
}
arm();

export const useFreewrite = () => useSyncExternalStore((l) => { ls.add(l); return () => { ls.delete(l); }; }, () => now);
/** From a tap: iOS lets the bell ring later only then. */
export function startFreewrite(path: string, ms = FREEWRITE_MS) { primeBell(); set({ path, ends: Date.now() + ms }); }
export const stopFreewrite = () => set(null);
