/* The Mac app's main window (src-tauri/, PLAN.md §7; the bridge is src/lib/native.ts): the app's menus (⌘N, ⌘K, ⌘,,
   Today's journal), the menu bar menu's live lines (flashcards due, a running fast), the sync told when the window
   hides, comes back and before quitting, and saving what the quick capture window sends. */
import { iconText } from "../../shared/icons.ts";
import { collectCards, reviewQueue } from "../../shared/cards.ts";
import { fmtHours, hoursSince, timerAim } from "../../shared/habits.ts";
import { resolve, type Index } from "../../shared/index.ts";
import { showToast } from "../lib/toast";
import { newVersionOut } from "../lib/update";
import { canReloadForUpdate, reloadForUpdate } from "../lib/lazy";
import { guessType, isHttpUrl, journalPath, titleFromUrl, todayISO } from "../../shared/vault.ts";
import { inMacApp, isCaptureWindow, mac, type CaptureSave, type CaptureSaved, type LaunchQuery, type LaunchRun, type TopicOption } from "../lib/native";
import { launchItems, runLaunch, setLaunchUndo, undoLaunch } from "./launch";
import { previewOf } from "./preview";
import { askClip } from "./clip";
import { ontoNote, saveScratch, scratchText, scratchToNote } from "./scratch";
import type { ClipReq } from "../../shared/clip.ts";
import { noteParts, type LaunchResult } from "../../shared/launch.ts";
import type { QuickExpense } from "../finance/quick";
import { askWord } from "./words";
import type { WordReq } from "../../shared/words.ts";
import { docHref } from "../lib/route";
import { goSheet, sheetHolds } from "../lib/unsaved";
import { createNote, createResource } from "./actions";
import { readCards } from "./cards";
import { flush, getIndex, subscribe } from "./store";
import { syncNow, uploadNow, vaultConnected } from "./sync";

type Invoke = Awaited<ReturnType<typeof mac>>["invoke"];

