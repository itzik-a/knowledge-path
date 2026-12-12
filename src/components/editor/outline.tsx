/* A note's headings (outside code blocks), for the ⓘ panel's Contents (components/NoteInfo.tsx), and the word count
   (that panel's Statistics, and under the editor on pages without the panel). */

export interface Heading { level: number; text: string; line: number }

export function headingsOf(body: string): Heading[] {
  const out: Heading[] = [];
  let fence = false;
  body.split("\n").forEach((l, line) => {
    if (/^\s*(```|~~~)/.test(l)) { fence = !fence; return; }
    const m = !fence && /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l);
    if (m && m[2]) out.push({ level: m[1].length, text: m[2].replace(/[*_`=~]|\[\[|\]\]/g, ""), line });
  });
  return out;
}

/** Words (letters or digits, Hebrew too) in a body, leaving out markup, link targets and code fences' markers. */
export function countWords(body: string): number {
  const text = body
    .replace(/^\s*(```|~~~).*$/gm, " ")
    .replace(/!?\[\[([^\]|]*\|)?([^\]]*)\]\]/g, " $2 ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, " $1 ")
    .replace(/https?:\/\/\S+/g, " ");
  return text.match(/[\p{L}\p{N}][\p{L}\p{N}'’\-]*/gu)?.length ?? 0;
}

export function WordCount({ body }: { body: string }) {
  const n = countWords(body);
  if (!n) return null;
  const min = Math.max(1, Math.round(n / 230));
  return <p className="word-count muted small" aria-live="off">{n.toLocaleString("en-GB")} {n === 1 ? "word" : "words"} · {min} min read</p>;
}
