/* Flashcards from highlights (DOM- and Node-free). A highlight becomes a card when I ask for it; the cards
   and their schedules (FSRS) are app data, `.hub/cards.json`, so notes stay plain Markdown:

     {
       "cards": {
         "k1x9…": {"src":"Resources/Meditations.md","added":"2026-11-26","at":1764170000000,"srs":{…}},
         …
       }
     }

   one card a line. A card's key is a hash of its highlight's text (without ==cloze== marks, spaces folded),
   so marking words for a cloze or moving the file keeps it; `src` is where it was last seen. Two devices'
   copies merge card by card (`mergeCards`, used by the sync): the one changed last wins.

   In the card, words marked ==like this== are hidden (a cloze); a highlight without marks is a recall card:
   where it's from and my comment on the front, the passage on the back.

   Cards can also be written in a page (PLAN.md §16, milestone 65; Claude drafts them, or I write them): a `## Cards`
   section whose lines are `Question::Answer` (the Obsidian Spaced Repetition plugin's format; `:::` too) or a
   sentence with ==cloze== words. These count without being asked for: one with no record yet is new, and its
   record (the schedule) is made at its first review. A Q&A card's key is the hash of `Q::` and its question. */
import { parseHighlights, type Highlight } from "./vault.ts";
import type { Index } from "./index.ts";

export const CARDS_PATH = ".hub/cards.json";

/** FSRS state (ts-fsrs's Card, dates as epoch ms). */
export interface Srs {
  due: number;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  learning_steps: number;
  reps: number;
  lapses: number;
  /** 0 new, 1 learning, 2 review, 3 relearning */
  state: 0 | 1 | 2 | 3;
  last_review?: number;
}

export interface CardRec {
  /** the file its highlight was last seen in */
  src: string;
  /** the day it was made a card */
  added: string;
  /** last change (ms): the newer copy wins a merge */
  at: number;
  /** missing until its first review */
  srs?: Srs;
}

export type CardMap = Record<string, CardRec>;