/** Wire the main window to the app; nothing outside the Mac app or in the capture window. */
export async function startNative(): Promise<void> {
  if (!inMacApp() || isCaptureWindow()) return;
  const { invoke, listen, emitTo } = await mac();

  // a running fast's page, for the menu bar's line
  let fastPath: string | undefined;

  void listen<string>("kp:menu", (id) => {
    if (id === "new") void goSheet({ kind: "capture", init: {} });
    else if (id === "search") void goSheet({ kind: "search" });
    else if (id === "settings") void goSheet({ kind: "data", section: "mac" });
    else if (id === "journal") location.hash = docHref(journalPath(todayISO()));
    else if (id === "review") location.hash = "#review";
    else if (id === "fast" && fastPath) location.hash = docHref(fastPath);
  });

  // hiding the window is leaving; showing it again is coming back
  // a new deploy (src/lib/update.ts): reloaded while the window is put away, offered while it's in front
  let shown = true, told = false;
  const update = async (gap: number) => {
    if (!(await newVersionOut(gap)) || !canReloadForUpdate()) return;
    if (!shown && sheetHolds()) return; // a form with something typed is open in it: the next check
    if (!shown) { uploadNow(); void reloadForUpdate(); return; }
    showToast("Knowledge Hub was updated", { label: "Reload", run: () => { uploadNow(); void reloadForUpdate(); } });
  };
  void listen("kp:hidden", () => { shown = false; told = true; void flush(); uploadNow(); void update(0); });
  void listen("kp:shown", () => { shown = true; told = true; if (vaultConnected()) void syncNow(); void update(5 * 60_000); });
  // started with the Mac, or reloaded while put away: no window to begin with (PLAN.md §52)
  void invoke<boolean>("plugin:window|is_visible", { label: "main" }).then((v) => { if (!told) shown = v; }).catch(() => { /* taken as shown */ });
  // put away for days, this page still answers the launcher, and nothing else brings in what other devices wrote
  let synced = Date.now();
  const catchUp = (gap: number) => {
    if (shown || !vaultConnected() || Date.now() - synced < gap) return;
    synced = Date.now();
    void syncNow();
  };
  // the launcher asks each time it opens (it reloads itself)
  void listen("kp:update-check", () => { catchUp(60_000); void update(5 * 60_000); });
  setInterval(() => { if (!shown) { catchUp(0); void update(0); } }, 30 * 60_000);
  void listen("kp:quit", async () => {
    try {
      await flush();
      if (vaultConnected()) await Promise.race([syncNow(), new Promise((r) => setTimeout(r, 4000))]);
    } finally {
      await invoke("quit_now");
    }
  });

  // the capture window: its topic list, and what it saves
  void listen("kp:capture-topics", () => { void emitTo("capture", "kp:topics", topicOptions(getIndex())); });
  void listen<CaptureSave>("kp:capture-save", (c) => {
    let reply: CaptureSaved;
    try {
      reply = { id: c.id, ok: true, text: saveCapture(c) };
      uploadNow();
    } catch (e) {
      reply = { id: c.id, ok: false, text: e instanceof Error ? e.message : "It couldn't be saved" };
    }
    void emitTo("capture", "kp:capture-saved", reply);
  });

  // knowledgehub://open?path=… or ?title=… (PLAN.md §26): the page, by its vault path or its title. Rust keeps the link
  // until it's taken (`open_take`), so one that started the app opens here once the vault is ready; an app built
  // before that has no open_take, and the event's own params are used
  const openPage = (p: Record<string, string>) => {
    const ix = getIndex();
    const path = p.path && ix.docs.has(p.path) ? p.path : p.path && ix.docs.has(`${p.path}.md`) ? `${p.path}.md` : p.title ? resolve(ix, p.title) : undefined;
    if (path) location.hash = docHref(path);
    else showToast(p.title || p.path ? `Nothing called “${p.title ?? p.path}” in the vault` : "knowledgehub://open needs ?path= or ?title=");
  };
  const takeOpen = (fallback?: Record<string, string>) =>
    invoke<Record<string, string> | null>("open_take").then((p) => { if (p) openPage(p); }, () => { if (fallback) openPage(fallback); });
  void listen<Record<string, string>>("kp:open", (p) => void takeOpen(p));
  void takeOpen();

  // the launcher (PLAN.md §26): its rows, built here from the vault, and running them
  void listen<LaunchQuery>("kp:launch-query", (m) => {
    let items: ReturnType<typeof launchItems> = [];
    try { items = launchItems(getIndex(), m.q, { ...m.ctx, mac: true }, 12); } catch (e) { console.error(e); }
    void emitTo("capture", "kp:launch-results", { id: m.id, items });
  });
  void listen<LaunchRun>("kp:launch-run", (m) => {
    const result = runLaunch(m.item, m.action, { ...m.ctx, mac: true });
    if (result.ok) uploadNow();
    void emitTo("capture", "kp:launch-done", { id: m.id, result });
  });
  // the launcher's word view (PLAN.md §27): Claude from this window, which has the key and the model chosen
  void listen<{ id: string; req: WordReq }>("kp:word-ask", (m) => {
    askWord(m.req).then(
      (r) => void emitTo("capture", "kp:word-answer", { id: m.id, words: r.words, model: r.model }),
      (e: unknown) => void emitTo("capture", "kp:word-answer", { id: m.id, error: e instanceof Error ? e.message : "Claude didn't answer" }),
    );
  });
  // Claude on the clipboard from the launcher (PLAN.md §28): asked here, the answer sent as it comes (every 60 ms)
  const clipJobs = new Map<string, AbortController>();
  void listen<{ id: string; req: ClipReq; text: string }>("kp:clip-ask", (m) => {
    const ac = new AbortController();
    clipJobs.set(m.id, ac);
    let soFar = "";
    let timer = 0;
    askClip(m.req, m.text, (t) => {
      soFar = t;
      timer ||= window.setTimeout(() => { timer = 0; void emitTo("capture", "kp:clip-chunk", { id: m.id, text: soFar }); }, 60);
    }, ac.signal).then(
      (r) => { clearTimeout(timer); void emitTo("capture", "kp:clip-done", { id: m.id, answer: r.answer, model: r.model }); },
      (e: unknown) => { clearTimeout(timer); void emitTo("capture", "kp:clip-done", { id: m.id, error: e instanceof Error ? e.message : "Claude didn't answer" }); },
    ).finally(() => clipJobs.delete(m.id));
  });
  void listen<{ id: string }>("kp:clip-stop", (m) => { clipJobs.get(m.id)?.abort(); });
  // the floating scratch note (PLAN.md §28): its text, written here as it's typed; a change from elsewhere (the sync,
  // the app) is sent to it; its own saves aren't echoed back, but answered with the note's text once it's on disk
  let scratchLast: string | null = null;
  /** What was typed there, put on the note (a window from before 2026-12-25 doesn't say what it was typed on from). */
  const takeTyped = (m: { text: string; base?: string }) => {
    const text = m.base == null ? m.text : ontoNote(m.text, m.base, scratchText().text);
    scratchLast = text;
    saveScratch(text);
    scratchLast = scratchText().text;
    return text;
  };
  void listen<{ id: string }>("kp:scratch-load", (m) => {
    const r = scratchText();
    scratchLast = r.text;
    void emitTo("scratch", "kp:scratch-loaded", { id: m.id, ...r });
  });
  void listen<{ id?: string; text: string; base?: string }>("kp:scratch-save", async (m) => {
    let reply: { id?: string; ok: boolean; text: string };
    try {
      reply = { id: m.id, ok: true, text: takeTyped(m) };
      await flush();
    } catch (e) {
      reply = { id: m.id, ok: false, text: e instanceof Error ? e.message : "It couldn't be saved" };
    }
    void emitTo("scratch", "kp:scratch-saved", reply);
  });
  void listen<{ id: string; text: string; base?: string }>("kp:scratch-note", (m) => {
    let reply: { id: string; ok: boolean; text: string };
    try {
      const r = scratchToNote(takeTyped(m));
      setLaunchUndo(r.undo);
      scratchLast = "";
      uploadNow();
      reply = { id: m.id, ok: true, text: r.text };
    } catch (e) {
      reply = { id: m.id, ok: false, text: e instanceof Error ? e.message : "It couldn't be saved" };
    }
    void emitTo("scratch", "kp:scratch-noted", reply);
  });
  void listen<{ id: string }>("kp:scratch-undo", (m) => {
    const ok = undoLaunch();
    if (ok) uploadNow();
    void emitTo("scratch", "kp:scratch-undone", { id: m.id, ok });
  });
  void listen("kp:scratch-hidden", () => { void flush(); uploadNow(); });
  subscribe(() => {
    if (scratchLast == null) return;
    const r = scratchText();
    if (r.text === scratchLast) return;
    scratchLast = r.text;
    void emitTo("scratch", "kp:scratch-changed", r);
  });
  // the launcher's preview pane (PLAN.md §28)
  void listen<{ id: string; rowId: string }>("kp:launch-preview", (m) => {
    let preview = null;
    try { preview = previewOf(getIndex(), m.rowId); } catch (e) { console.error(e); }
    void emitTo("capture", "kp:launch-preview-done", { id: m.id, preview });
  });
  // a quick expense from the launcher (PLAN.md §28): Finance is loaded, unlocked and written here
  void listen<{ id: string; op: "state" | "unlock" | "add"; pin?: string; expense?: QuickExpense }>("kp:fin", (m) => {
    void (async () => {
      const q = await import("../finance/quick");
      if (m.op === "state") return q.quickState();
      if (m.op === "unlock") return q.quickUnlock(m.pin ?? "");
      const r = q.quickAdd(m.expense!);
      if (r.ok) { setLaunchUndo(r.undo ?? null); uploadNow(); }
      return { ok: r.ok, text: r.text, undo: !!r.undo } satisfies LaunchResult;
    })().then(
      (result) => void emitTo("capture", "kp:fin-answer", { id: m.id, result }),
      (e: unknown) => void emitTo("capture", "kp:fin-answer", { id: m.id, error: e instanceof Error ? e.message : "Finance didn't answer" }),
    );
  });
  void listen<{ id: string }>("kp:launch-undo", (m) => {
    const ok = undoLaunch();
    if (ok) uploadNow();
    void emitTo("capture", "kp:launch-undone", { id: m.id, ok });
  });

  // the menu bar menu: flashcards due and a running fast, every minute and after vault changes
  let last = "";
  const status = () => {
    const ix = getIndex();
    const now = Date.now();
    const due = reviewQueue(collectCards(ix, readCards()).cards, now).length;
    let fast: string | null = null;
    fastPath = undefined;
    for (const d of ix.docs.values()) {
      const h = d.habit;
      if (!h?.timer || !h.started) continue;
      const done = hoursSince(h.started, new Date(now));
      const aim = timerAim(h);
      fast = `${iconText(h.icon) ? iconText(h.icon) + " " : ""}${d.title} · ${fmtHours(done)}${aim ? ` of ${fmtHours(aim)}` : ""}`;
      fastPath = d.path;
      break;
    }
    const key = `${due}|${fast}`;
    if (key === last) return;
    last = key;
    void invoke("tray_status", { cards: due, fast });
  };
  let t = 0;
  subscribe(() => { clearTimeout(t); t = window.setTimeout(status, 1000); });
  setInterval(status, 60_000);
  status();

  // what WebKit offers inside the app, for the terminal under `npm run mac` (PLAN.md §7, milestone 20)
  void report(invoke);
}

