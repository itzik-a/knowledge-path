/* Listen (PLAN.md §16, milestone 58): the browser's own speech reads a page aloud, a paragraph at a time, so it's free,
   works offline and sends nothing anywhere; with Google voices switched on (PLAN.md §29, src/lib/cloudTts.ts) each piece
   is a Google clip instead, the next one fetched while one plays, and any failure reads on with the device's voice.
   A locked page is only ever read by a voice of the device itself (`onDevice`). One session at a time, kept here (not in
   React), so it goes on while I move around the app; the dock (components/Listen.tsx) shows it. The paragraphs are read from the page's rendered text
   (`collectBlocks`): each block's own text, in order; the one being read is marked with the CSS Custom Highlight API
   (`::highlight(kp-listen)`), so the page's DOM never changes. Where I stopped is kept per file per device
   (localStorage `knowledgePath.listenPlace`), and the speed and a voice per language too (`knowledgePath.listen`).
   Pausing cancels the speech and starts the paragraph's piece again on resume: speechSynthesis.pause() is unreliable. */
import { useSyncExternalStore } from "react";
import { bodyBlocks, speechChunks, speechLang, speechText, type SpeechLang } from "../../shared/speech.ts";
import { clearClips, forgetClips, googleKey, googleOn, playCloud, prefetchCloud, setCloudRate, stopCloud, unlockCloud } from "./cloudTts";
import { showToast } from "./toast";

/** `lines`: in a note read from its text (the editor), the lines it's on (0-based, inclusive). */
export interface Block { text: string; lang: SpeechLang; lines?: [number, number] }
export interface ListenState {
  /** what's being read: a file path, or a path + "#summary" */
  key: string;
  title: string;
  /** the page to go back to from the dock */
  href: string;
  blocks: Block[];
  /** the paragraph being read */
  i: number;
  playing: boolean;
  rate: number;
  /** a locked page: only this device's own voices, nothing goes to Google */
  onDevice?: boolean;
}

export interface ListenPrefs { rate: number; voice: Partial<Record<SpeechLang, string>> }
const PREFS = "knowledgePath.listen";
const PLACES = "knowledgePath.listenPlace";
export const RATES = [0.8, 1, 1.2, 1.5, 1.75, 2];

const synth = (): SpeechSynthesis | undefined => (typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : undefined);
export const canListen = () => !!synth() && typeof SpeechSynthesisUtterance !== "undefined";

let state: ListenState | null = null;
let els: HTMLElement[] = [];
/** each block's own text nodes, to mark just those */
let nodes: Text[][] = [];
let chunk = 0;
let gen = 0;
/** Google failed in this reading: the device's voice for the rest of it */
let cloudFailed = false;
/** Google takes longer pieces (up to 5000 bytes a request): fewer requests, and sentences flow */
const CLOUD_PIECE = 1200;
const useCloud = () => googleOn() && !cloudFailed && !state?.onDevice;
const piecesOf = (text: string) => speechChunks(text, useCloud() ? CLOUD_PIECE : 220);
const listeners = new Set<() => void>();
const emit = () => { listeners.forEach((l) => l()); };

export const getListen = () => state;
/** Told whenever what's read changes (the editor marks the paragraph being read: editor/listenMark.ts). */
export function onListenChange(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }
export const useListen = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, getListen);

// ── prefs and places ─────────────────────────────────────────────
function readJson<T>(key: string, fallback: T): T {
  try { const v = localStorage.getItem(key); return v ? { ...fallback, ...JSON.parse(v) } : fallback; } catch { return fallback; }
}
let prefs: ListenPrefs = readJson<ListenPrefs>(PREFS, { rate: 1, voice: {} });
const prefListeners = new Set<() => void>();
export const getListenPrefs = () => prefs;
export const useListenPrefs = () => useSyncExternalStore((l) => { prefListeners.add(l); return () => { prefListeners.delete(l); }; }, getListenPrefs);
export function setListenPrefs(patch: Partial<ListenPrefs>) {
  prefs = { ...prefs, ...patch, voice: { ...prefs.voice, ...patch.voice } };
  localStorage.setItem(PREFS, JSON.stringify(prefs));
  prefListeners.forEach((l) => l());
}

