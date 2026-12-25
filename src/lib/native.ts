/* The Mac app (src-tauri/, PLAN.md §7): the live site in a Tauri window. Everything native is checked for here and
   does nothing elsewhere (the browser, the iPhone and iPad Home Screen apps). Tauri's API is imported only inside
   the Mac app, so other devices never load it.

   - The main window (`startNative` in src/state/mac.ts, from main.tsx once the vault is open): the app's menus (⌘N, ⌘K, ⌘,, Today's
     journal), the menu bar menu's live lines (flashcards due, a running fast), the sync told when the window hides,
     comes back and before quitting, and saving what the capture window sends.
   - The launcher window (`?capture=mac`, components/Launcher.tsx, PLAN.md §26): opened by the global shortcut over
     any app; it holds no vault of its own: the main window builds its rows and runs them (`launchQuery`,
     `launchRun`), and its capture form sends what's typed there (`sendCapture`), so only one copy of the store ever
     writes. */

import type { LaunchCtx, LaunchItem, LaunchPreview, LaunchResult } from "../../shared/launch.ts";
import type { Status } from "../../shared/vault.ts";
import type { ClaudeWord } from "../../shared/words.ts";
import type { ClipReq } from "../../shared/clip.ts";

type Invoke = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
type Unlisten = () => void;
interface Bridge {
  invoke: Invoke;
  listen: <T>(event: string, run: (payload: T) => void) => Promise<Unlisten>;
  emitTo: (target: string, event: string, payload?: unknown) => Promise<void>;
}

/** Inside the Mac app (Tauri puts its IPC on the window before the page's scripts run). */
export const inMacApp = (): boolean => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
/** This page is the launcher window (PLAN.md §26; it was the quick capture window, hence the name and `?capture=mac`). */
export const isCaptureWindow = (): boolean => inMacApp() && new URLSearchParams(location.search).get("capture") === "mac";
/** This page is the floating scratch note's window (PLAN.md §28). */
export const isScratchWindow = (): boolean => inMacApp() && new URLSearchParams(location.search).get("scratch") === "mac";
/** The launcher drawn as a floating panel in a see-through window (an app build since §26; older ones have a title bar). */
export const isPanel = (): boolean => new URLSearchParams(location.search).get("panel") === "1";

let bridge: Promise<Bridge> | null = null;
export function mac(): Promise<Bridge> {
  bridge ??= Promise.all([import("@tauri-apps/api/core"), import("@tauri-apps/api/event")]).then(([core, ev]) => ({
    invoke: core.invoke as Invoke,
    listen: (event, run) => ev.listen(event, (e) => run(e.payload as never)),
    emitTo: (target, event, payload) => ev.emitTo(target, event, payload),
  }));
  return bridge;
}

// ── the Keychain (lib.rs keychain_get / keychain_set; PLAN.md §43) ─────────────
export type KeychainName = "secrets" | "passphrase";
/** The main window of a Mac app build that has the Keychain commands (an older build, or another window: no). */
const keychainHere = () => inMacApp() && !isCaptureWindow() && !isScratchWindow();

/** A Keychain item: `{ value }` (null when there's none), or null when this device has no Keychain to use. */
export async function keychainRead(name: KeychainName): Promise<{ value: string | null } | null> {
  if (!keychainHere()) return null;
  try { return { value: await (await mac()).invoke<string | null>("keychain_get", { name }) }; } catch { return null; }
}

/** Keep (or with null remove) a Keychain item. False when it couldn't. */
export async function keychainWrite(name: KeychainName, value: string | null): Promise<boolean> {
  if (!keychainHere()) return false;
  try { await (await mac()).invoke("keychain_set", { name, value }); return true; } catch { return false; }
}

/** Open a link in the default browser. */
export async function openOutside(url: string): Promise<void> {
  const { invoke } = await mac();
  await invoke("plugin:opener|open_url", { url });
}

// ── what the capture window and the main window say to each other ─────────────

/** What the launcher opens with; `intent`: what a `knowledgehub://` link asked for (search, capture, note, journal, shop). */
export interface CaptureOpen { seq: number; clip?: string | null; pageUrl?: string | null; pageTitle?: string | null; intent?: { kind: string; params: Record<string, string> } | null }
export interface CaptureSave { id: string; mode: "link" | "note"; url?: string; title?: string; note?: string; topics: string[]; status?: Status }
export interface CaptureSaved { id: string; ok: boolean; text: string }
export interface TopicOption { id: string; label: string }

