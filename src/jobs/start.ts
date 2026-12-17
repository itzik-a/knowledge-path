/* When the enricher runs on the device (PLAN.md §43, milestone 177): only once the vault is on the sync service
   (GitHub's Action does it before), after a sync, while the app is in front and online, when a saved link or recipe
   waits to be filled in or a book to be fetched. The heavy part (src/jobs/enrich.ts, with the page reader) loads
   only then. At most one run at a time, and not again within a minute (a link that can't be merged now waits). */
import { getIndex, onLocalChange } from "../state/store";
import { hubActive, whenInbox } from "../state/hubsync";
import { onSynced, syncNow } from "../state/sync";

let running = false;
let lastRun = 0;
let timer = 0;
const listeners = new Set<() => void>();
export const enricherRunning = () => running;
export function onEnricher(f: () => void) { listeners.add(f); return () => { listeners.delete(f); }; }

const waiting = () => [...getIndex().docs.values()].some((d) =>
  ((d.kind === "resource" || d.kind === "recipe") && d.fm.enrich === "pending") || (d.kind === "resource" && d.fm.book === "pending"));

function schedule(ms = 3000) { clearTimeout(timer); timer = window.setTimeout(() => void run(), ms); }

async function run() {
  if (running || !hubActive() || document.visibilityState !== "visible" || !navigator.onLine || !waiting()) return;
  if (Date.now() - lastRun < 60_000) { schedule(60_000 - (Date.now() - lastRun)); return; }
  running = true; lastRun = Date.now();
  listeners.forEach((f) => f());
  try {
    const { runEnricher } = await import("./enrich");
    const r = await runEnricher();
    if (r.tried) void syncNow();
  } catch (e) {
    console.warn("enricher:", e);
  } finally {
    running = false;
    listeners.forEach((f) => f());
  }
}

const fileInbox = () => { if (hubActive()) void import("./inbox").then((m) => m.fileInbox()); };

export function startJobs() {
  onSynced(() => schedule());
  onLocalChange(() => schedule(5000)); // a link saved here
  whenInbox(fileInbox);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { schedule(); fileInbox(); } });
  window.addEventListener("online", () => { schedule(); fileInbox(); });
  schedule(8000);
  setTimeout(fileInbox, 5000);
}