/** Topics in tree order, a subtopic indented under its parent. */
function topicOptions(ix: Index): TopicOption[] {
  const out: TopicOption[] = [];
  const all = [...ix.topics.values()];
  const walk = (ids: string[], depth: number) => {
    for (const t of ids.map((id) => ix.topics.get(id)).filter((x) => !!x).sort((a, b) => a.name.localeCompare(b.name))) {
      out.push({ id: t.id, label: `${"   ".repeat(depth)}${iconText(t.icon) ? iconText(t.icon) + " " : ""}${t.name}` });
      walk(t.children, depth + 1);
    }
  };
  walk(all.filter((t) => !t.parent || !ix.topics.has(t.parent)).map((t) => t.id), 0);
  return out;
}

function saveCapture(c: CaptureSave): string {
  if (c.mode === "link") {
    const u = c.url?.trim() ?? "";
    if (u && !isHttpUrl(u)) throw new Error("That doesn't look like a web address (it should start with https://).");
    const t = c.title?.trim() || (u ? titleFromUrl(u) : "");
    if (!t) throw new Error("Give it a title or a link.");
    createResource({
      title: t, url: u || undefined, type: (u && guessType(u)) || "article", topics: c.topics, status: c.status ?? "saved",
      notes: c.note, provisional: !!u && !c.title?.trim(),
    });
    return c.topics.length ? "Saved" : "Saved to the Inbox";
  }
  if (!c.note?.trim() && !c.title?.trim()) throw new Error("Write something first.");
  const { title, body } = noteParts(c.title ?? "", c.note ?? "");
  createNote({ title, body: body ? body + "\n" : "", topics: c.topics });
  return c.topics.length ? "Note saved" : "Note saved to the Inbox";
}

async function report(invoke: Invoke) {
  const nav = navigator as Navigator & { setAppBadge?: unknown };
  let persisted: boolean | string = "n/a";
  try { persisted = (await navigator.storage?.persisted?.()) ?? "n/a"; } catch { /* not offered */ }
  let sw = "missing";
  try { sw = "serviceWorker" in navigator ? ((await navigator.serviceWorker.getRegistration()) ? "registered" : "offered") : "missing"; } catch (e) { sw = `error: ${String(e)}`; }
  const lines = {
    url: location.href,
    indexedDB: typeof indexedDB !== "undefined",
    storagePersisted: persisted,
    serviceWorker: sw,
    pushManager: "PushManager" in window,
    notification: typeof Notification !== "undefined" ? Notification.permission : "missing",
    badge: typeof nav.setAppBadge === "function",
    audioContext: typeof AudioContext !== "undefined",
    worker: typeof Worker !== "undefined",
    speech: "speechSynthesis" in window,
    clipboard: !!navigator.clipboard,
  };
  await invoke("mac_log", { line: JSON.stringify(lines) }).catch(() => { /* an older app without it */ });
}
