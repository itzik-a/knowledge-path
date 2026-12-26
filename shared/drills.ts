/* Drills (PLAN.md §41, milestone 164): short exercises kept as notes, `Writing/Drills/YYYY-MM-DD <Drill>.md` with
   `writing: drill` and `drill: <kind>`. Each starts from a template of `##` sections; its panel measures what the
   drill asks (a third cut, 100 words, three versions…). DOM- and Node-free; tests in tests/drills.test.ts. */
import { countWords, sectionText, type DrillKind } from "./writing.ts";

/** Short sentences to combine into one, written for this course. */
export const KERNEL_SETS: string[][] = [
  ["The kettle boiled.", "It was old.", "It whistled.", "Nobody got up."],
  ["The train was late.", "It was the last one.", "We waited on the platform.", "The platform was cold."],
  ["She read the letter.", "She read it twice.", "She folded it.", "She put it in a drawer.", "The drawer had a lock."],
  ["The town flooded.", "It had flooded before.", "The walls were built higher.", "The water came anyway."],
  ["He started the violin.", "He was forty.", "Everyone said it was too late.", "He practised every morning."],
  ["The bees left the hive.", "The hive was full of honey.", "The beekeeper did not know why."],
  ["The meeting ran long.", "Nobody had prepared.", "The decision was put off.", "It was put off again."],
  ["Rain fell on the market.", "The traders covered their stalls.", "One fruit seller kept calling out prices.", "He sold everything."],
  ["The map was old.", "The river had moved.", "The bridge stood over dry land."],
  ["I wrote every day for a month.", "Most of it was bad.", "Some of it surprised me."],
  ["The library closed at six.", "The student was still reading.", "The librarian did not tell her to leave."],
  ["The bread rose.", "The kitchen was warm.", "The recipe was my grandmother's.", "She never wrote it down."],
];

export const kernelSet = (n: number) => KERNEL_SETS[((n % KERNEL_SETS.length) + KERNEL_SETS.length) % KERNEL_SETS.length];
export const kernelBlock = (set: string[]) => set.map((s) => `- ${s}`).join("\n");

/** A new drill's body. `n` picks the sentences for combining. */
export function drillBody(kind: DrillKind, n = 0): string {
  switch (kind) {
    case "cut": return "## Before\n\nPaste a paragraph you wrote.\n\n## After\n\n";
    case "summary": return "## Summary\n\n";
    case "franklin": return "## Notes on the passage\n\nThe passage's points, a few words each.\n\n## From my notes\n\nPut the passage away and write it from the notes.\n\n## The original\n\nIt comes here when you compare.\n\n## Two things I learned\n\n1. \n2. \n";
    case "combine": return `## Short sentences\n\n${kernelBlock(kernelSet(n))}\n\n## Combined\n\n1. \n2. \n3. \n`;
    case "versions": return "## The sentence\n\n\n\n## Versions\n\n1. \n2. \n3. \n\n## Kept\n\n";
    case "outsider": return "## The idea\n\nLink the insight note you will explain.\n\n## For someone new to it\n\n";
  }
}

const filled = (s: string) => s.split("\n").map((l) => l.replace(/^\s*(?:[-*+]|\d+[.)])\s*/, "").trim()).filter(Boolean).length;
/** The text without the placeholder lines the template wrote. */
const own = (s: string) => s.split("\n").filter((l) => !/^(Paste a paragraph you wrote\.|The passage's points, a few words each\.|Put the passage away and write it from the notes\.|Paste it here only after\.|It comes here when you compare\.|Link the insight note you will explain\.)$/.test(l.trim())).join("\n").trim();

// ── Franklin's passage (PLAN.md §57) ─────────────────────────
/** The passage a Franklin drill imitates, kept out of the note so it can be hidden: `.hub/writing/passages/<id>.md`
    (`id:` in the drill). The drill's `hidden:` is the day it was put away; comparing puts it under `## The original`. */
export const passagePath = (id: string) => `.hub/writing/passages/${id}.md`;
/** Passages to offer from highlights: long enough to have a shape; the 100–250 word ones the lesson asks for first. */
export const PASSAGE_MIN = 25;
export const passageFit = (words: number) => (words < 100 ? 100 - words : words > 250 ? words - 250 : 0);
/** Has the original been put back in the note (or pasted by hand)? */
export const hasOriginal = (body: string) => !!own(sectionText(body, "The original"));

export interface DrillMeasure { text: string; ok: boolean }
/** How far the drill is: what it measures, and whether it's met. */
export function drillMeasure(kind: DrillKind, body: string): DrillMeasure {
  const words = (h: string) => countWords(own(sectionText(body, h)));
  switch (kind) {
    case "cut": {
      const a = words("Before"), b = words("After");
      if (!a) return { text: "Paste a paragraph under Before", ok: false };
      if (!b) return { text: `${a} words before; aim for ${Math.floor((a * 2) / 3)} or fewer`, ok: false };
      const pct = Math.round((1 - b / a) * 100);
      return { text: `${a} → ${b} words: ${pct >= 0 ? `${pct}% cut` : `${-pct}% longer`}`, ok: b <= (a * 2) / 3 };
    }
    case "summary": {
      const n = words("Summary");
      return { text: `${n} of 100 words`, ok: n >= 80 && n <= 110 };
    }
    case "franklin": {
      const mine = words("From my notes"), orig = words("The original");
      return { text: orig ? `${mine} words from memory, ${orig} in the original` : mine ? `${mine} words from memory; now compare it with the original` : "Notes first, then write from them", ok: mine > 0 && orig > 0 };
    }
    case "combine": {
      const n = filled(sectionText(body, "Combined"));
      return { text: `${n} of 3 ways`, ok: n >= 3 };
    }
    case "versions": {
      const n = filled(sectionText(body, "Versions"));
      return { text: `${n} of 3 versions${sectionText(body, "Kept") ? ", one kept" : ""}`, ok: n >= 3 && !!sectionText(body, "Kept") };
    }
    case "outsider": {
      const n = words("For someone new to it");
      return { text: `${n} words`, ok: n >= 80 };
    }
  }
}

/** Long words in a text (12+ letters): what an outsider may stumble on. */
export function longWords(text: string): string[] {
  return [...new Set((text.match(/\p{L}{12,}/gu) ?? []).map((w) => w.toLowerCase()))];
}

/** The body with a `## Heading` section's text replaced (up to the next level 1–2 heading); unchanged without it. */
export function withSection(body: string, heading: string, text: string): string {
  const lines = body.split("\n");
  const at = lines.findIndex((l) => /^##\s/.test(l) && l.replace(/^#+\s*/, "").trim().toLowerCase() === heading.toLowerCase());
  if (at < 0) return body;
  let end = at + 1;
  while (end < lines.length && !/^#{1,2}\s/.test(lines[end])) end++;
  return [...lines.slice(0, at + 1), "", text.trim(), "", ...lines.slice(end)].join("\n");
}
