/* The Garmin watch's files in Workout Path's gist (src/workout/lib/watch.ts: wpw-index.txt and one per workout), written
   by the hub once it has taken over (`switchedAt` in the library, PLAN.md §11 milestone 37) on devices with the gist
   token. The watch app and the address saved in it don't change.

   Started from main.tsx on devices that have the token (so a change synced from another device reaches the watch
   even if Training isn't opened here). After a change: 5 s, then at most one write a minute while editing; right
   away when the app is left. What was last sent is remembered per device (`knowledgePath.watchSent`, a hash per
   file), so an unchanged state costs nothing; before writing, the gist is read, so files another device wrote
   already aren't sent again and stale ones are removed. */
import { useSyncExternalStore } from "react";
import { getState, importWorkoutPath, subscribe, update } from "./store";
import { getGist, GistError, patchGist, readGist, readWorkoutPath } from "./gist";
import { hash, watchFiles, WATCH_PREFIX } from "../lib/watch";

const SENT = "knowledgePath.watchSent";
const GAP_MS = 60_000;

export interface WatchStatus { kind: "off" | "waiting" | "busy" | "ok" | "error"; at?: number; text?: string }
let status: WatchStatus = { kind: "off" };
const listeners = new Set<() => void>();
const set = (s: WatchStatus) => { status = s; listeners.forEach((l) => l()); };
export const useWatchStatus = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => status);

const sentHashes = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(SENT) || "{}") as Record<string, string>; } catch { return {}; } };
const saveSent = (m: Record<string, string>) => { try { localStorage.setItem(SENT, JSON.stringify(m)); } catch { /* this visit only */ } };

const on = () => !!getState().switchedAt && !!getGist()?.gistId;

/** The files the watch should have now, and whether they differ from what this device last sent. */
function wanted(): { files: Record<string, string>; changed: boolean } {
  const files = watchFiles(getState());
  const sent = sentHashes();
  const names = Object.keys(files);
  const changed = names.length !== Object.keys(sent).length || names.some((n) => sent[n] !== hash(files[n]));
  return { files, changed };
}

let timer: ReturnType<typeof setTimeout> | undefined;
let lastWrite = 0;
let running: Promise<void> | null = null;

/** Write the watch's files now (Training settings' Update the watch now, the switch-over, leaving the app). */
export function sendWatchNow(force = false): Promise<void> {
  clearTimeout(timer);
  const run = async () => {
    if (!on()) { set({ kind: "off" }); return; }
    const { files, changed } = wanted();
    if (!changed && !force) { if (status.kind !== "ok") set({ kind: "ok", at: status.at }); return; }
    if (!navigator.onLine) { set({ kind: "waiting", text: "Offline: the watch gets the changes when this device is online again." }); return; }
    set({ kind: "busy" });
    try {
      const g = await readGist();
      const patch: Record<string, { content: string } | null> = {};
      for (const [name, text] of Object.entries(files)) if (g.files[name]?.content !== text) patch[name] = { content: text };
      for (const name of Object.keys(g.files)) if (name.startsWith(WATCH_PREFIX) && !(name in files)) patch[name] = null;
      if (Object.keys(patch).length) await patchGist(patch);
      saveSent(Object.fromEntries(Object.entries(files).map(([n, t]) => [n, hash(t)])));
      lastWrite = Date.now();
      set({ kind: "ok", at: lastWrite });
    } catch (e) {
      set({ kind: "error", at: Date.now(), text: e instanceof GistError ? e.message : "Couldn't reach GitHub; trying again after the next change." });
    }
  };
  running = (running ?? Promise.resolve()).then(run, run);
  return running;
}

let seen: unknown = null;
function schedule() {
  const st = getState();
  if (st === seen) return; // a vault change that isn't Training's (the state object is the same)
  seen = st;
  if (!on()) return;
  if (!wanted().changed) return;
  clearTimeout(timer);
  set({ kind: "waiting" });
  timer = setTimeout(() => { void sendWatchNow(); }, Math.max(5000, lastWrite + GAP_MS - Date.now()));
}

/** What Workout Path looks for in the gist: once it's there, it shows "Moved to Knowledge Hub", stays read-only and
    stops writing the watch's files. */
export const MOVED_FILE = "workout-path-moved.json";
const HUB_URL = "https://itzik-a.github.io/knowledge-path/#train";

/** Take over from Workout Path: bring in its latest once more, mark the switch (synced), tell Workout Path through
    the gist, and write the watch's files. */
export async function switchOver(): Promise<void> {
  importWorkoutPath(await readWorkoutPath());
  update((s) => { s.switchedAt = Date.now(); });
  await patchGist({ [MOVED_FILE]: { content: JSON.stringify({ movedAt: new Date().toISOString(), to: HUB_URL }, null, 2) + "\n" } });
  startWatchSync();
  await sendWatchNow(true);
}

/** Back to Workout Path (before retiring it): it works again and writes the watch's files itself. */
export async function undoSwitchOver(): Promise<void> {
  await patchGist({ [MOVED_FILE]: null });
  update((s) => { delete s.switchedAt; });
  set({ kind: "off" });
}

let started = false;
export function startWatchSync() {
  if (started) return;
  started = true;
  subscribe(schedule);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && status.kind === "waiting") void sendWatchNow(); });
  window.addEventListener("online", schedule);
  schedule();
}
