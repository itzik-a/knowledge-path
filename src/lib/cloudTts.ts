/* Google voices (PLAN.md §29): Google Cloud Text-to-Speech (Chirp 3 HD where a language has it, else Studio / Neural2 /
   WaveNet) with my own Google Cloud API key, for Listen and Say it; ported from Language Path's src/lib/cloudTts.ts.
   - Off unless switched on (Vault & settings → Google, or the Aa panel) and a key is on this device. While on, the text
     being read goes from here to Google and nowhere else; never a locked page's (Listen reads it with the device's own
     voice), and Finance is never read aloud.
   - The key and the switch stay on this device (localStorage, not the vault). Clips are cached in IndexedDB
     (db "knowledgePath-tts", not synced), so a paragraph is synthesised once per voice; they're kept with their words, so
     locking a note forgets the ones made of it, and locking the device all of them. The characters sent each month are
     tallied per device (`knowledgePath.googleChars`).
   - Clips play through one <audio> element that the tap asking for speech unlocks (iOS and Safari let it play later,
     after the clip has been fetched; `unlockCloud`). Any failure (offline, a bad key, play refused) is the caller's to fall back on. */
import { useSyncExternalStore } from "react";
import { openDB, type IDBPDatabase } from "idb";
import { getSecret, setSecret } from "./secrets";

const API = "https://texttospeech.googleapis.com/v1";
const KEY = "knowledgePath.googleKey";
const PREFS = "knowledgePath.google";
const CHARS = "knowledgePath.googleChars";

// ── the key, the switch and the chosen voices (this device) ─────
export interface GooglePrefs {
  on: boolean;
  /** translate a selected word with Google Translate (the word drawer, src/lib/translate.ts); on unless false */
  translate?: boolean;
  /** a voice name per language code ("he-IL"); none = Google's best for it */
  voice: Record<string, string>;
}
const listeners = new Set<() => void>();
const emit = () => { listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

function readPrefs(): GooglePrefs {
  try { const v = localStorage.getItem(PREFS); if (v) return { on: false, voice: {}, ...JSON.parse(v) }; } catch { /* default */ }
  return { on: false, voice: {} };
}
let prefs: GooglePrefs = typeof localStorage !== "undefined" ? readPrefs() : { on: false, voice: {} };
let key = getSecret(KEY) ?? "";
// the launcher (another window of the Mac app) sees a change made in the main one
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === PREFS) { prefs = readPrefs(); emit(); }
    if (e.key === KEY) { key = e.newValue ?? ""; emit(); }
  });
}

export const googleKey = () => key;
export const getGooglePrefs = () => prefs;
export function setGoogleKey(k: string | null) {
  key = k?.trim() ?? "";
  void setSecret(KEY, key || null);
  emit();
}
export function setGooglePrefs(patch: Partial<GooglePrefs>) {
  prefs = { ...prefs, ...patch, voice: { ...prefs.voice, ...patch.voice } };
  for (const [k, v] of Object.entries(prefs.voice)) if (!v) delete prefs.voice[k];
  localStorage.setItem(PREFS, JSON.stringify(prefs));
  emit();
}
/** Google voices are used: switched on, with a key on this device. */
export const googleOn = () => prefs.on && !!key;
export const useGoogleKey = () => useSyncExternalStore(subscribe, googleKey);
export const useGooglePrefs = () => useSyncExternalStore(subscribe, getGooglePrefs);
export const useGoogleOn = () => useSyncExternalStore(subscribe, googleOn);

// ── voices ──────────────────────────────────────────────────────
/** Google's language code for a speech tag: Arabic is "ar-XA" (Modern Standard Arabic), Chinese "cmn-CN". */
export function cloudLang(tag: string): string {
  if (/^ar\b/.test(tag)) return "ar-XA";
  if (/^zh-CN$/i.test(tag)) return "cmn-CN";
  return tag;
}

export interface CloudVoice { name: string; label: string; kind: string; rank: number; gender: string }
interface RawVoice { name: string; languageCodes: string[]; ssmlGender?: string }

const KINDS: [RegExp, string, number][] = [
  [/Chirp3-HD/, "Chirp 3 HD", 5], [/Chirp-HD/, "Chirp HD", 4], [/Studio/, "Studio", 3], [/Neural2/, "Neural2", 3],
  [/Wavenet/, "WaveNet", 2], [/Polyglot|News/, "News", 1],
];

