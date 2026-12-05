/* The Mac app (src-tauri/, PLAN.md §7): the live site in a Tauri window. Everything native is checked for here and
   does nothing elsewhere (the browser, the iPhone and iPad Home Screen apps). Tauri's API is imported only inside
   the Mac app, so other devices never load it.

   - The main window (`startNative` in src/state/mac.ts, from main.tsx once the vault is open): the app's menus (⌘N, ⌘K, ⌘,, Today's
     journal), the menu bar menu's live lines (flashcards due, a running fast), the sync told when the window hides,
     comes back and before quitting, and saving what the capture window sends.
   - The capture window (`?capture=mac`, components/QuickCapture.tsx): opened by the global shortcut over any app;
     it holds no vault of its own and sends what's typed to the main window (`sendCapture`), so only one copy of the
     store ever writes. */

import type { Status } from "../../shared/vault.ts";

type Invoke = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
type Unlisten = () => void;
interface Bridge {
  invoke: Invoke;
  listen: <T>(event: string, run: (payload: T) => void) => Promise<Unlisten>;
  emitTo: (target: string, event: string, payload?: unknown) => Promise<void>;
}

/** Inside the Mac app (Tauri puts its IPC on the window before the page's scripts run). */
export const inMacApp = (): boolean => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
/** This page is the quick capture window. */
export const isCaptureWindow = (): boolean => inMacApp() && new URLSearchParams(location.search).get("capture") === "mac";

let bridge: Promise<Bridge> | null = null;
export function mac(): Promise<Bridge> {
  bridge ??= Promise.all([import("@tauri-apps/api/core"), import("@tauri-apps/api/event")]).then(([core, ev]) => ({
    invoke: core.invoke as Invoke,
    listen: (event, run) => ev.listen(event, (e) => run(e.payload as never)),
    emitTo: (target, event, payload) => ev.emitTo(target, event, payload),
  }));
  return bridge;
}

/** Open a link in the default browser. */
export async function openOutside(url: string): Promise<void> {
  const { invoke } = await mac();
  await invoke("plugin:opener|open_url", { url });
}

// ── what the capture window and the main window say to each other ─────────────

export interface CaptureOpen { seq: number; clip?: string | null; pageUrl?: string | null; pageTitle?: string | null }
export interface CaptureSave { id: string; mode: "link" | "note"; url?: string; title?: string; note?: string; topics: string[]; status?: Status }
export interface CaptureSaved { id: string; ok: boolean; text: string }
export interface TopicOption { id: string; label: string }

export interface MacInfo { shortcut: string; shortcutLabel: string; browserLink: boolean; version: string }
export const macInfo = async () => (await mac()).invoke<MacInfo>("mac_info");
/** The capture shortcut, as the global-shortcut plugin writes it ("Control+Alt+Space"); resolves to its label. */
export const setShortcut = async (shortcut: string) => (await mac()).invoke<string>("set_shortcut", { shortcut });
export const setBrowserLink = async (on: boolean) => (await mac()).invoke<void>("set_browser_link", { on });
export const tryBrowserLink = async () => (await mac()).invoke<string | null>("try_browser_link");
export const autostartOn = async () => (await mac()).invoke<boolean>("plugin:autostart|is_enabled");
export const setAutostart = async (on: boolean) => (await mac()).invoke<void>(on ? "plugin:autostart|enable" : "plugin:autostart|disable");

/** A key press as the global-shortcut plugin names it, or null while only modifiers are down (or none are). */
export function shortcutOf(e: KeyboardEvent): string | null {
  const mods = [e.ctrlKey && "Control", e.altKey && "Alt", e.shiftKey && "Shift", e.metaKey && "Super"].filter(Boolean) as string[];
  if (!mods.length || ["Control", "Alt", "Shift", "Meta", "OS"].includes(e.key)) return null;
  // e.code names the key whatever the layout and the ⌥ characters: KeyA, Digit1, Space, F5, Comma…
  const code = e.code.replace(/^Key(?=[A-Z]$)/, "").replace(/^Digit(?=\d$)/, "");
  if (!code) return null;
  return [...mods, code].join("+");
}

/** "Control+Alt+Space" → "⌃⌥Space" (the Rust side has the same for the menus). */
export function shortcutLabel(s: string): string {
  const sym: Record<string, string> = { control: "⌃", ctrl: "⌃", alt: "⌥", option: "⌥", shift: "⇧", super: "⌘", command: "⌘", cmd: "⌘" };
  return s.split("+").map((p) => sym[p.toLowerCase()] ?? p.replace(/^Key(?=[A-Z]$)/, "").replace(/^Digit(?=\d$)/, "")).join("");
}

/** From the capture window: hand a capture to the main window and wait for its answer. */
export async function sendCapture(c: Omit<CaptureSave, "id">): Promise<CaptureSaved> {
  const { listen, emitTo } = await mac();
  const id = Math.random().toString(36).slice(2);
  return new Promise<CaptureSaved>((resolve) => {
    let off: Unlisten | undefined;
    const timer = setTimeout(() => { off?.(); resolve({ id, ok: false, text: "The app's window isn't ready yet (still loading, or offline?). Try again in a moment." }); }, 4000);
    void listen<CaptureSaved>("kp:capture-saved", (r) => {
      if (r.id !== id) return;
      clearTimeout(timer);
      off?.();
      resolve(r);
    }).then((u) => { off = u; void emitTo("main", "kp:capture-save", { ...c, id }); });
  });
}