type Places = Record<string, { i: number; n: number; at: number }>;
const places = (): Places => readJson<Places>(PLACES, {});
/** Where I stopped in `key` last time (a paragraph index), if not at the start or the end. */
export function placeOf(key: string, n: number): number | undefined {
  const p = places()[key];
  return p && p.i > 0 && p.i < n ? p.i : undefined;
}
function savePlace(key: string, i: number | null, n: number) {
  const all = places();
  if (i == null || i <= 0) delete all[key]; else all[key] = { i, n, at: Date.now() };
  // keep the latest 200
  const keys = Object.keys(all).sort((a, b) => all[b].at - all[a].at);
  for (const k of keys.slice(200)) delete all[k];
  localStorage.setItem(PLACES, JSON.stringify(all));
}

// ── voices ───────────────────────────────────────────────────────
const voiceListeners = new Set<() => void>();
let voices: SpeechSynthesisVoice[] = [];
function loadVoices() { voices = synth()?.getVoices() ?? []; voiceListeners.forEach((l) => l()); }
if (canListen()) { loadVoices(); synth()!.addEventListener?.("voiceschanged", loadVoices); }
/** This device's voices for a language. */
export function voicesFor(lang: SpeechLang): SpeechSynthesisVoice[] {
  return voices.filter((v) => v.lang.toLowerCase().replace("_", "-").startsWith(lang === "he" ? "he" : "en") || (lang === "he" && v.lang.toLowerCase().startsWith("iw")));
}
/** The voice to read with: the one chosen for the language, else the browser's own choice (undefined). For a locked page
    never one that speaks over the network (Chrome lists Google's beside the device's). */
function voiceTo(lang: SpeechLang, onDevice?: boolean): SpeechSynthesisVoice | undefined {
  const all = voicesFor(lang);
  const chosen = prefs.voice[lang] ? all.find((v) => v.voiceURI === prefs.voice[lang]) : undefined;
  if (!onDevice || all.every((v) => v.localService)) return chosen;
  const own = all.filter((v) => v.localService);
  return chosen?.localService ? chosen : own.find((v) => v.default) ?? own[0];
}
export const useVoices = () => useSyncExternalStore((l) => { voiceListeners.add(l); return () => { voiceListeners.delete(l); }; }, () => voices);
const LANG_TAG: Record<SpeechLang, string> = { he: "he-IL", en: "en-US" };

// ── the page's paragraphs ────────────────────────────────────────
const BLOCK = "p, li, h1, h2, h3, h4, h5, h6, td, th, dt, dd, figcaption, .callout-title";
const SKIP = "pre, code, button, svg, sup, input, select, textarea, [aria-hidden='true'], .no-listen";

/** The blocks of text in `root`, in order: each one's own text (a list item's, without its sub-list). */
export function collectBlocks(root: HTMLElement): { els: HTMLElement[]; nodes: Text[][]; blocks: Block[] } {
  const own = new Map<HTMLElement, string>();
  const ownNodes = new Map<HTMLElement, Text[]>();
  const order: HTMLElement[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const p = n.parentElement;
    if (!p || p.closest(SKIP)) continue;
    const el = p.closest<HTMLElement>(BLOCK);
    if (!el || !root.contains(el)) continue;
    if (!own.has(el)) { own.set(el, ""); ownNodes.set(el, []); order.push(el); }
    own.set(el, own.get(el)! + (n.textContent ?? ""));
    ownNodes.get(el)!.push(n as Text);
  }
  const outEls: HTMLElement[] = [], outNodes: Text[][] = [], blocks: Block[] = [];
  for (const el of order) {
    const text = speechText(own.get(el)!);
    if (!/[\p{L}\p{N}]/u.test(text)) continue;
    outEls.push(el);
    outNodes.push(ownNodes.get(el)!);
    blocks.push({ text, lang: speechLang(text) });
  }
  return { els: outEls, nodes: outNodes, blocks };
}