/** The voices of one language, most natural first: Chirp 3 HD › Chirp HD › Studio / Neural2 › WaveNet › Standard. */
export function rankVoices(raw: RawVoice[], code: string): CloudVoice[] {
  return raw.filter((v) => v.languageCodes.includes(code)).map((v) => {
    const [, kind, rank] = KINDS.find(([re]) => re.test(v.name)) ?? [null, "Standard", 0];
    const short = rank === 5 ? v.name.split("-").pop()! : v.name.split("-").slice(2).join(" ");
    const gender = (v.ssmlGender ?? "").toLowerCase().replace("neutral", "");
    return { name: v.name, kind, rank, gender, label: `${short} · ${kind}${gender ? `, ${gender}` : ""}` };
  }).sort((a, b) => b.rank - a.rank || (a.gender === "female" ? -1 : 0) - (b.gender === "female" ? -1 : 0) || a.name.localeCompare(b.name));
}

let fetchImpl: typeof fetch = (...a) => fetch(...a);
export const setFetchForTests = (f: typeof fetch) => { fetchImpl = f; };

async function call(path: string, k: string, body?: unknown) {
  const res = await fetchImpl(`${API}/${path}${path.includes("?") ? "&" : "?"}key=${encodeURIComponent(k)}`, body
    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
    : undefined);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `Google answered ${res.status}`);
  return data;
}

const listed = new Map<string, Promise<CloudVoice[]>>();
/** Google's voices for a speech tag ("he-IL"), best first; asked once per key and language. */
export function listVoices(tag: string, k = key): Promise<CloudVoice[]> {
  const code = cloudLang(tag);
  const id = `${k}|${code}`;
  if (!listed.has(id)) {
    const p = call(`voices?languageCode=${code}`, k).then((d) => rankVoices(d.voices ?? [], code));
    p.catch(() => listed.delete(id));
    listed.set(id, p);
  }
  return listed.get(id)!;
}

/** The voice to use for a speech tag: the one chosen on this device, else Google's best. */
export async function voiceFor(tag: string, k = key): Promise<string> {
  const chosen = prefs.voice[cloudLang(tag)];
  if (chosen) return chosen;
  const best = (await listVoices(tag, k))[0];
  if (!best) throw new Error(`Google has no voice for ${tag}`);
  return best.name;
}

// ── the characters sent, per month (this device) ────────────────
const month = () => new Date().toISOString().slice(0, 7);
function readChars(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(CHARS) ?? "{}") as Record<string, number>; } catch { return {}; }
}
let charsNow = typeof localStorage !== "undefined" ? (readChars()[month()] ?? 0) : 0;
function countChars(n: number) {
  if (typeof localStorage === "undefined") return;
  const all = readChars();
  const m = month();
  all[m] = (all[m] ?? 0) + n;
  for (const k of Object.keys(all).sort().slice(0, -12)) delete all[k];
  localStorage.setItem(CHARS, JSON.stringify(all));
  charsNow = all[m];
  emit();
}
export const googleCharsThisMonth = () => charsNow;
export const useGoogleChars = () => useSyncExternalStore(subscribe, googleCharsThisMonth);

// ── clip cache ──────────────────────────────────────────────────
const MAX_CLIPS = 1500;
let db: Promise<IDBPDatabase> | undefined;
const getDb = () => (db ??= openDB("knowledgePath-tts", 1, {
  upgrade(d) { d.createObjectStore("clips", { keyPath: "k" }).createIndex("at", "at"); },
}));

async function prune(d: IDBPDatabase) {
  if ((await d.count("clips")) <= MAX_CLIPS) return;
  const tx = d.transaction("clips", "readwrite");
  let cur = await tx.store.index("at").openCursor();
  for (let n = 0; cur && n < 300; n++) { await cur.delete(); cur = await cur.continue(); }
  await tx.done;
}

/** Empty this device's clip cache. */
export async function clearClips() {
  if (typeof indexedDB === "undefined") return;
  const d = await getDb().catch(() => undefined);
  await d?.clear("clips").catch(() => {});
}

