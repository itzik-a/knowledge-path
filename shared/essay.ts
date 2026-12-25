/* Essays (PLAN.md §41, milestone 162): mini essays and articles in `Writing/Essays/`: their stage, the draft's words,
   the reverse outline, and snapshots of a draft (`.hub/writing/drafts/<id>/<stamp>.md`) compared word by word.
   DOM- and Node-free; tests in tests/essay.test.ts. */
import { diffComm } from "node-diff3";
import { countWords, sectionText } from "./writing.ts";

export type EssayStage = "question" | "draft" | "revise" | "done";
export const ESSAY_STAGES: { id: EssayStage; name: string; what: string }[] = [
  { id: "question", name: "Question", what: "what grips you, and the one claim you'll make" },
  { id: "draft", name: "Draft", what: "write it all, badly, without stopping to fix" },
  { id: "revise", name: "Revise", what: "cut, reorder, make every sentence better" },
  { id: "done", name: "Done", what: "nothing you try makes it better" },
];
export const essayStageOf = (fm: Record<string, unknown>): EssayStage => (ESSAY_STAGES.some((s) => s.id === fm.stage) ? fm.stage as EssayStage : "question");

/** The frontmatter that goes with a new stage: `drafted:` the first time a draft is done, `finished:` while done. */
export function stagePatch(fm: Record<string, unknown>, stage: EssayStage, today: string): Record<string, unknown> {
  const p: Record<string, unknown> = { stage };
  if ((stage === "revise" || stage === "done") && !fm.drafted) p.drafted = today;
  p.finished = stage === "done" ? (typeof fm.finished === "string" ? fm.finished : today) : undefined;
  return p;
}

const SECTION = /^##\s+(.+?)\s*$/;
/** The draft: an article's `## Draft` section, else the body without `## Outline` and `## Old draft`. */
export function draftOf(body: string): string {
  if (/^##\s+Draft\s*$/im.test(body)) return sectionText(body, "Draft");
  const out: string[] = [];
  let skip = false;
  for (const l of body.split("\n")) {
    const m = SECTION.exec(l);
    if (m) skip = /^(outline|old draft)$/i.test(m[1]);
    if (!skip) out.push(l);
  }
  return out.join("\n").trim();
}

/** The draft's words, its headings left out (a rebuilt draft has one per outline sentence). */
export const draftWords = (body: string) => countWords(draftOf(body).replace(/^#{1,6}\s.*$/gm, ""));

export interface OutlineLine { first: string; words: number }
/** The reverse outline: each paragraph's first sentence and length, headings and blank lines left out. */
export function reverseOutline(text: string): OutlineLine[] {
  return text.split(/\n\s*\n/).map((p) => p.trim()).filter((p) => p && !/^#{1,6}\s/.test(p) && !/^(---|\*\*\*)$/.test(p)).map((p) => {
    const flat = p.replace(/^\s*(?:[-*+]|\d+[.)]|>)\s+/gm, "").replace(/\s+/g, " ");
    const m = /^.+?[.!?](?=\s|$)/.exec(flat);
    let first = m ? m[0] : flat;
    if (first.length > 180) first = first.slice(0, 180).replace(/\s+\S*$/, "") + "…";
    return { first, words: countWords(p) };
  });
}

export type DiffPart = { kind: "same" | "add" | "del"; text: string };
/** What changed from `a` to `b`, word by word (spaces kept with the words). */
export function wordDiff(a: string, b: string): DiffPart[] {
  const tok = (s: string) => s.match(/\s+|[^\s]+/g) ?? [];
  const out: DiffPart[] = [];
  const push = (kind: DiffPart["kind"], words: string[]) => {
    if (!words.length) return;
    const last = out[out.length - 1];
    if (last?.kind === kind) last.text += words.join(""); else out.push({ kind, text: words.join("") });
  };
  for (const r of diffComm(tok(a), tok(b))) {
    if ("common" in r && r.common) push("same", r.common);
    else { push("del", r.buffer1 ?? []); push("add", r.buffer2 ?? []); }
  }
  return out;
}
export const diffCounts = (parts: DiffPart[]) => ({
  added: parts.filter((p) => p.kind === "add").reduce((n, p) => n + countWords(p.text), 0),
  removed: parts.filter((p) => p.kind === "del").reduce((n, p) => n + countWords(p.text), 0),
});

// ── snapshots ────────────────────────────────────────────────
export const DRAFTS_DIR = ".hub/writing/drafts";
export const snapDir = (id: string) => `${DRAFTS_DIR}/${id}/`;
/** 2026-12-16T14:30:05 → `.hub/writing/drafts/<id>/2026-12-16T14-30-05.md` */
export const snapPath = (id: string, stamp: string) => `${DRAFTS_DIR}/${id}/${stamp.replace(/:/g, "-")}.md`;
/** The local time a snapshot was taken, from its file name. */
export function snapStamp(path: string): string | undefined {
  const m = /\/(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})(?:-(\d{2}))?\.md$/.exec(path);
  return m ? `${m[1]}T${m[2]}:${m[3]}${m[4] ? `:${m[4]}` : ""}` : undefined;
}
/** An essay's id for its snapshots (`id:` in its frontmatter). */
export const essayId = (fm: Record<string, unknown>) => (typeof fm.id === "string" && /^[a-z0-9-]{4,40}$/i.test(fm.id) ? fm.id : undefined);

