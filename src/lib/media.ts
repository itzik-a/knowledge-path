import { useSyncExternalStore } from "react";

/** Whether `query` matches now (and again when it changes). */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (l) => { const m = matchMedia(query); m.addEventListener("change", l); return () => m.removeEventListener("change", l); },
    () => matchMedia(query).matches,
  );
}
