/* Translating a selected word (PLAN.md §45, the word drawer): Google Translate v2 from the browser with the Google
   Cloud key the voices use (src/lib/cloudTts.ts), only when that key is on this device and translation isn't
   switched off there. Only the word goes to Google. Answers are kept in memory for the session; the characters sent
   are tallied per month on this device (`knowledgePath.translateChars`). Where a translation goes is one choice for
   all devices, `translateTo` in `.hub/settings.json` (Hebrew unless chosen; a Hebrew word goes into English). The
   request and answer are shared/translate.ts. */
import { useSyncExternalStore } from "react";
import { TRANSLATE_API, readTranslation, translateBody, translateError, translateTarget } from "../../shared/translate.ts";
import { getGooglePrefs, googleKey, useGoogleKey, useGooglePrefs } from "./cloudTts";
import { readSettings, useSettings, writeSetting } from "../state/settings";

export class TranslateError extends Error {}

/** Translation can be asked: a Google key here, and not switched off. */
export const translateOn = () => !!googleKey() && getGooglePrefs().translate !== false;
export function useTranslateOn() {
  const key = useGoogleKey();
  const p = useGooglePrefs();
  return !!key && p.translate !== false;
}

/** The language translations go into (all devices). */
export const translateIntoOf = (s: Record<string, unknown> = readSettings()) => (typeof s.translateTo === "string" && s.translateTo ? s.translateTo : "he");
export const useTranslateInto = () => translateIntoOf(useSettings());
export const setTranslateInto = (code: string) => writeSetting("translateTo", code === "he" ? undefined : code);

const cache = new Map<string, { text: string; from?: string; to: string }>();
let fetchImpl: typeof fetch = (...a) => fetch(...a);
export const setTranslateFetchForTests = (f: typeof fetch) => { fetchImpl = f; };

/** A word's translation: into the chosen language (English for a word already in it), the language Google found. */
export async function translateWord(word: string, signal?: AbortSignal): Promise<{ text: string; from?: string; to: string }> {
  const key = googleKey();
  if (!key) throw new TranslateError("Add your Google Cloud key in Vault & settings → Google to see translations.");
  const to = translateTarget(word, translateIntoOf());
  const id = `${to}|${word}`;
  const hit = cache.get(id);
  if (hit) return hit;
  let res: Response;
  try {
    res = await fetchImpl(`${TRANSLATE_API}?key=${encodeURIComponent(key)}`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(translateBody(word, to)), signal,
    });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new TranslateError(navigator.onLine === false ? "You're offline: translation needs the internet." : "Google Translate didn't answer.");
  }
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) throw new TranslateError(translateError(res.status, json));
  const t = readTranslation(json);
  if (!t) throw new TranslateError("Google Translate gave no answer.");
  countChars(word.length);
  const out = { ...t, to };
  cache.set(id, out);
  return out;
}

// ── the characters sent, per month (this device) ─────────────────────────────
const CHARS = "knowledgePath.translateChars";
const month = () => new Date().toISOString().slice(0, 7);
const subs = new Set<() => void>();
function readChars(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(CHARS) ?? "{}") as Record<string, number>; } catch { return {}; }
}
let now = typeof localStorage !== "undefined" ? (readChars()[month()] ?? 0) : 0;
function countChars(n: number) {
  if (typeof localStorage === "undefined") return;
  const all = readChars();
  const m = month();
  all[m] = (all[m] ?? 0) + n;
  for (const k of Object.keys(all).sort().slice(0, -12)) delete all[k];
  localStorage.setItem(CHARS, JSON.stringify(all));
  now = all[m];
  subs.forEach((f) => f());
}
export const useTranslateChars = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => now);
