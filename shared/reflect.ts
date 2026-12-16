/* Reflecting in the journal (PLAN.md §41, milestone 159): the blocks the Reflect card and the slash commands put in a
   journal day. Plain Markdown (bold prompts, a tagged line for a seed) so Obsidian reads them the same; "¦" marks
   where the cursor goes. DOM- and Node-free. */

export type ReflectKind = "freewrite" | "dig" | "savour";

/** Klein's five triggers for an insight, each a seed's sub-tag. */
export const TRIGGERS = [
  { id: "connection", name: "Connection", what: "two things that belong together and I hadn't joined" },
  { id: "coincidence", name: "Coincidence", what: "the same thing turned up twice; is it a pattern?" },
  { id: "curiosity", name: "Curiosity", what: "something I want to understand" },
  { id: "contradiction", name: "Contradiction", what: "something that didn't fit what I believed" },
  { id: "desperation", name: "Stuck", what: "a problem with no way out yet; what would get me out?" },
] as const;
export type Trigger = (typeof TRIGGERS)[number]["id"];
export const isTrigger = (s: string): s is Trigger => TRIGGERS.some((t) => t.id === s);

export const REFLECT: { id: ReflectKind; name: string; what: string }[] = [
  { id: "freewrite", name: "Freewrite", what: "What happened, so what, now what. Don't stop to fix anything." },
  { id: "dig", name: "Dig", what: "A moment that bothered you, from a step back." },
  { id: "savour", name: "Savour", what: "A good moment, replayed, not explained." },
];

/** Who Dig's questions are about: "you", or my name when I dig in the third person. */
export function digSubject(p: { thirdPerson?: boolean; name?: string }): string {
  return p.thirdPerson && p.name ? p.name : "you";
}

/** The block for one kind of reflection. */
export function reflectBlock(kind: ReflectKind, p: { thirdPerson?: boolean; name?: string } = {}): string {
  if (kind === "freewrite") return "**What?** ¦\n\n**So what?** \n\n**Now what?** \n";
  if (kind === "savour") return "**A good moment:** ¦\n\n**What I saw, heard and felt:** \n\n**Who I'd tell, and how I'd tell it:** \n";
  const s = digSubject(p);
  const were = s === "you" ? "were you" : `was ${s}`;
  const does = s === "you" ? "do you" : `does ${s}`;
  return [
    "**The moment, as a camera would have seen it:** ¦",
    `**What ${were} feeling, and what was it about?** `,
    `**What else could explain it?** `,
    `**What would ${s} tell a friend in the same spot?** `,
    `**What ${does} want to do with it?** `,
  ].join("\n\n") + "\n";
}

/** A seed line: `- #seed/<trigger> ` and the cursor. */
export const seedLine = (trigger?: Trigger) => `- #seed${trigger ? "/" + trigger : ""} ¦`;

/** The note under Dig: fresh pain needs time before it's dug into. */
export const FRESH_PAIN = "If it still hurts, write only what happened today and dig in a day or two.";

/** Days back from today that still get the Reflect card (today, yesterday, the day before). */
export const REFLECT_DAYS = 2;
