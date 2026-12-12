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

/** A paragraph of a note's text to read aloud, with the lines it's on (0-based, inclusive). */
export interface TextBlock { text: string; lang: SpeechLang; lines: [number, number] }

/** Inline Markdown as it's heard: [[links]] by what they show, [text](url) by the text, no bare URLs, marks, block ids or tags' #. */
function spokenInline(s: string): string {
  return s
    .replace(/!\[\[[^\]]*\]\]/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[\[([^\]|]+?)\|([^\]]+?)\]\]/g, "$2")
    .replace(/\[\[([^\]]+?)\]\]/g, (_m, t: string) => t.replace(/#\^?/g, " "))
    .replace(/\[([^\]]+)\]\((?:[^)]*)\)/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/==|~~/g, "")
    .replace(/\s\^[\w-]+\s*$/, "")
    .replace(/(^|\s)#(?=[\p{L}])/gu, "$1");
}

/** A note's text as paragraphs to read aloud (Listen in the editor, PLAN.md §31): headings, paragraphs, list items,
    quotes and table rows, each with its lines; code, comments, embeds, rules and table rules left out; `Q::A` card lines
    as "Q. A"; `skipHighlights` leaves out a `## Highlights` section (a saved link's, shown in its own card). */
export function bodyBlocks(body: string, opts: { skipHighlights?: boolean } = {}): TextBlock[] {
  // comments blanked, keeping the line breaks
  const lines = body.replace(/%%[\s\S]*?%%/g, (m) => m.replace(/[^\n]/g, " ")).split("\n");
  const out: TextBlock[] = [];
  let para: { text: string[]; from: number } | null = null;
  const add = (text: string, from: number, to: number) => {
    const t = speechText(spokenInline(text));
    if (/[\p{L}\p{N}]/u.test(t)) out.push({ text: t, lang: speechLang(t), lines: [from, to] });
  };
  const flush = (to: number) => { if (para) add(para.text.join(" "), para.from, to); para = null; };
  let fence: string | null = null;
  let skip = false;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const l = raw.trim();
    if (fence) { if (l.startsWith(fence)) fence = null; continue; }
    const f = /^(`{3,}|~{3,})/.exec(l);
    if (f) { flush(i - 1); fence = f[1]; continue; }
    const h = /^(#{1,6})\s+(.*)$/.exec(l);
    if (h) {
      flush(i - 1);
      skip = !!opts.skipHighlights && h[1].length <= 2 && /^highlights$/i.test(h[2].trim());
      if (skip && h[1].length > 2) skip = false;
      if (!skip) add(h[2], i, i);
      continue;
    }
    if (skip) continue;
    if (!l) { flush(i - 1); continue; }
    if (/^([-*_])(\s*\1){2,}$/.test(l)) { flush(i - 1); continue; }
    if (/^\|?\s*:?-{2,}/.test(l) && l.includes("-") && /^[|\s:-]+$/.test(l)) continue; // a table's rule
    if (l.startsWith("|")) { flush(i - 1); add(l.split("|").map((c) => c.trim()).filter(Boolean).join(", "), i, i); continue; }
    const q = /^(>\s*)+/.exec(l);
    const text = q ? l.slice(q[0].length).replace(/^\[![\w-]+\][+-]?\s*/, "") : l;
    const item = /^([-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?/.exec(text);
    const card = /^(.+?)\s*:{2,3}\s*(.+)$/.exec(item ? text.slice(item[0].length) : text);
    if (item || q) {
      flush(i - 1);
      const t = item ? text.slice(item[0].length) : text;
      add(card ? `${card[1]}. ${card[2]}` : t, i, i);
      continue;
    }
    if (card && !para) { add(`${card[1]}. ${card[2]}`, i, i); continue; }
    if (!para) para = { text: [], from: i };
    para.text.push(text);
  }
  flush(lines.length - 1);
  return out;
}
