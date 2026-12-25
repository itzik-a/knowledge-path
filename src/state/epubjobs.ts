/* EPUBs of rsarchive.org books (PLAN.md §54). The sync service makes them (hub-sync's src/epubs.ts), so one goes on
   with the app closed; this follows them: what's being made, and when one is ready its file, fetched ahead so Save
   can hand it over within the tap (the share sheet needs that). Saved or discarded, the service forgets it (else after
   a week). Nothing goes in the vault. Every signed-in device sees them: start one on the iPhone, save it on the Mac. */
import { useSyncExternalStore } from "react";
import { handOver } from "../lib/handover";
import { showToast } from "../lib/toast";
import { hubActive, hubApi, HubError, signedIn } from "./hubsync";

export interface EpubJob {
  id: string;
  url: string;
  /** the book's own title, once its contents are read */
  title: string | null;
  state: "waiting" | "making" | "ready" | "failed";
  /** what's being fetched, `done` of `total` */
  what: "chapters" | "images" | null;
  done: number;
  total: number;
  file: string | null;
  size: number;
  chapters: number;
  /** pages that couldn't be read */
  missing: number;
  error: string | null;
}

const POLL_MS = 3000;
let jobs: EpubJob[] = [];
/** ready ones' files, in memory only */
const files = new Map<string, File>();
/** saved or discarded here: out of sight at once, and asked again if the service couldn't be told */
const gone = new Set<string>();
/** links just tapped, until the service answers */
const asking = new Set<string>();
/** ready ones already offered in a toast since the app opened */
const offered = new Set<string>();
let timer: ReturnType<typeof setTimeout> | undefined;
let busy: Promise<void> | null = null;

const subs = new Set<() => void>();
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
const plain = (url: string) => url.split("#")[0];

export function putEpubs(list: EpubJob[]) {
  jobs = list.filter((j) => !gone.has(j.id));
  for (const id of files.keys()) if (!jobs.some((j) => j.id === id)) files.delete(id);
  subs.forEach((f) => f());
}

export const useEpubs = () => useSyncExternalStore(sub, () => jobs);
export const epubFor = (url?: string) => (url ? jobs.find((j) => j.url === plain(url)) : undefined);
export const useEpubFor = (url?: string) => useSyncExternalStore(sub, () => epubFor(url));
/** Tapped, and the service hasn't answered yet. */
export const useEpubAsked = (url?: string) => useSyncExternalStore(sub, () => !!url && asking.has(plain(url)));
/** Its file is here, so Save works at once. */
export const useEpubFile = (id: string) => useSyncExternalStore(sub, () => files.has(id));

/** Ask the service how they're going, fetch the ready ones' files, and look again while one is being made. */
export function refreshEpubs(): Promise<void> {
  return (busy ??= look().finally(() => { busy = null; again(); }));
}
async function look() {
  if (!hubActive() || !signedIn()) { putEpubs([]); return; }
  const api = hubApi();
  for (const id of gone) await forget(id);
  try {
    putEpubs((await api<{ epubs: EpubJob[] }>("GET", "/epubs")).epubs);
  } catch { /* offline: as they were */ }
  for (const j of jobs) {
    if (j.state !== "ready" || files.has(j.id)) continue;
    try {
      const data = await api<Uint8Array>("GET", `/epubs/${j.id}/file`, undefined, { raw: true });
      if (gone.has(j.id)) continue;
      files.set(j.id, new File([data as BlobPart], j.file ?? "book.epub", { type: "application/epub+zip" }));
      putEpubs(jobs);
      offer(j);
    } catch { /* the next look tries again */ }
  }
}
function again() {
  clearTimeout(timer);
  const more = jobs.some((j) => j.state === "waiting" || j.state === "making" || (j.state === "ready" && !files.has(j.id)));
  if (more && document.visibilityState === "visible") timer = setTimeout(() => void refreshEpubs(), POLL_MS);
}

/** Say it's ready, once: not on Home or the link's own page, which show it already. */
function offer(j: EpubJob) {
  if (offered.has(j.id)) return;
  offered.add(j.id);
  if (/^(#home.*|#)?$/.test(location.hash) || shown.has(j.id)) return;
  showToast(`${j.title ?? "The EPUB"} is ready`, { label: "Save", run: () => void saveEpub(j) });
}
/** Those a page is showing now (components/Epub.tsx). */
export const shown = new Set<string>();

/** Start one. The service goes on by itself from here. */
export async function makeEpub(url: string) {
  const u = plain(url);
  if (asking.has(u)) return;
  asking.add(u);
  putEpubs(jobs);
  try {
    const j = await hubApi()<EpubJob>("POST", "/epubs", { url: u });
    putEpubs([...jobs.filter((x) => x.url !== j.url), j]);
  } catch (e) {
    showToast(`Couldn't start the EPUB: ${(e as Error).message}`);
  } finally {
    asking.delete(u);
    putEpubs(jobs);
    again();
  }
}

/** From a tap: hand the file over, then the service can forget it. A cancelled share sheet keeps it. */
export async function saveEpub(j: EpubJob) {
  const file = files.get(j.id);
  if (!file) return;
  try {
    if (!(await handOver(file, j.title ?? undefined))) return;
  } catch (e) {
    showToast(`Couldn't save it: ${(e as Error).message}`);
    return;
  }
  showToast("Saved");
  await dropEpub(j.id);
}

/** Cancel one being made, or discard one. */
export async function dropEpub(id: string) {
  gone.add(id);
  putEpubs(jobs);
  await forget(id);
}
async function forget(id: string) {
  try { await hubApi()("DELETE", `/epubs/${id}`); }
  catch (e) { if ((e as HubError).status !== 404) return; } // not reached: told at the next look
  gone.delete(id);
}

export function startEpubs() {
  const now = () => { if (document.visibilityState === "visible") void refreshEpubs(); };
  document.addEventListener("visibilitychange", now);
  window.addEventListener("online", now);
  setTimeout(now, 2000);
}
