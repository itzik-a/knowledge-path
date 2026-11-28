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
  const keep: string[] = [];
  const links: NoteParts["links"] = [];
  let inLinks = false;
  for (const l of lines) {
    if (LINKS_HEAD.test(l)) { inLinks = true; continue; }
    if (inLinks && /^#{1,2}\s/.test(l)) inLinks = false;
    if (!inLinks) { keep.push(l); continue; }
    const md = /^\s*[-*+]\s+\[((?:\\.|[^\]\\])*)\]\(<?([^)\s>]+)>?\)/.exec(l);
    const bare = /^\s*[-*+]\s+<?(https?:\/\/[^\s>]+)>?/.exec(l);
    const label = md?.[1].replace(/\\(.)/g, "$1").trim();
    if (md) links.push({ url: md[2], ...(label && label !== md[2] ? { label } : {}) });
    else if (bare) links.push({ url: bare[1] });
  }
  return { note: keep.join("\n").trim(), links };
}

const esc = (s: string) => s.replace(/[[\]]/g, (c) => "\\" + c);

/** A note's body from its text and links. */
export function exerciseNoteBody(note: string | undefined, links: NoteParts["links"] | undefined): string {
  const parts: string[] = [];
  if (note?.trim()) parts.push(note.trim());
  if (links?.length) parts.push("## Links\n\n" + links.map((l) => `- [${esc(l.label || l.url)}](${l.url})`).join("\n"));
  return parts.length ? parts.join("\n\n") + "\n" : "";
}