// ── articles, Peterson's way (milestone 163) ────────────────
/** How many sentences an outline wants: about one per 100 words, at most 15 (8–10 for 800 words, 10–15 from 1,200). */
export function outlineRange(target: number): [number, number] {
  const min = Math.min(10, Math.max(5, Math.round(target / 100)));
  return [min, Math.min(15, Math.max(min + 2, Math.ceil(target / 80)))];
}
/** How many sources an article's reading list wants: 5–10 per 1,000 words. */
export const readingRange = (target: number): [number, number] => [Math.max(2, Math.ceil(target / 200)), Math.max(4, Math.ceil(target / 100))];
/** Days to leave a draft before rebuilding it. */
export const REST_DAYS = 2;

/** The outline's sentences: the list items with text in `## Outline`. */
export function outlineItems(body: string): string[] {
  return sectionText(body, "Outline").split("\n").map((l) => /^\s*(?:[-*+]|\d+[.)])\s+(.*)$/.exec(l)?.[1].trim() ?? "").filter(Boolean);
}

/** A paragraph's sentences (a full stop, ! or ? and a space before a capital, a quote or a digit ends one; Hebrew and other scripts have no capitals, so any of their letters does). */
export function splitSentences(p: string): string[] {
  return p.replace(/\s+/g, " ").trim().split(/(?<=[.!?…]["”’)]?)\s+(?=["“‘(]?[\p{Lu}\p{Lo}\p{N}])/u).filter(Boolean);
}

/** The draft's paragraphs (not headings), as written. */
export const draftParagraphs = (body: string) => draftOf(body).split(/\n\s*\n/).map((p) => p.trim()).filter((p) => p && !/^#{1,6}\s/.test(p));

/** The body with one paragraph replaced (its first occurrence); null when it isn't there any more. */
export function replaceParagraph(body: string, old: string, next: string): string | null {
  const i = body.indexOf(old);
  return i < 0 ? null : body.slice(0, i) + next + body.slice(i + old.length);
}

/** How long the draft has rested: days since `drafted:`. */
export function restedDays(fm: Record<string, unknown>, today: string): number | undefined {
  const d = typeof fm.drafted === "string" && /^\d{4}-\d{2}-\d{2}/.test(fm.drafted) ? fm.drafted.slice(0, 10) : undefined;
  return d ? Math.round((Date.parse(today) - Date.parse(d)) / 86400000) : undefined;
}

/** Rebuild from memory: a new, empty outline and draft; the old ones under `## Old draft` at the end (an older
    old draft is replaced: the snapshot taken first keeps it). Text before the outline stays at the top. */
export function rebuildBody(body: string): string {
  const lines = body.split("\n");
  const at = (name: string) => lines.findIndex((l) => new RegExp(`^##\\s+${name}\\s*$`, "i").test(l));
  const first = [at("Outline"), at("Draft"), at("Old draft")].filter((i) => i >= 0);
  const intro = (first.length ? lines.slice(0, Math.min(...first)) : []).join("\n").trim();
  const outline = sectionText(body, "Outline");
  const draft = at("Draft") >= 0 || at("Outline") >= 0 ? sectionText(body, "Draft") : body.trim();
  const old = [outline && `### Old outline\n\n${outline}`, draft].filter(Boolean).join("\n\n");
  return `${intro ? intro + "\n\n" : ""}## Outline\n\n1. \n\n## Draft\n\n\n\n## Old draft\n\n${old}\n`;
}
