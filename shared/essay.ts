/* Essays (PLAN.md §41, milestone 162): mini essays and articles in `Writing/Essays/`: their stage, the draft's words,
   the reverse outline, and snapshots of a draft (`.hub/writing/drafts/<id>/<stamp>.md`) compared word by word.
   DOM- and Node-free; tests in tests/essay.test.ts. */
import { diffComm } from "node-diff3";
import { isPrivate } from "./private.ts";
import { splitFrontmatter } from "./vault.ts";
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
/** The body in runs of whole lines, in order, each the draft's or not: the draft is an article's `## Draft` section,
    else all but `## Outline` and `## Old draft`. */
function runsOf(body: string): { text: string; draft: boolean }[] {
  const lines = body.split("\n");
  const from = lines.findIndex((l) => /^##\s+Draft\s*$/i.test(l));
  const to = from < 0 ? -1 : lines.findIndex((l, i) => i > from && /^#{1,2}\s/.test(l));
  let skip = false;
  const runs: { lines: string[]; draft: boolean }[] = [];
  for (const [i, l] of lines.entries()) {
    const m = SECTION.exec(l);
    if (m) skip = /^(outline|old draft)$/i.test(m[1]);
    const draft = from < 0 ? !skip : i > from && (to < 0 || i < to);
    const last = runs[runs.length - 1];
    if (last?.draft === draft) last.lines.push(l); else runs.push({ lines: [l], draft });
  }
  return runs.map((r) => ({ text: r.lines.join("\n"), draft: r.draft }));
}
const joinRuns = (runs: { text: string }[]) => runs.map((r) => r.text).join("\n");
/** The draft's text. */
export const draftOf = (body: string): string => joinRuns(runsOf(body).filter((r) => r.draft)).trim();

/** The draft's words, its headings left out (a rebuilt draft has one per outline sentence). */
export const draftWords = (body: string) => countWords(draftOf(body).replace(/^#{1,6}\s.*$/gm, ""));

/** A heading or a rule: not a paragraph; it goes with the one after it. */
const notPara = (p: string) => /^#{1,6}\s/.test(p) || /^(---|\*\*\*)$/.test(p);

export interface OutlineLine { first: string; words: number }
/** The reverse outline: each paragraph's first sentence and length, headings and blank lines left out. */
export function reverseOutline(text: string): OutlineLine[] {
  return text.split(/\n\s*\n/).map((p) => p.trim()).filter((p) => p && !notPara(p)).map((p) => {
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
/** A snapshot's file: the essay's text as it was. One of a locked essay is a locked file too, `private: true` over the
    text, so the vault and an export hold it encrypted (shared/private.ts). */
export const snapFile = (text: string, locked: boolean) => (locked ? `---\nprivate: true\n---\n${text}` : text);
export const snapText = (content: string) => (isPrivate(content) ? splitFrontmatter(content).body : content);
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
export const draftParagraphs = (body: string) => draftOf(body).split(/\n\s*\n/).map((p) => p.trim()).filter((p) => p && !notPara(p));

/** The body with one paragraph of the draft replaced: number `at` in `draftParagraphs`, or, when the draft has changed
    since, the nearest one that still says `old`; null when none does. Only a whole paragraph of the draft counts, so the
    same words in the outline, the old draft or inside another paragraph stay as they are. */
export function replaceParagraph(body: string, old: string, next: string, at = 0): string | null {
  const runs = runsOf(body).map((r) => ({ draft: r.draft, parts: r.draft ? r.text.split(/(\n\s*\n)/) : [r.text] }));
  let n = 0, best: { parts: string[]; i: number; far: number } | undefined;
  for (const { draft, parts } of runs) {
    if (!draft) continue;
    for (let i = 0; i < parts.length; i += 2) {
      const p = parts[i].trim();
      if (!p || notPara(p)) continue;
      const far = Math.abs(n++ - at);
      if (p === old && (!best || far < best.far)) best = { parts, i, far };
    }
  }
  if (!best) return null;
  best.parts[best.i] = best.parts[best.i].replace(old, () => next);
  return joinRuns(runs.map((r) => ({ text: r.parts.join("") })));
}

/** How long the draft has rested: days since `drafted:`. */
export function restedDays(fm: Record<string, unknown>, today: string): number | undefined {
  const d = typeof fm.drafted === "string" && /^\d{4}-\d{2}-\d{2}/.test(fm.drafted) ? fm.drafted.slice(0, 10) : undefined;
  return d ? Math.round((Date.parse(today) - Date.parse(d)) / 86400000) : undefined;
}

/** Rebuild from memory: the new outline (written without looking), a new draft with a heading for each of its
    sentences, and the old outline and draft under `## Old draft` at the end (an older old draft is replaced: the
    snapshot taken first keeps it). Text before the outline stays at the top. */
export function rebuildBody(body: string, outlined: string[] = []): string {
  const lines = body.split("\n");
  const at = (name: string) => lines.findIndex((l) => new RegExp(`^##\\s+${name}\\s*$`, "i").test(l));
  const first = [at("Outline"), at("Draft"), at("Old draft")].filter((i) => i >= 0);
  const intro = (first.length ? lines.slice(0, Math.min(...first)) : []).join("\n").trim();
  const outline = sectionText(body, "Outline");
  const draft = at("Draft") >= 0 || at("Outline") >= 0 ? sectionText(body, "Draft") : body.trim();
  const old = [outline && `### Old outline\n\n${outline}`, draft].filter(Boolean).join("\n\n");
  const now = outlined.map((l) => l.trim()).filter(Boolean);
  const list = now.length ? now.map((l, i) => `${i + 1}. ${l}`).join("\n") : "1. ";
  return `${intro ? intro + "\n\n" : ""}## Outline\n\n${list}\n\n## Draft\n\n${now.map((l) => `### ${l}\n\n`).join("\n")}\n\n## Old draft\n\n${old}\n`;
}

/** An outline typed one sentence a line (list markers allowed) → its sentences. */
export const outlineLines = (text: string) => text.split("\n").map((l) => l.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "").trim()).filter(Boolean);

/** The draft's paragraphs in a new order (`order`: their numbers in `draftParagraphs`), each taking the headings over it
    along; null when the order doesn't fit it. A draft with the outline in the middle, or whose first paragraph would
    fall under the outline's heading, goes to the top whole, with the outline and the old draft after it. */
export function reorderDraft(body: string, order: number[]): string | null {
  const text = draftOf(body);
  const groups: string[] = [];
  let over: string[] = [];
  for (const b of text.split(/\n\s*\n/).map((x) => x.replace(/^\n+|\s+$/g, "")).filter((x) => x.trim())) {
    if (notPara(b.trim())) { over.push(b); continue; }
    groups.push([...over, b].join("\n\n"));
    over = [];
  }
  if (order.length !== groups.length || new Set(order).size !== order.length || order.some((i) => !groups[i])) return null;
  const next = [...order.map((i) => groups[i]), ...over].join("\n\n").trim();
  const runs = runsOf(body), mine = runs.filter((r) => r.draft && r.text.trim());
  if (!mine.length) return body;
  if (mine.length === 1) {
    mine[0].text = mine[0].text.replace(/^(\s*)[\s\S]*?(\s*)$/, (_, a: string, b: string) => a + next + b);
    const out = joinRuns(runs);
    if (draftOf(out) === next) return out;
  }
  return `${next}\n\n${joinRuns(runs.filter((r) => !r.draft)).trim()}\n`;
}

/** An insight note's open questions, to start an essay from: the lines of `## Still unclear`, else its sentences. */
export function unclearQuestions(body: string, max = 8): string[] {
  const text = sectionText(body, "Still unclear");
  const lines = outlineLines(text);
  return (lines.length > 1 ? lines : splitSentences(text.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "")))
    .map((l) => l.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1").replace(/[*_`]/g, "").trim()).filter((l) => l.length > 3).slice(0, max);
}