export interface MacInfo { shortcut: string; shortcutLabel: string; browserLink: boolean; version: string; scratchShortcut?: string; scratchShortcutLabel?: string; /** the launcher is always there (PLAN.md §52); an app built before has no such switch */ always?: boolean }
export const macInfo = async () => (await mac()).invoke<MacInfo>("mac_info");
/** The capture shortcut, as the global-shortcut plugin writes it ("Control+Alt+Space"); resolves to its label. */
export const setShortcut = async (shortcut: string, which?: "scratch") => (await mac()).invoke<string>("set_shortcut", { shortcut, which: which ?? null });
export const setBrowserLink = async (on: boolean) => (await mac()).invoke<void>("set_browser_link", { on });
export const tryBrowserLink = async () => (await mac()).invoke<string | null>("try_browser_link");
/** A short Google Maps link followed to the full one (an app build from PLAN.md §34 on; older ones throw). */
export const followMapLink = async (url: string) => (await mac()).invoke<string | null>("follow_map_link", { url });
/** Apple Books' library and highlights on this Mac as rows (PLAN.md §38; an app built before it throws). Rejects
    with "permission" when macOS said no, "missing" when there's no Apple Books library. */
export const appleBooks = async () => (await mac()).invoke<{ books: unknown[]; notes: unknown[]; collections?: unknown[] }>("apple_books");
/** The Kindle window (read.amazon.com, its own Amazon login): open it, run the reading script there, close it. */
export const kindleOpen = async (url?: string, show = true) => (await mac()).invoke<void>("kindle_open", { url: url ?? null, show });
export const kindleRun = async (script: string, show?: boolean) => (await mac()).invoke<void>("kindle_run", { script, show: show ?? null });
export const kindleClose = async () => (await mac()).invoke<void>("kindle_close");
/** Pages the Kindle window finished loading, and what its script sends back. */
export const onKindlePage = async (run: (url: string) => void) => (await mac()).listen<string>("kp:kindle-page", run);
/** The Kindle window was closed by hand (its red button). */
export const onKindleClosed = async (run: () => void) => (await mac()).listen("kp:kindle-closed", () => run());
export const onKindleData = async (run: (d: { kind: string; payload: string }) => void) => (await mac()).listen<{ kind: string; payload: string }>("kp:kindle-data", run);
/** The launcher always there: started with the Mac, still running after ⌘Q (PLAN.md §52). */
export const setAlways = async (on: boolean) => (await mac()).invoke<void>("set_always", { on });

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

// ── the launcher (PLAN.md §26) ───────────────────────────────────────────────

export interface LaunchQuery { id: string; q: string; ctx: LaunchCtx }
export interface LaunchAnswer { id: string; items: LaunchItem[] }
export interface LaunchRun { id: string; item: LaunchItem; action?: string; ctx: LaunchCtx }
export interface LaunchDone { id: string; result: LaunchResult }

/** Send `payload` to the main window and wait for the answer with the same id (null after `ms`). */
async function request<A extends { id: string }>(send: string, reply: string, payload: Record<string, unknown>, ms: number): Promise<A | null> {
  const { listen, emitTo } = await mac();
  const id = Math.random().toString(36).slice(2);
  return new Promise<A | null>((resolve) => {
    let off: Unlisten | undefined;
    const timer = setTimeout(() => { off?.(); resolve(null); }, ms);
    void listen<A>(reply, (r) => {
      if (r.id !== id) return;
      clearTimeout(timer);
      off?.();
      resolve(r);
    }).then((u) => { off = u; void emitTo("main", send, { ...payload, id }); });
  });
}

/** The rows for what's typed (null: the main window didn't answer). */
export const launchQuery = async (q: string, ctx: LaunchCtx) =>
  (await request<LaunchAnswer>("kp:launch-query", "kp:launch-results", { q, ctx }, 2500))?.items ?? null;

/** Run a row in the main window. */
export const launchRun = async (item: LaunchItem, action: string | undefined, ctx: LaunchCtx): Promise<LaunchResult> =>
  (await request<LaunchDone>("kp:launch-run", "kp:launch-done", { item, action, ctx }, 5000))?.result
  ?? { ok: false, text: "The app's window isn't ready yet (still loading, or offline?). Try again in a moment." };

/** The chosen row's page for the preview pane (PLAN.md §28; null: not a page, or no answer). */
export const launchPreview = async (rowId: string) =>
  (await request<{ id: string; preview: LaunchPreview | null }>("kp:launch-preview", "kp:launch-preview-done", { rowId }, 2500))?.preview ?? null;

/** Ask Claude about a word in the main window (it has the key and the model chosen); throws with its message. */
export async function wordAsk(req: unknown): Promise<{ words: ClaudeWord[]; model: string }> {
  const r = await request<{ id: string; words?: ClaudeWord[]; model?: string; error?: string }>("kp:word-ask", "kp:word-answer", { req }, 90_000);
  if (!r) throw new Error("The app's window didn't answer");
  if (r.error || !r.words) throw new Error(r.error ?? "Claude didn't answer");
  return { words: r.words, model: r.model ?? "" };
}