/** cyrb53: a quick 53-bit string hash. */
function hash(s: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/** A highlight's card key: its text without cloze marks, spaces folded. */
export const cardKey = (quote: string) => hash(quote.replace(/==/g, "").replace(/\s+/g, " ").trim());

export function parseCards(text: string | undefined): CardMap {
  if (!text) return {};
  try {
    const j = JSON.parse(text) as { cards?: unknown };
    const c = j.cards;
    if (!c || typeof c !== "object" || Array.isArray(c)) return {};
    const out: CardMap = {};
    for (const [k, v] of Object.entries(c as Record<string, unknown>)) {
      if (!v || typeof v !== "object") continue;
      const r = v as Partial<CardRec>;
      if (typeof r.src !== "string") continue;
      out[k] = { src: r.src, added: typeof r.added === "string" ? r.added : "", at: typeof r.at === "number" ? r.at : 0, ...(r.srs && typeof r.srs === "object" ? { srs: r.srs as Srs } : {}) };
    }
    return out;
  } catch {
    return {};
  }
}

/** One card a line, keys sorted, so the file diffs and reads well. */
export function writeCards(cards: CardMap): string {
  const keys = Object.keys(cards).sort();
  if (!keys.length) return `{\n  "cards": {}\n}\n`;
  return `{\n  "cards": {\n${keys.map((k) => `    ${JSON.stringify(k)}: ${JSON.stringify(cards[k])}`).join(",\n")}\n  }\n}\n`;
}

const same = (a?: CardRec, b?: CardRec) => JSON.stringify(a) === JSON.stringify(b);

/** Three-way merge of two devices' cards: per card, a change on one side wins over no change; changed on both,
    the newer one (`at`); an edit wins over a removal. */
export function mergeCards(base: string, mine: string, theirs: string): string {
  const b = parseCards(base), m = parseCards(mine), t = parseCards(theirs);
  const out: CardMap = {};
  for (const k of new Set([...Object.keys(b), ...Object.keys(m), ...Object.keys(t)])) {
    const bk = b[k], mk = m[k], tk = t[k];
    let v: CardRec | undefined;
    if (same(mk, bk)) v = tk;
    else if (same(tk, bk)) v = mk;
    else if (!mk || !tk) v = mk ?? tk;
    else v = mk.at >= tk.at ? mk : tk;
    if (v) out[k] = v;
  }
  return writeCards(out);
}

export const isCardsPath = (path: string) => path === CARDS_PATH;

/** A piece of a card's text; `hidden`: a cloze to recall. */
export interface Part { text: string; hidden?: boolean }

/** The highlight's text split at ==cloze== marks. */
export function clozeParts(quote: string): Part[] {
  const out: Part[] = [];
  const re = /==([^=\n](?:[^=]|=(?!=))*?)==/g;
  let last = 0;
  for (const m of quote.matchAll(re)) {
    if (m.index! > last) out.push({ text: quote.slice(last, m.index) });
    out.push({ text: m[1], hidden: true });
    last = m.index! + m[0].length;
  }
  if (last < quote.length) out.push({ text: quote.slice(last) });
  return out;
}

export const isCloze = (quote: string) => clozeParts(quote).some((p) => p.hidden);

export interface Card {
  key: string;
  rec: CardRec;
  /** the file it's in now, its title and the highlight (for a card from `## Cards`: the question or the cloze
      line, `start` its line in the body) */
  path: string;
  title: string;
  h: Highlight;
  /** a `Question::Answer` card */
  qa?: { q: string; a: string };
  /** from the page's `## Cards` section, not a highlight */
  inPage?: boolean;
}

// ── cards written in a page ──────────────────────────────────────

const CARDS_HEAD = /^##\s+cards\s*$/i;

/** Line range [start, end) of the `## Cards` section's content, or null. */
export function cardSection(lines: string[]): [number, number] | null {
  const h = lines.findIndex((l) => CARDS_HEAD.test(l.trim()));
  if (h < 0) return null;
  let end = lines.length;
  for (let i = h + 1; i < lines.length; i++) if (/^#{1,2}\s/.test(lines[i])) { end = i; break; }
  return [h + 1, end];
}

export interface PageCard { key: string; line: number; q?: string; a?: string; cloze?: string }

/** A line of `## Cards` as a card, or null (a plain line isn't one). A list marker in front is allowed. */
export function parseCardLine(raw: string): Omit<PageCard, "key" | "line"> | null {
  const l = raw.trim().replace(/^[-*+]\s+(\[[ xX]\]\s+)?/, "");
  if (!l || l.startsWith(">") || l.startsWith("#")) return null;
  const m = /^(.+?)\s*:{2,3}\s*(.+)$/.exec(l);
  if (m && !/^https?$/i.test(m[1])) return { q: m[1].trim(), a: m[2].trim() };
  if (isCloze(l)) return { cloze: l };
  return null;
}

export const qaKey = (q: string) => cardKey(`Q::${q}`);

/** The cards in a body's `## Cards` section. */
export function parsePageCards(body: string): PageCard[] {
  const lines = body.split("\n");
  const sec = cardSection(lines);
  if (!sec) return [];
  const out: PageCard[] = [];
  for (let i = sec[0]; i < sec[1]; i++) {
    const c = parseCardLine(lines[i]);
    if (c) out.push({ ...c, key: c.q != null ? qaKey(c.q) : cardKey(c.cloze!), line: i });
  }
  return out;
}

/** A drafted card as its line: `Question::Answer` (one line each side), or the cloze sentence. */
export function cardLine(c: { q?: string; a?: string; cloze?: string }): string {
  const one = (s: string) => s.replace(/\s+/g, " ").replace(/:{2,}/g, ":").trim();
  return c.cloze != null ? c.cloze.replace(/\s+/g, " ").trim() : `${one(c.q ?? "")}::${one(c.a ?? "")}`;
}

/** Add card lines to the `## Cards` section (made before `## Highlights`, else at the end); lines already there are skipped. */
export function addPageCards(body: string, add: string[]): string {
  const lines = body.split("\n");
  const sec = cardSection(lines);
  const have = new Set(parsePageCards(body).map((c) => c.key));
  const fresh = add.filter((l) => { const c = parseCardLine(l); if (!c) return false; const k = c.q != null ? qaKey(c.q) : cardKey(c.cloze!); if (have.has(k)) return false; have.add(k); return true; });
  if (!fresh.length) return body;
  if (sec) {
    let at = sec[1];
    while (at > sec[0] && !lines[at - 1].trim()) at--;
    lines.splice(at, 0, ...fresh);
    return lines.join("\n");
  }
  const hl = lines.findIndex((l) => /^##\s+highlights\s*$/i.test(l.trim()));
  if (hl >= 0) {
    lines.splice(hl, 0, "## Cards", "", ...fresh, "");
    return lines.join("\n");
  }
  const t = body.replace(/\s+$/, "");
  return `${t ? t + "\n\n" : ""}## Cards\n\n${fresh.join("\n")}\n`;
}

/** Take one card's line out of the section (the heading goes too when it was the last). */
export function removePageCard(body: string, key: string): string {
  const lines = body.split("\n");
  const c = parsePageCards(body).find((x) => x.key === key);
  if (!c) return body;
  lines.splice(c.line, 1);
  const out = lines.join("\n");
  if (parsePageCards(out).length) return out;
  const sec = cardSection(lines);
  if (sec && lines.slice(sec[0], sec[1]).every((l) => !l.trim())) {
    lines.splice(sec[0] - 1, sec[1] - sec[0] + 1);
    return lines.join("\n").replace(/\n{3,}/g, "\n\n").replace(/^\n+/, "");
  }
  return out;
}

/** A body without its `## Cards` section (what Claude reads to make cards). */
export function withoutCards(body: string): string {
  const lines = body.split("\n");
  const sec = cardSection(lines);
  if (!sec) return body;
  lines.splice(sec[0] - 1, sec[1] - sec[0] + 1);
  return lines.join("\n").trim();
}

/** Every highlight in the vault by card key (the first one, for the same text twice). */
export function highlightsByKey(ix: Index): Map<string, { path: string; h: Highlight }> {
  const out = new Map<string, { path: string; h: Highlight }>();
  for (const d of ix.docs.values()) {
    if (d.kind === "hub" || !/^##\s+highlights\s*$/im.test(d.body)) continue;
    for (const h of parseHighlights(d.body)) {
      const k = cardKey(h.quote);
      if (!out.has(k)) out.set(k, { path: d.path, h });
    }
  }
  return out;
}

/** Every page's `## Cards` cards by key (the first one, for the same card twice). */
export function pageCardsByKey(ix: Index): Map<string, { path: string; c: PageCard }> {
  const out = new Map<string, { path: string; c: PageCard }>();
  for (const d of ix.docs.values()) {
    if (d.kind === "hub" || d.sealed || !/^##\s+cards\s*$/im.test(d.body)) continue;
    for (const c of parsePageCards(d.body)) if (!out.has(c.key)) out.set(c.key, { path: d.path, c });
  }
  return out;
}

/** The cards: highlights made cards (still there, in `src` or anywhere if it moved) and every page's `## Cards`
    (a record or not); `lost`: records whose card is gone. */
export function collectCards(ix: Index, recs: CardMap): { cards: Card[]; lost: string[] } {
  const byKey = highlightsByKey(ix);
  const inPages = pageCardsByKey(ix);
  const cards: Card[] = [];
  const lost: string[] = [];
  const title = (p: string) => ix.docs.get(p)?.title ?? p;
  for (const [key, rec] of Object.entries(recs)) {
    const at = byKey.get(key);
    if (at) { cards.push({ key, rec, path: at.path, title: title(at.path), h: at.h }); continue; }
    if (!inPages.has(key)) lost.push(key);
  }
  for (const [key, { path, c }] of inPages) {
    if (byKey.has(key) && recs[key]) continue; // a highlight card with the same text
    const rec = recs[key] ?? { src: path, added: ix.docs.get(path)?.created ?? "", at: 0 };
    cards.push({
      key, rec, path, title: title(path), inPage: true,
      h: { quote: c.cloze ?? c.q!, start: c.line, end: c.line + 1 },
      ...(c.q != null ? { qa: { q: c.q, a: c.a ?? "" } } : {}),
    });
  }
  return { cards, lost };
}

export const isNew = (c: Pick<Card, "rec">) => !c.rec.srs || c.rec.srs.state === 0;
export const isDue = (c: Pick<Card, "rec">, now: number) => !c.rec.srs || c.rec.srs.due <= now;

/** Reviews due on each of the next `days` days (this device's days), today first, with everything overdue. New cards
    have no day yet, so they aren't in it. */
export function dueByDay(cards: Pick<Card, "rec">[], now: number, days = 7): number[] {
  const d = new Date(now);
  const ends = Array.from({ length: days }, (_, i) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + i + 1).getTime());
  const out = ends.map(() => 0);
  for (const c of cards) {
    if (isNew(c)) continue;
    const i = ends.findIndex((end) => c.rec.srs!.due < end);
    if (i >= 0) out[i]++;
  }
  return out;
}

/** What to review now: cards due (the most overdue first), then new ones (oldest first), at most `newLimit` new. */
export function reviewQueue(cards: Card[], now: number, newLimit = Infinity): Card[] {
  const due = cards.filter((c) => !isNew(c) && isDue(c, now)).sort((a, b) => a.rec.srs!.due - b.rec.srs!.due);
  const fresh = cards.filter((c) => isNew(c) && isDue(c, now)).sort((a, b) => a.rec.added.localeCompare(b.rec.added) || a.rec.at - b.rec.at).slice(0, newLimit);
  return [...due, ...fresh];
}