/** Forget the clips that say any of these texts, whichever the voice. */
export async function forgetClips(texts: Set<string>) {
  if (typeof indexedDB === "undefined") return;
  const d = await getDb().catch(() => undefined);
  const keys = (await d?.getAllKeys("clips").catch(() => [])) ?? [];
  for (const k of keys as string[]) if (texts.has(k.slice(k.indexOf("|") + 1))) await d!.delete("clips", k).catch(() => {});
}

const inflight = new Map<string, Promise<ArrayBuffer>>();

/** MP3 of one text in one voice, from the cache or from Google. */
export function synth(text: string, tag: string, voice: string, k = key): Promise<ArrayBuffer> {
  const id = `${voice}|${text}`;
  if (inflight.has(id)) return inflight.get(id)!;
  const p = (async () => {
    const d = typeof indexedDB !== "undefined" ? await getDb().catch(() => undefined) : undefined;
    const hit = await d?.get("clips", id).catch(() => undefined);
    if (hit) return hit.mp3 as ArrayBuffer;
    const r = await call("text:synthesize", k, {
      input: { text }, voice: { languageCode: cloudLang(tag), name: voice }, audioConfig: { audioEncoding: "MP3" },
    });
    countChars(text.length);
    const bin = atob(r.audioContent ?? "");
    const mp3 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) mp3[i] = bin.charCodeAt(i);
    if (d) { await d.put("clips", { k: id, mp3: mp3.buffer, at: Date.now() }).catch(() => {}); void prune(d).catch(() => {}); }
    return mp3.buffer;
  })();
  inflight.set(id, p);
  void p.finally(() => inflight.delete(id)).catch(() => {});
  return p;
}

/** Fetch a clip ahead (the next piece while one plays); failures are left to when it's played. */
export function prefetchCloud(text: string, tag: string) {
  if (!googleOn() || !text.trim()) return;
  void voiceFor(tag).then((v) => synth(text, tag, v)).catch(() => {});
}

// ── playing ─────────────────────────────────────────────────────
const SILENT = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=";
let audio: HTMLAudioElement | undefined;
const getAudio = () => (audio ??= new Audio());
let unlocked = false;
/** iOS and Safari let an <audio> element play later on its own once it has played inside a tap or key press: a moment of
    silence, in the tap that asks for speech and never before one. Any play, even of silence, takes the iPhone's sound
    from what's playing in another app, so opening the app mustn't (until 2026-12-29 its first tap stopped YouTube). */
export function unlockCloud() {
  if (unlocked || typeof Audio === "undefined" || navigator.userActivation?.isActive === false) return;
  unlocked = true;
  const a = getAudio();
  a.src = SILENT;
  void a.play().catch(() => {});
}

let playing = 0;

/** Say `text` in this device's Google voice for `tag`. Resolves true when it ended, false when it was stopped (by
    `stopCloud` or another clip); rejects when Google or the playing failed, for the caller to use the device's voice. */
export async function playCloud(text: string, tag: string, rate: number): Promise<boolean> {
  const mine = ++playing;
  getAudio().pause();
  unlockCloud(); // before anything is waited for, so still in the tap
  const mp3 = await synth(text, tag, await voiceFor(tag));
  if (mine !== playing) return false;
  const a = getAudio();
  const url = URL.createObjectURL(new Blob([mp3], { type: "audio/mpeg" }));
  return new Promise<boolean>((resolve, reject) => {
    let done = false;
    const finish = (r: () => void) => {
      if (done) return;
      done = true;
      a.onended = a.onerror = a.onpause = null;
      URL.revokeObjectURL(url);
      r();
    };
    a.onended = () => finish(() => resolve(mine === playing));
    a.onerror = () => finish(() => (mine === playing ? reject(new Error("The clip couldn't be played")) : resolve(false)));
    a.onpause = () => { if (mine !== playing) finish(() => resolve(false)); };
    a.src = url;
    a.playbackRate = rate;
    a.preservesPitch = true;
    a.play().catch((e: unknown) => {
      if (e instanceof Error && e.name === "NotAllowedError") unlocked = false; // the next tap tries again
      finish(() => (mine === playing ? reject(e instanceof Error ? e : new Error("Play was refused")) : resolve(false)));
    });
  });
}

/** Stop the clip playing (its `playCloud` resolves false). */
export function stopCloud() {
  playing++;
  audio?.pause();
}

/** The speed of the clip playing, at once. */
export function setCloudRate(rate: number) {
  if (audio) audio.playbackRate = rate;
}