/** Finance for a quick expense (PLAN.md §28), in the main window: `state`, `unlock` (with `pin`), `add` (with `expense`). */
export async function finRequest<T>(op: "state" | "unlock" | "add", payload: Record<string, unknown> = {}): Promise<T> {
  const r = await request<{ id: string; result?: T; error?: string }>("kp:fin", "kp:fin-answer", { op, ...payload }, 20_000);
  if (!r) throw new Error("The app's window didn't answer");
  if (r.error || r.result === undefined) throw new Error(r.error ?? "Finance didn't answer");
  return r.result;
}

/** Claude on the clipboard (PLAN.md §28), asked by the main window (it has the key): the answer so far comes as it's
    written; the signal stops it there. */
export async function clipAsk(req: ClipReq, text: string, onText: (soFar: string) => void, signal: AbortSignal): Promise<{ answer: string; model: string }> {
  const { listen, emitTo } = await mac();
  const id = Math.random().toString(36).slice(2);
  return new Promise((resolve, reject) => {
    const offs: Unlisten[] = [];
    let over = false;
    const end = () => { over = true; offs.forEach((f) => f()); };
    signal.addEventListener("abort", () => { if (over) return; end(); void emitTo("main", "kp:clip-stop", { id }); reject(new Error("Stopped")); });
    void Promise.all([
      listen<{ id: string; text: string }>("kp:clip-chunk", (m) => { if (m.id === id && !over) onText(m.text); }),
      listen<{ id: string; answer?: string; model?: string; error?: string }>("kp:clip-done", (m) => {
        if (m.id !== id || over) return;
        end();
        if (m.error || !m.answer) reject(new Error(m.error ?? "Claude didn't answer"));
        else resolve({ answer: m.answer, model: m.model ?? "" });
      }),
    ]).then((u) => { offs.push(...u); if (over) offs.forEach((f) => f()); else void emitTo("main", "kp:clip-ask", { id, req, text }); });
  });
}

// ── the floating scratch note (PLAN.md §28): it holds no vault either ─────────

/** Ask the main window and wait for the answer sent back to the scratch window (null after `ms`). */
async function askMain<A extends { id: string }>(send: string, reply: string, payload: Record<string, unknown>, ms: number): Promise<A | null> {
  const { listen, emitTo } = await mac();
  const id = Math.random().toString(36).slice(2);
  return new Promise<A | null>((resolve) => {
    let off: Unlisten | undefined;
    const timer = setTimeout(() => { off?.(); resolve(null); }, ms);
    void listen<A>(reply, (r) => {
      if (r.id !== id) return;
      clearTimeout(timer);
      off?.();
      resolve(r);
    }).then((u) => { off = u; void emitTo("main", send, { ...payload, id }); });
  });
}

export const scratchLoad = () => askMain<{ id: string; text: string; locked?: boolean }>("kp:scratch-load", "kp:scratch-loaded", {}, 2500);
/** What's typed, with the text it was typed on from (`base`: what the window had when it last agreed with the note).
    The answer: the note's text once it's on disk, which has what came into it from elsewhere too; null when there's
    none (the main window is loading, or runs a version from before 2026-12-25, which saves without a word). */
export const scratchSave = (text: string, base: string) =>
  askMain<{ id: string; ok: boolean; text: string }>("kp:scratch-save", "kp:scratch-saved", { text, base }, 1500);
export const scratchToNote = async (text: string, base: string) =>
  (await askMain<{ id: string; ok: boolean; text: string }>("kp:scratch-note", "kp:scratch-noted", { text, base }, 4000))
  ?? { id: "", ok: false, text: "The app's window didn't answer" };
export const scratchUndo = async () => !!(await askMain<{ id: string; ok: boolean }>("kp:scratch-undo", "kp:scratch-undone", {}, 3000))?.ok;
export const scratchHide = async () => (await mac()).invoke("scratch_hide");
/** From the launcher: show the scratch note (false: an app built before it). */
export const scratchShow = async () => { try { await (await mac()).invoke("scratch_show"); return true; } catch { return false; } };

/** Undo what the last row did. */
export const launchUndo = async () => !!(await request<{ id: string; ok: boolean }>("kp:launch-undo", "kp:launch-undone", {}, 3000))?.ok;

/** Put text on the clipboard (the app's clipboard plugin; the browser's in an app built before it was allowed). */
export async function writeClipboard(text: string): Promise<void> {
  try { await (await mac()).invoke("plugin:clipboard-manager|write_text", { text }); }
  catch { await navigator.clipboard.writeText(text); }
}
