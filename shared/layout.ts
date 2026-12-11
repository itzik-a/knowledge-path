/* Text typed with the wrong keyboard layout (PLAN.md §28; DOM- and Node-free, tests in tests/layout.test.ts): Hebrew
   (SI-1452, the Mac's "Hebrew") and English (US) by key, both ways. "akuo" → "שלום", "יקךךם" → "hello". */

/** The US key → the Hebrew letter or sign on the same key. */
const EN_HE: Record<string, string> = {
  q: "/", w: "'", e: "ק", r: "ר", t: "א", y: "ט", u: "ו", i: "ן", o: "ם", p: "פ", "[": "]", "]": "[",
  a: "ש", s: "ד", d: "ג", f: "כ", g: "ע", h: "י", j: "ח", k: "ל", l: "ך", ";": "ף", "'": ",",
  z: "ז", x: "ס", c: "ב", v: "ה", b: "נ", n: "מ", m: "צ", ",": "ת", ".": "ץ", "/": ".",
};
const HE_EN: Record<string, string> = Object.fromEntries(Object.entries(EN_HE).map(([k, v]) => [v, k]));

const HEB = /[א-ת]/;
const LATIN = /[a-z]/i;

/** Which way to swap: Hebrew letters typed (meant English), or English letters (meant Hebrew); null for neither or both. */
function direction(s: string): "toHe" | "toEn" | null {
  const he = HEB.test(s), en = LATIN.test(s);
  if (he === en) return null;
  return he ? "toEn" : "toHe";
}

/** The text as it would have come out in the other layout (null: nothing to swap). */
export function swapLayout(s: string): string | null {
  const d = direction(s);
  if (!d) return null;
  const map = d === "toHe" ? EN_HE : HE_EN;
  let out = "";
  for (const c of s) out += map[d === "toHe" ? c.toLowerCase() : c] ?? c;
  return out === s ? null : out;
}

const FINALS = /[ךםןףץ]/;
/** Mapped keys that are letters on the other side: a word of these is a word typed in the wrong layout. */
const HE_LETTER_KEYS = /^[a-z,;.]+$/i;

/** Text that can't be what was meant: Hebrew with a final letter inside a word (ך ם ן ף ץ before another letter), or
    English letters with "," (ת) inside a word, or a long run of letters with no vowel. "." and ";" are the keys of
    ץ and ף, final letters, which can't be inside a Hebrew word: "github.com", "node.js" and "Mr.Smith" are English. */
export function looksMistyped(s: string): boolean {
  const d = direction(s);
  if (!d) return false;
  const words = s.trim().split(/\s+/);
  if (d === "toEn") {
    return words.some((w) => [...w].some((c, i) => FINALS.test(c) && i < w.length - 1 && HEB.test(w[i + 1])));
  }
  return words.some((w) => {
    if (!HE_LETTER_KEYS.test(w)) return false;
    if (/[a-z],[a-z]/i.test(w)) return true;
    const letters = w.replace(/[^a-z]/gi, "");
    return letters.length >= 5 && !/[aeiouy]/i.test(letters);
  });
}
