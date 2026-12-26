/* My notes on an exercise are vault notes (PLAN.md §11): `Training/Exercises/<exercise name>.md` with
   `exercise: <id>` in the frontmatter (the id is the key, so renaming the exercise or the file keeps it), filed under
   the Exercise topic. The body is my note; its `## Links` section (`- [label](url)` or a bare URL a line) holds
   the how-to videos and photos, shown on the exercise page and under the cue in the player. */

export const NOTES_FOLDER = "Training/Exercises";
const LINKS_HEAD = /^##\s+Links\s*$/i;

export interface NoteParts { note: string; links: { url: string; label?: string }[] }

/** The note's text without its Links section, and the links in it. */
export function parseExerciseNote(body: string): NoteParts {
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  const inLinks = sectionOf(lines);
  return { note: lines.filter((_, i) => !inLinks[i]).join("\n").trim(), links: lines.flatMap((l, i) => (inLinks[i] ? linkIn(l) ?? [] : [])) };
}

type Link = NoteParts["links"][number];
/** For each line, whether it's in the Links section (its heading too). */
function sectionOf(lines: string[]): boolean[] {
  let on = false;
  return lines.map((l) => (on = LINKS_HEAD.test(l) || (on && !/^#{1,2}\s/.test(l))));
}
/** The link a line of the section holds, if it's one. */
function linkIn(l: string): Link | null {
  const md = /^\s*[-*+]\s+\[((?:\\.|[^\]\\])*)\]\(<?([^)\s>]+)>?\)/.exec(l);
  if (md) { const label = md[1].replace(/\\(.)/g, "$1").trim(); return { url: md[2], ...(label && label !== md[2] ? { label } : {}) }; }
  const bare = /^\s*[-*+]\s+<?(https?:\/\/[^\s>]+)>?/.exec(l);
  return bare ? { url: bare[1] } : null;
}

const esc = (s: string) => s.replace(/[[\]]/g, (c) => "\\" + c);
const lineOf = (l: Link) => `- [${esc(l.label || l.url)}](${l.url})`;

/** The body with its links changed to `links` and everything else as it is: the ones gone are taken out, new ones go after
    the section's last link (or in a section at the end). A section left with nothing in it goes too. */
export function withLinks(body: string, links: Link[]): string {
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  const inLinks = sectionOf(lines);
  const same = (a: Link, b: Link) => a.url === b.url && (a.label ?? "") === (b.label ?? "");
  const out: string[] = [];
  let k = 0, last = -1, head = -1;
  lines.forEach((l, i) => {
    const at = inLinks[i] ? linkIn(l) : null;
    if (at) {
      const m = links.findIndex((x, j) => j >= k && same(x, at));
      if (m < 0) return;
      k = m + 1;
      last = out.length;
    } else if (inLinks[i] && LINKS_HEAD.test(l)) head = out.length;
    out.push(l);
  });
  const add = links.slice(k).map(lineOf);
  if (add.length && last >= 0) out.splice(last + 1, 0, ...add);
  else if (add.length && head >= 0) out.splice(head + 1, 0, "", ...add);
  else if (add.length) return `${body.trim() ? body.trimEnd() + "\n\n" : ""}## Links\n\n${add.join("\n")}\n`;
  const at = sectionOf(out);
  const rest = out.filter((_, i) => !at[i]).join("\n").trimEnd();
  if (out.some((l, i) => at[i] && l.trim() && !LINKS_HEAD.test(l))) return out.join("\n");
  return rest ? rest + "\n" : "";
}

/** A note's body from its text and links. */
export function exerciseNoteBody(note: string | undefined, links: NoteParts["links"] | undefined): string {
  const parts: string[] = [];
  if (note?.trim()) parts.push(note.trim());
  if (links?.length) parts.push("## Links\n\n" + links.map(lineOf).join("\n"));
  return parts.length ? parts.join("\n\n") + "\n" : "";
}