// ── marking ──────────────────────────────────────────────────────
const MARK = "kp-listen";
const canMark = () => typeof CSS !== "undefined" && "highlights" in CSS && typeof Highlight !== "undefined";
function mark() {
  if (!canMark()) return;
  if (state?.blocks[0]?.lines) { CSS.highlights.delete(MARK); return; } // read from the text: the editor marks it
  const el = state ? els[state.i] : undefined;
  const own = state ? (nodes[state.i] ?? []).filter((n) => n.isConnected) : [];
  if (!el?.isConnected || !own.length) { CSS.highlights.delete(MARK); return; }
  CSS.highlights.set(MARK, new Highlight(...own.map((n) => { const r = document.createRange(); r.selectNodeContents(n); return r; })));
  const b = el.getBoundingClientRect();
  if (b.top < 70 || b.bottom > innerHeight - 140) el.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}
const unmark = () => { if (canMark()) CSS.highlights.delete(MARK); };

// ── speaking ─────────────────────────────────────────────────────
function speak() {
  const s = synth();
  if (!s || !state) return;
  const my = ++gen;
  if (s.speaking || s.pending) s.cancel();
  stopCloud();
  if (googleKey()) unlockCloud(); // the device's voice now, Google's if it's switched on while reading
  const block = state.blocks[state.i];
  if (!block) return finish();
  const pieces = piecesOf(block.text);
  const voice = voiceTo(block.lang, state.onDevice);
  const next = () => { if (my !== gen) return; chunk++; say(); };
  const onDevice = (text: string) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = voice?.lang ?? LANG_TAG[block.lang];
    if (voice) u.voice = voice;
    u.rate = state!.rate;
    u.onend = next;
    u.onerror = (e) => {
      if (my !== gen || e.error === "interrupted" || e.error === "canceled") return;
      if (e.error === "not-allowed") { pauseListen(); return; } // iOS: speech needs a tap to start again
      next();
    };
    s.speak(u);
  };
  const say = () => {
    if (my !== gen || !state) return;
    if (chunk >= pieces.length) {
      chunk = 0;
      if (state.i + 1 >= state.blocks.length) return finish();
      state = { ...state, i: state.i + 1 };
      savePlace(state.key, state.i, state.blocks.length);
      emit(); mark();
      return speak();
    }
    const text = pieces[chunk];
    if (!useCloud()) return onDevice(text);
    // the next piece while this one plays
    const after = pieces[chunk + 1] ?? (state.blocks[state.i + 1] && piecesOf(state.blocks[state.i + 1].text)[0]);
    const afterLang = pieces[chunk + 1] ? block.lang : state.blocks[state.i + 1]?.lang;
    if (after && afterLang) prefetchCloud(after, LANG_TAG[afterLang]);
    playCloud(text, LANG_TAG[block.lang], state.rate).then((ended) => { if (ended) next(); }, (e: unknown) => {
      if (my !== gen) return;
      cloudFailed = true;
      showToast(`Google's voice didn't work (${e instanceof Error ? e.message : "no answer"}): reading with this device's voice`);
      onDevice(text);
    });
  };
  say();
}

function finish() {
  if (state) savePlace(state.key, null, state.blocks.length);
  stopListen(false);
}

/** The blocks of a note's text (the editor's pages, which draw only what's on screen, so their DOM can't be read). */
export const textBlocks = (body: string, skipHighlights?: boolean) => ({ els: [] as HTMLElement[], nodes: [] as Text[][], blocks: bodyBlocks(body, { skipHighlights }) as Block[] });

