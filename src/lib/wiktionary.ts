/* Looking a word up in Wiktionary (PLAN.md §27): its REST API, no key, open to browsers (CORS), only the word is
   sent. The word as typed, then in lower case; answers kept in memory for the session. No vault here, so the Mac
   app's launcher window uses it directly. Reading the answer is shared/words.ts. */
import { readWiktionary, wiktionaryApi, type WordEntry } from "../../shared/words.ts";

const cache = new Map<string, WordEntry[]>();

export class LookupError extends Error {}

async function fetchOne(word: string, signal?: AbortSignal): Promise<WordEntry[]> {
  const hit = cache.get(word);
  if (hit) return hit;
  let res: Response;
  try { res = await fetch(wiktionaryApi(word), { signal }); }
  catch (e) {
    if (signal?.aborted) throw e;
    throw new LookupError(navigator.onLine === false ? "You're offline: Wiktionary needs the internet." : "Wiktionary didn't answer. Try again in a moment.");
  }
  if (res.status === 404) { cache.set(word, []); return []; }
  if (!res.ok) throw new LookupError(res.status === 429 ? "Wiktionary asks to slow down; try again in a minute." : `Wiktionary answered ${res.status}.`);
  const entries = readWiktionary(await res.json().catch(() => null));
  cache.set(word, entries);
  return entries;
}

/** Every language's entries for the word ([] when Wiktionary has none); `word` is what was found under. */
export async function lookupWiktionary(word: string, signal?: AbortSignal): Promise<{ word: string; entries: WordEntry[] }> {
  const w = word.trim();
  const first = await fetchOne(w, signal);
  if (first.length) return { word: w, entries: first };
  const lower = w.toLowerCase();
  if (lower !== w) {
    const second = await fetchOne(lower, signal);
    if (second.length) return { word: lower, entries: second };
  }
  return { word: w, entries: [] };
}
