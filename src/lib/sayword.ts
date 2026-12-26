/* Say a word aloud in its language (PLAN.md §27): the browser's own speech, free and on the device. A voice for the
   language when the device has one (Apple devices have one for every language the app lists). With Google voices
   switched on (PLAN.md §29, src/lib/cloudTts.ts) it's the language's Google voice, and the device's when that fails. */
import { speechLang } from "../../shared/words.ts";
import { googleOn, playCloud, stopCloud } from "./cloudTts";
import { getListen, pauseListen } from "./listen";

const hasSpeech = () => typeof window !== "undefined" && "speechSynthesis" in window;
export const canSay = () => hasSpeech() || googleOn();

function sayOnDevice(text: string, lang: string) {
  if (!hasSpeech()) return;
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  const base = lang.split("-")[0];
  const voices = synth.getVoices();
  u.voice = voices.find((v) => v.lang === lang && v.localService) ?? voices.find((v) => v.lang === lang)
    ?? voices.find((v) => v.lang.split(/[-_]/)[0] === base) ?? null;
  u.rate = 0.9;
  synth.speak(u);
}

export function sayWord(text: string, code: string) {
  if (!text.trim()) return;
  const lang = speechLang(code);
  if (getListen()?.playing) pauseListen(); // Listen shows it's paused, instead of playing in silence
  else { if (hasSpeech()) window.speechSynthesis.cancel(); stopCloud(); }
  if (!googleOn()) return sayOnDevice(text, lang);
  playCloud(text, lang, 0.9).catch(() => sayOnDevice(text, lang));
}