/** Start reading `root`, or a note's text `body` (from where I stopped, or `from`), `onDevice` for a locked page. Call it
    from a tap: iOS speaks only after one. */
export function startListen(opts: { key: string; title: string; href: string; root?: HTMLElement | null; body?: string; from?: number; onDevice?: boolean }): boolean {
  if (!canListen()) return false;
  const got = opts.body != null ? textBlocks(opts.body) : opts.root ? collectBlocks(opts.root) : null;
  if (!got) return false;
  if (!got.blocks.length) return false;
  els = got.els;
  nodes = got.nodes;
  chunk = 0;
  cloudFailed = false;
  const i = Math.min(opts.from ?? placeOf(opts.key, got.blocks.length) ?? 0, got.blocks.length - 1);
  state = { key: opts.key, title: opts.title, href: opts.href, blocks: got.blocks, i, playing: true, rate: prefs.rate, onDevice: opts.onDevice };
  emit(); mark(); speak();
  return true;
}

/** The page being read was drawn again (back on it, or its text changed): mark on the new copy. */
export function attachListen(key: string, root: HTMLElement) {
  if (state?.key !== key || state.blocks[0]?.lines) return;
  const got = collectBlocks(root);
  if (got.blocks.length !== state.blocks.length) return; // the text changed: keep reading what was there
  els = got.els;
  nodes = got.nodes;
  mark();
}

export function pauseListen() {
  if (!state) return;
  gen++;
  synth()?.cancel();
  stopCloud();
  state = { ...state, playing: false };
  savePlace(state.key, state.i, state.blocks.length);
  emit();
}

export function resumeListen() {
  if (!state) return;
  state = { ...state, playing: true };
  emit(); mark(); speak();
}

export const toggleListen = () => (state?.playing ? pauseListen() : resumeListen());

/** Another paragraph: the next (+1) or the one before (-1); back from the middle of one starts it again. */
export function stepListen(by: 1 | -1) {
  if (!state) return;
  const i = by < 0 && chunk > 0 ? state.i : Math.max(0, Math.min(state.blocks.length - 1, state.i + by));
  chunk = 0;
  state = { ...state, i };
  savePlace(state.key, i, state.blocks.length);
  emit(); mark();
  if (state.playing) speak();
}

export function setListenRate(rate: number) {
  setListenPrefs({ rate });
  if (!state) return;
  state = { ...state, rate };
  emit();
  if (!state.playing) return;
  if (useCloud()) setCloudRate(rate); // a clip changes speed as it plays
  else speak(); // the piece again, at the new speed
}

/** Stop reading (and remember where, unless it got to the end). */
export function stopListen(keepPlace = true) {
  gen++;
  synth()?.cancel();
  stopCloud();
  if (keepPlace && state && state.i > 0) savePlace(state.key, state.i, state.blocks.length);
  state = null;
  els = [];
  nodes = [];
  chunk = 0;
  unmark();
  emit();
}

/** A page was locked: stop reading it, and forget where I stopped and the Google clips made of its text (each is kept
    with the words it says). */
export function forgetListen(key: string, body: string) {
  if (state?.key === key) stopListen(false);
  savePlace(key, null, 0);
  void forgetClips(new Set(bodyBlocks(body).flatMap((b) => speechChunks(b.text, CLOUD_PIECE))));
}
/** The notes were locked: a locked page isn't read aloud any more (one never has clips from Google: the device's voices). */
export function stopLockedListen() { if (state?.onDevice) stopListen(false); }
/** The device was locked: nothing of a locked page is left to hear. */
export function forgetAllListen() {
  stopLockedListen();
  void clearClips();
}

/** Restart the current reading from its first paragraph. */
export function restartListen() {
  if (!state) return;
  chunk = 0;
  state = { ...state, i: 0, playing: true };
  savePlace(state.key, null, state.blocks.length);
  emit(); mark(); speak();
}
