/* EPUBs made on this device (on the sync service, where there's no GitHub Action to make them; PLAN.md §43): one per
   book, kept in memory until saved or discarded, never in the vault. */
import { useSyncExternalStore } from "react";

export interface EpubHere {
  url: string;
  title?: string;
  state: "making" | "ready" | "error";
  done?: number;
  of?: number;
  file?: File;
  chapters?: number;
  failed?: number;
  error?: string;
}

const made = new Map<string, EpubHere>();
const stops = new Set<string>();
const subs = new Set<() => void>();
const put = (e: EpubHere | null, url: string) => { if (e) made.set(url, e); else made.delete(url); subs.forEach((f) => f()); };

export function useEpubHere(url?: string): EpubHere | undefined {
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => (url ? made.get(url) : undefined));
}

export async function makeEpubHere(url: string, title?: string) {
  if (made.get(url)?.state === "making") return;
  stops.delete(url);
  put({ url, title, state: "making" }, url);
  try {
    const { buildEpubHere } = await import("./epubBuild");
    const b = await buildEpubHere(url, {
      progress: (done, of) => { if (!stops.has(url)) put({ url, title, state: "making", done, of }, url); },
      stopped: () => stops.has(url),
    });
    if (stops.has(url)) return;
    put({ url, title: b.title, state: "ready", file: new File([b.data as BlobPart], b.file, { type: "application/epub+zip" }), chapters: b.chapters, failed: b.failed }, url);
  } catch (e) {
    if (!stops.has(url)) put({ url, title, state: "error", error: (e as Error).message }, url);
  }
}

export function forgetEpubHere(url: string) { stops.add(url); put(null, url); }
