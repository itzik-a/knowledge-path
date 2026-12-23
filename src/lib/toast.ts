/* One toast at a time, e.g. "Removed SPQR · Undo". */
import { useSyncExternalStore } from "react";

export interface ToastMsg { id: number; text: string; action?: { label: string; run: () => void }; more?: { label: string; run: () => void } }

let current: ToastMsg | null = null;
let n = 0;
let timer = 0;
/** While the page reloads onto a new version (src/lib/lazy.ts): the toast saying so stays, others are dropped. */
let held = false;
export const holdToasts = () => { held = true; };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** How long a toast with an action (Undo) stays. */
export const ACTION_MS = 6000;

/** A toast; `action` is usually Undo, `more` a second button before it (a next step to offer). */
export function showToast(text: string, action?: ToastMsg["action"], more?: ToastMsg["more"]) {
  if (held) return;
  current = { id: ++n, text, action, more };
  emit();
  clearTimeout(timer);
  timer = window.setTimeout(hideToast, more ? 9000 : action ? ACTION_MS : 2500);
}

/** The toast showing now (tests). */
export const currentToast = () => current;

export function hideToast() {
  current = null;
  emit();
}

export function useToast() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => current);
}
