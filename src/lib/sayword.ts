/* Say a word aloud in its language (PLAN.md §27): the browser's own speech, free and on the device. A voice for the
   language when the device has one (Apple devices have one for every language the app lists). */
import { speechLang } from "../../shared/words.ts";

export const canSay = () => typeof window !== "undefined" && "speechSynthesis" in window;

export function sayWord(text: string, code: string) {
  if (!canSay() || !text.trim()) return;
  const lang = speechLang(code);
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
