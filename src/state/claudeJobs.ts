/* Long Claude answers asked from this device (PLAN.md §21: a person's profile, Explore, a roadmap): each runs as a job outside
   the page, so the page can be left and come back to, and shows how far it is ("N words so far") with Stop. One job
   per key ("profile:<path>", "explore:<topic>"). A finished job writes its result into the vault itself and goes
   away; a failed one stays with its message until it's dismissed or asked again. Nothing survives closing the app:
   then nothing was written, and it can be asked again. */
import { useSyncExternalStore } from "react";

export interface Job {
  key: string;
  started: number;
  /** characters received so far */
  chars: number;
  /** what it's doing now, when it says ("Searching “…”") */
  note?: string;
  error?: string;
}
interface Running extends Job { ac: AbortController }

const jobs = new Map<string, Running>();
const listeners = new Set<() => void>();
let version = 0;
const emit = () => { version++; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** Start a job (replacing a failed one with the same key; nothing if one is running). `work` gets a callback for
    progress (characters so far) and the signal; it writes its own result. False when one was already running. */
export function runJob(key: string, work: (progress: (chars: number, note?: string) => void, signal: AbortSignal) => Promise<void>): boolean {
  const had = jobs.get(key);
  if (had && !had.error) return false;
  const job: Running = { key, started: Date.now(), chars: 0, ac: new AbortController() };
  jobs.set(key, job);
  emit();
  let last = 0;
  const progress = (chars: number, note?: string) => {
    job.chars = chars;
    if (note && note !== job.note) { job.note = note; emit(); return; }
    // a re-render about every 200 characters is plenty
    if (chars - last >= 200) { last = chars; emit(); }
  };
  work(progress, job.ac.signal).then(
    () => { if (jobs.get(key) === job) { jobs.delete(key); emit(); } },
    (e: unknown) => {
      if (jobs.get(key) !== job) return;
      if (job.ac.signal.aborted) jobs.delete(key);
      else job.error = e instanceof Error ? e.message : String(e);
      emit();
    },
  );
  return true;
}

/** Stop a running job (nothing is written) or dismiss a failed one. */
export function stopJob(key: string) {
  const j = jobs.get(key);
  if (!j) return;
  j.ac.abort();
  jobs.delete(key);
  emit();
}

export const jobOf = (key: string): Job | undefined => {
  const j = jobs.get(key);
  return j && { key: j.key, started: j.started, chars: j.chars, note: j.note, error: j.error };
};

/** The job for a key, kept up to date. */
export function useJob(key: string): Job | undefined {
  useSyncExternalStore(subscribe, () => version);
  return jobOf(key);
}

/** "about 1,200 words so far" from the characters streamed (structured output: JSON, so roughly). */
export const wordsSoFar = (chars: number) => `about ${Math.round(chars / 6).toLocaleString()} words so far`;
