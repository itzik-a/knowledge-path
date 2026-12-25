/* Seeds (PLAN.md §41, milestone 160): lines in the journal (or any note) tagged `#seed` or `#seed/<trigger>`, things
   that might be true beyond the day they were written. A grown one ends with `→ [[Insight]]`, a dropped one is
   `#seed/dropped`. DOM- and Node-free; tests in tests/seeds.test.ts. */
import { isTrigger, type Trigger } from "./reflect.ts";
import { cutAt, withoutCode } from "./vault.ts";
import { pieceOf, type WritingDoc } from "./writing.ts";

export interface Seed {
  path: string;
  /** the line in the body (0-based) */
  line: number;
  /** the whole line as written, to find it again */
  raw: string;
  /** the line without its list marker, tag and arrow */
  text: string;
  trigger?: Trigger;
  /** the journal day, else the day the note was made */
  date?: string;
  /** what it grew into: the link's target */
  grown?: string;
  dropped: boolean;
}

const TAG = /(^|[\s(,;])#seed(?:\/([\p{L}\p{N}_-]+))?(?![\p{L}\p{N}_\-/])/u;
const TAG_ALL = new RegExp(TAG.source, "gu");
const ARROW = /\s*(?:→|->)\s*\[\[([^\]|#\n]+)(?:#[^\]|\n]*)?(?:\|[^\]\n]*)?\]\]/u;
const MARKER = /^\s*(?:[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+|>\s*)?/;

/** The seed on one line, or null. `code` is the line with code blanked out (withoutCode). */
export function seedOfLine(raw: string, code = withoutCode(raw)): Omit<Seed, "path" | "line" | "date"> | null {
  const m = TAG.exec(code);
  if (!m) return null;
  const sub = m[2]?.toLowerCase();
  const arrow = ARROW.exec(raw);
  const text = raw.replace(ARROW, "").replace(MARKER, "").replace(TAG_ALL, "$1").replace(/\s+/g, " ").trim();
  return {
    raw, text,
    trigger: sub && isTrigger(sub) ? sub : undefined,
    grown: arrow?.[1].trim(),
    dropped: sub === "dropped",
  };
}

/** Every seed in a file (lessons and templates have none: their examples aren't mine). */
export function seedsIn(d: WritingDoc): Seed[] {
  if (pieceOf(d.fm) === "lesson" || d.path.startsWith("Templates/") || !d.body.includes("#seed")) return [];
  const raws = d.body.split("\n"), codes = withoutCode(d.body).split("\n");
  const out: Seed[] = [];
  raws.forEach((raw, line) => {
    const s = codes[line].includes("#seed") ? seedOfLine(raw, codes[line]) : null;
    if (s) out.push({ ...s, path: d.path, line, date: d.date ?? d.created });
  });
  return out;
}

export function allSeeds(docs: Iterable<WritingDoc>): Seed[] {
  const out: Seed[] = [];
  for (const d of docs) out.push(...seedsIn(d));
  return out.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || a.path.localeCompare(b.path) || a.line - b.line);
}

export const isOpenSeed = (s: Seed) => !s.dropped && !s.grown;

/** Seeds planted between two days (inclusive), grown and dropped ones too; an empty line isn't a seed yet. */
export const seedsBetween = (seeds: Seed[], from: string, to: string) => seeds.filter((s) => !!s.text && !!s.date && s.date >= from && s.date <= to).length;

// ── changing a seed's line ──────────────────────────────────

/** The line dropped: its tag becomes `#seed/dropped`. */
export function droppedLine(raw: string): string {
  let done = false;
  return raw.replace(TAG_ALL, (m, pre: string) => (done ? m : ((done = true), `${pre}#seed/dropped`)));
}

/** The line grown into a note: ` → [[Title]]` at its end (replacing an earlier arrow). */
export function grownLine(raw: string, title: string): string {
  return `${raw.replace(ARROW, "").replace(/\s+$/, "")} → [[${title}]]`;
}

/** Where a seed's line is now: the same index if it still says the same, else the nearest line that does. */
export function findSeedLine(lines: string[], s: Pick<Seed, "line" | "raw">): number {
  if (lines[s.line] === s.raw) return s.line;
  let best = -1;
  lines.forEach((l, i) => { if (l === s.raw && (best < 0 || Math.abs(i - s.line) < Math.abs(best - s.line))) best = i; });
  return best;
}

/** An insight's first title from a seed: its first sentence, at most ~80 characters, no closing full stop. */
export function seedTitle(text: string): string {
  const first = text.split(/(?<=[.!?])\s/)[0] ?? text;
  let t = first.length > 80 ? cutAt(first, 80).replace(/\s+\S*$/, "") + "…" : first;
  t = t.replace(/[.:;,]+$/, "").replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim();
  return t ? t[0].toUpperCase() + t.slice(1) : "New insight";
}
