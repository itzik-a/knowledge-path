/* Reading aloud (PLAN.md §16, milestone 58): the text side, DOM- and Node-free. The browser's speech engine reads one
   short piece at a time (long utterances stall or get cut off in some browsers), in the language of the paragraph
   it's in: Hebrew or English, decided by the paragraph's own letters like the editor's line direction. */

export type SpeechLang = "he" | "en";

const HEBREW = /[֐-׿]/g;
const LATIN = /[A-Za-zÀ-ɏ]/g;

/** Hebrew when the text has at least as many Hebrew letters as Latin ones (and some), else English. */
export function speechLang(text: string): SpeechLang {
  const he = text.match(HEBREW)?.length ?? 0;
  const en = text.match(LATIN)?.length ?? 0;
  return he > 0 && he >= en ? "he" : "en";
}

/** The text as it should be heard: no paragraph numbers ("[12] "), footnote marks, Markdown leftovers or extra spaces. */
export function speechText(text: string): string {
  return text
    .replace(/^\s*\[\d[\w.]*\]\s*/, "")
    .replace(/\[\^?\d+\]/g, "")
    .replace(/[*_`]+/g, "")
    .replace(/[#>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Split a paragraph into pieces of at most `max` characters, at sentence ends where it can, else at commas, else at spaces. */
export function speechChunks(text: string, max = 220): string[] {
  const t = text.replace(/\s+/g, " ").trim();
  if (!t) return [];
  if (t.length <= max) return [t];
  const sentences = t.split(/(?<=[.!?…:;।])\s+/u);
  const out: string[] = [];
  let cur = "";
  const push = (s: string) => {
    if (!s) return;
    if (!cur) cur = s;
    else if (cur.length + 1 + s.length <= max) cur += " " + s;
    else { out.push(cur); cur = s; }
  };
  for (const s of sentences) {
    if (s.length <= max) { push(s); continue; }
    // a long sentence: at commas, then at spaces
    for (const part of splitLong(s, max)) push(part);
  }
  if (cur) out.push(cur);
  return out;
}

function splitLong(s: string, max: number): string[] {
  const out: string[] = [];
  let rest = s;
  while (rest.length > max) {
    const head = rest.slice(0, max + 1);
    let at = Math.max(head.lastIndexOf(", "), head.lastIndexOf("، "), head.lastIndexOf("; "));
    if (at < max / 3) at = head.lastIndexOf(" ");
    if (at <= 0) at = max;
    else at += 1; // keep the comma with the first part
    out.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) out.push(rest);
  return out;
}
