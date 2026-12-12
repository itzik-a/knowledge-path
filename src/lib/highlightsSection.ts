/* A saved link's notes are edited without their "## Highlights" section (PLAN.md §31: its own card shows the
   highlights), and the section is put back when the notes are saved. Pure, tested in tests/highlights-section.test.ts. */

/** The body split around its "## Highlights" section (to the next # or ## heading): the rest, and the section. */
export function splitHighlights(body: string): { rest: string; section: string } {
  const lines = body.split("\n");
  const h = lines.findIndex((l) => /^##\s+highlights\s*$/i.test(l.trim()));
  if (h < 0) return { rest: body, section: "" };
  let end = lines.length;
  for (let i = h + 1; i < lines.length; i++) if (/^#{1,2}\s/.test(lines[i])) { end = i; break; }
  const rest = [...lines.slice(0, h), ...lines.slice(end)].join("\n").replace(/\n+$/, "");
  return { rest, section: lines.slice(h, end).join("\n").replace(/\n+$/, "") };
}

/** The edited rest with the Highlights section put back at the end (a saved link's notes, edited without it). */
export function joinHighlights(rest: string, section: string): string {
  if (!section) return rest;
  return rest.trim() ? `${rest.replace(/\n+$/, "")}\n\n${section}\n` : `${section}\n`;
}

