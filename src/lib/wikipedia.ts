/* Looking a word up in Wikipedia (PLAN.md §47): the page summary in the word's language, then English for a word in
   Latin letters; only the word is sent; answers kept in memory for the session. Reading the answer is
   shared/wikipedia.ts. */
import { readWikiSummary, wikipediaApi, wikisFor, type WikiSummary } from "../../shared/wikipedia.ts";

const cache = new Map<string, WikiSummary | null>();

async function fetchOne(lang: string, word: string, signal?: AbortSignal): Promise<WikiSummary | null> {
  const key = `${lang}:${word}`;
  if (cache.has(key)) return cache.get(key)!;
  const res = await fetch(wikipediaApi(lang, word), { signal });
  if (res.status === 404) { cache.set(key, null); return null; }
  if (!res.ok) throw new Error(`Wikipedia answered ${res.status}`);
  const s = readWikiSummary(await res.json().catch(() => null), lang);
  cache.set(key, s);
  return s;
}

/** Wikipedia's summary for a word, or null when no wiki asked has an article for it. Throws when offline or when
    Wikipedia doesn't answer (the drawer then leaves it out). */
export async function lookupWikipedia(word: string, lang: string | undefined, signal?: AbortSignal): Promise<WikiSummary | null> {
  const w = word.trim();
  if (!w) return null;
  for (const l of wikisFor(w, lang)) {
    const s = await fetchOne(l, w, signal);
    if (s) return s;
  }
  return null;
}
