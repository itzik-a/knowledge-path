/* People: one note per person in People/ (kind "person"), with life dates, other names and a role in the frontmatter,
   tied to their works by the `author:` field that saved links already have. DOM- and Node-free.

     People/Rudolf Steiner.md
       born: 1861-02-27        a year, a date, or a negative year for BC (-427 is 427 BC); "427 BC" reads too
       died: 1925-03-30        left out for someone living
       aliases: [Steiner]      Obsidian's own property: [[Steiner]] opens this note, here and in Obsidian
       role: philosopher, esotericist
       topics: ["[[Esotericism]]"]

   A saved link is a person's **work** when its author (one of several: "A; B", "A & B", "A and B", "Last, First")
   matches the person's name or an alias, ignoring case, accents and punctuation. A link's optional `people:` list
   names the people it is *about* (a biography). A name two people both claim matches neither. */
import type { Doc, Index } from "./index.ts";
import { refTarget, strList } from "./vault.ts";

export const PEOPLE_FOLDER = "People";

export interface LifeDate { year: number; /** YYYY-MM-DD when known */ date?: string }
export interface Person { born?: LifeDate; died?: LifeDate; aliases: string[]; role?: string; image?: string }

/** A year or date from the frontmatter: 1861, "1861-02-27", -427, "427 BC", "c. 1600". */
export function lifeDateOf(v: unknown): LifeDate | undefined {
  if (typeof v === "number" && Number.isFinite(v) && v !== 0) return { year: Math.trunc(v) };
  if (v instanceof Date && !isNaN(v.getTime())) return { year: v.getUTCFullYear(), date: v.toISOString().slice(0, 10) };
  if (typeof v !== "string") return undefined;
  const s = v.trim().replace(/^(c\.|ca\.|circa|about|around)\s*/i, "");
  const full = /^(-?\d{1,4})-(\d{2})-(\d{2})$/.exec(s);
  if (full) { const y = Number(full[1]); return y ? { year: y, date: y > 0 ? s : undefined } : undefined; }
  const bc = /^(\d{1,4})\s*(bc|bce|b\.c\.|b\.c\.e\.)$/i.exec(s);
  if (bc) return Number(bc[1]) ? { year: -Number(bc[1]) } : undefined;
  const yr = /^(-?\d{1,4})(\s*(ad|ce|a\.d\.))?$/i.exec(s);
  if (yr && Number(yr[1])) return { year: Number(yr[1]) };
  return undefined;
}

export function personOf(fm: Record<string, unknown>): Person {
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
  return {
    born: lifeDateOf(fm.born), died: lifeDateOf(fm.died),
    aliases: aliasesOf(fm), role: str(fm.role), image: str(fm.image),
  };
}

/** `aliases:` (or Obsidian's older `alias:`), as written. */
export function aliasesOf(fm: Record<string, unknown>): string[] {
  const raw = [...strList(fm.aliases), ...strList(fm.alias)];
  return [...new Set(raw.flatMap((a) => a.split(/\s*,\s*/)).map((a) => a.trim()).filter(Boolean))];
}

/** 1861 → "1861", -427 → "427 BC". */
export const yearText = (y: number) => (y < 0 ? `${-y} BC` : String(y));

/** "1861–1925", "427–347 BC", "63 BC–14", "born 1944", "died 1600". */
export function lifeText(p: Pick<Person, "born" | "died">): string | undefined {
  const b = p.born?.year, d = p.died?.year;
  if (b != null && d != null) return b < 0 && d < 0 ? `${-b}–${-d} BC` : `${yearText(b)}–${yearText(d)}`;
  if (b != null) return `born ${yearText(b)}`;
  if (d != null) return `died ${yearText(d)}`;
  return undefined;
}

/** A life as a span for a timeline: a missing end is now for someone born within 110 years (`open`), else a 60-year
    stub; a missing start a 60-year stub before death (`guess`). Nothing without either date. */
export function lifeSpan(p: Pick<Person, "born" | "died">, now = new Date().getFullYear()): { start: number; end: number; open: boolean; guess: boolean } | undefined {
  const b = p.born?.year, x = p.died?.year;
  if (b == null && x == null) return undefined;
  return { start: b ?? x! - 60, end: x ?? (b! > now - 110 ? now : b! + 60), open: x == null, guess: b == null };
}

const ymd = (l: LifeDate) => (l.date ? l.date.split("-").map(Number) : undefined);

/** Age at death, or now for someone living (born within the last 120 years). Exact when both dates are full. */
export function ageOf(p: Pick<Person, "born" | "died">, now = new Date()): number | undefined {
  if (!p.born) return undefined;
  const end: LifeDate = p.died ?? { year: now.getFullYear(), date: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}` };
  if (!p.died && now.getFullYear() - p.born.year > 120) return undefined;
  // there's no year 0: 1 BC is followed by AD 1
  let age = end.year - p.born.year - (p.born.year < 0 && end.year > 0 ? 1 : 0);
  const a = ymd(p.born), b = ymd(end);
  if (a && b && (b[1] < a[1] || (b[1] === a[1] && b[2] < a[2]))) age--;
  return age >= 0 && age < 150 ? age : undefined;
}

/** A name to compare by: lower case, no accents, punctuation as spaces. "Lévi, É." → "levi e" */
export function nameKey(s: string): string {
  return s.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export interface AuthorPart { text: string; keys: string[] }

/** The names in an author field, each with the keys it may match by. "Bentov, Itzhak; Mirtala Bentov" → two names;
    "Bentov, Itzhak" may be "Itzhak Bentov"; a list "A, B, C" is three. Parentheses ("(ed.)", "(translator)") are dropped. */
export function splitAuthors(author: string | undefined): AuthorPart[] {
  if (!author?.trim()) return [];
  const out: AuthorPart[] = [];
  for (const raw of author.split(/\s*(?:;|&|\+|\/|\band\b|\bwith\b|\bet\b|\bund\b|\by\b)\s*/i)) {
    const text = raw.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim().replace(/^[,.\s]+|[,.\s]+$/g, "");
    if (!text) continue;
    const commas = text.split(/\s*,\s*/).filter(Boolean);
    if (commas.length === 2 && commas.every((c) => c.split(" ").length <= 3) && !/^(jr|sr|ii|iii|phd|md)\.?$/i.test(commas[1])) {
      // "Bentov, Itzhak": a surname first, or two names ("Plato, Aristotle"); both are tried
      out.push({ text, keys: unique([`${commas[1]} ${commas[0]}`, text, commas[0], commas[1]].map(nameKey)) });
    } else if (commas.length > 2) {
      for (const c of commas) out.push({ text: c, keys: [nameKey(c)] });
    } else out.push({ text, keys: [nameKey(text)] });
  }
  return out.filter((p) => p.keys.some(Boolean));
}

const unique = (xs: string[]) => [...new Set(xs.filter(Boolean))];

/** What the index knows about people, worked out once per build (buildIndex calls linkPeople). */
export interface PeopleIndex {
  /** person paths, by birth year then name */
  all: string[];
  /** name key → the person it belongs to (only names one person claims) */
  byKey: Map<string, string>;
  /** person path → names they share with another person (so neither gets the works) */
  clashes: Map<string, string[]>;
  /** person path → saved links they wrote */
  works: Map<string, string[]>;
  /** saved link path → people who wrote it */
  authors: Map<string, string[]>;
  /** person path → saved links about them (`people:`) */
  about: Map<string, string[]>;
}

export const emptyPeople = (): PeopleIndex => ({ all: [], byKey: new Map(), clashes: new Map(), works: new Map(), authors: new Map(), about: new Map() });

/** Each person's names, for matching authors: the title and the aliases. */
export const namesOf = (d: Pick<Doc, "title" | "person">) => unique([d.title, ...(d.person?.aliases ?? [])].map(nameKey));

/** Who wrote a saved link: the person each name in its author field belongs to. */
export function authorsFor(people: Pick<PeopleIndex, "byKey">, author: string | undefined): { text: string; person?: string }[] {
  return splitAuthors(author).map((p) => ({ text: p.text, person: p.keys.map((k) => people.byKey.get(k)).find(Boolean) }));
}

export function linkPeople(ix: Pick<Index, "docs" | "byName" | "docs">, resolveLink: (target: string, from: string) => string | undefined): PeopleIndex {
  const out = emptyPeople();
  const persons = [...ix.docs.values()].filter((d) => d.kind === "person");
  const claims = new Map<string, string[]>();
  for (const d of persons) for (const k of namesOf(d)) { const c = claims.get(k); if (c) { if (!c.includes(d.path)) c.push(d.path); } else claims.set(k, [d.path]); }
  for (const [k, ps] of claims) {
    if (ps.length === 1) out.byKey.set(k, ps[0]);
    else for (const p of ps) { const c = out.clashes.get(p) ?? []; c.push(k); out.clashes.set(p, c); }
  }
  out.all = persons.sort(byEra).map((d) => d.path);
  const push = (m: Map<string, string[]>, k: string, v: string) => { const a = m.get(k); if (a) { if (!a.includes(v)) a.push(v); } else m.set(k, [v]); };
  for (const d of ix.docs.values()) {
    if (d.kind !== "resource") continue;
    for (const a of authorsFor(out, d.resource?.author)) if (a.person) { push(out.works, a.person, d.path); push(out.authors, d.path, a.person); }
    for (const ref of strList(d.fm.people)) {
      const p = resolveLink(refTarget(ref), d.path);
      if (p && ix.docs.get(p)?.kind === "person") push(out.about, p, d.path);
    }
  }
  return out;
}

/** By birth year (no year last), then name. */
export function byEra(a: Pick<Doc, "title" | "person">, b: Pick<Doc, "title" | "person">): number {
  const ya = a.person?.born?.year ?? a.person?.died?.year, yb = b.person?.born?.year ?? b.person?.died?.year;
  if (ya != null && yb != null && ya !== yb) return ya - yb;
  if (ya != null && yb == null) return -1;
  if (ya == null && yb != null) return 1;
  return a.title.localeCompare(b.title);
}

/** The topics a person is in through their works (not their own `topics:`). */
export function workTopics(ix: Pick<Index, "topicsOf" | "people">, path: string): string[] {
  const own = new Set(ix.topicsOf.get(path) ?? []);
  const out = new Set<string>();
  for (const w of ix.people.works.get(path) ?? []) for (const t of ix.topicsOf.get(w) ?? []) if (!own.has(t)) out.add(t);
  return [...out];
}

/** People in a topic (or under it): those who list it, and those with a work in it ("via works"). By era. */
export function peopleIn(ix: Index, topicIds: string[]): { d: Doc; viaWorks: boolean }[] {
  const ids = new Set(topicIds);
  const out: { d: Doc; viaWorks: boolean }[] = [];
  for (const p of ix.people.all) {
    const d = ix.docs.get(p);
    if (!d) continue;
    const own = (ix.topicsOf.get(p) ?? []).some((t) => ids.has(t));
    if (own) { out.push({ d, viaWorks: false }); continue; }
    if ((ix.people.works.get(p) ?? []).some((w) => (ix.topicsOf.get(w) ?? []).some((t) => ids.has(t)))) out.push({ d, viaWorks: true });
  }
  return out;
}

// ── sources in a person's note ────────────────────────────────

export interface SourceItem { line: number; title: string; author?: string; year?: string; url?: string }

/** Works listed under `## Sources` (or Further reading) that aren't [[linked]]: "Gary Lachman, *Rudolf Steiner* (2007): …"
    or "[Title](https://…)". What the person page offers to save. */
export function sourcesOf(body: string): SourceItem[] {
  const lines = body.split("\n");
  const out: SourceItem[] = [];
  let inSources = false;
  lines.forEach((l, i) => {
    const h = /^(#{1,6})\s+(.*)$/.exec(l);
    if (h) { inSources = /^(sources|further reading|reading|bibliography|books)\b/i.test(h[2].trim()); return; }
    if (!inSources) return;
    const item = /^\s*[-*+]\s+(.*)$/.exec(l);
    if (!item) return;
    const text = item[1];
    if (/\[\[[^\]]+\]\]/.test(text)) return; // already in the vault
    const md = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/.exec(text);
    const it = /(?<![*\w])[*_](?![*_\s])([^*_\n]+?)[*_](?![*\w])/.exec(text);
    const hit = it && (!md || it.index < md.index) ? { title: it[1], at: it.index, url: undefined } : md ? { title: md[1].replace(/^["“]|["”]$/g, ""), at: md.index, url: md[2] } : null;
    if (!hit) return;
    const before = text.slice(0, hit.at).replace(/[,:;\s]+$/, "").replace(/^\*\*|\*\*$/g, "").trim();
    const after = text.slice(hit.at);
    const year = /\((?:[^)]*?)(\d{4})[^)]*\)/.exec(after)?.[1];
    out.push({ line: i, title: hit.title.trim(), author: before && before.length < 80 ? before : undefined, year, url: hit.url });
  });
  return out;
}

// ── the timeline's axis ─────────────────────────────────────

/** A step for the axis that gives about 4–8 ticks. */
function tickStep(span: number): number {
  for (const s of [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000]) if (span / s <= 6) return s;
  return 2000;
}

const GAP = 6; // % of the axis a compressed empty stretch takes
const JOIN = 120; // years: lives closer than this share one stretch of axis

interface Stretch { lo: number; hi: number; from: number; to: number }

/** The axis: stretches of years where someone lived, each linear, with long empty gaps between them squeezed to a
    small break, so Plato and Steiner fit on one screen without everyone modern being a dot. */
export function axisOf(spans: { start: number; end: number }[]) {
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  const groups: { lo: number; hi: number }[] = [];
  for (const r of sorted) {
    const g = groups[groups.length - 1];
    if (g && r.start - g.hi <= JOIN) g.hi = Math.max(g.hi, r.end);
    else groups.push({ lo: r.start, hi: r.end });
  }
  // a little air at both ends of each stretch
  for (const g of groups) { const pad = Math.max(5, (g.hi - g.lo) * 0.04); g.lo -= pad; g.hi += pad; }
  const total = groups.reduce((n, g) => n + (g.hi - g.lo), 0);
  const room = 100 - GAP * (groups.length - 1);
  const stretches: Stretch[] = [];
  let at = 0;
  for (const g of groups) {
    const w = ((g.hi - g.lo) / total) * room;
    stretches.push({ ...g, from: at, to: at + w });
    at += w + GAP;
  }
  const pos = (y: number) => {
    const s = stretches.find((x) => y <= x.hi) ?? stretches[stretches.length - 1];
    const c = Math.min(Math.max(y, s.lo), s.hi);
    return s.from + ((c - s.lo) / (s.hi - s.lo || 1)) * (s.to - s.from);
  };
  // ticks: round years inside each stretch, dropped when they'd crowd the one before
  const ticks: { year: number; at: number }[] = [];
  for (const s of stretches) {
    const step = tickStep(s.hi - s.lo);
    for (let y = Math.ceil(s.lo / step) * step; y <= s.hi; y += step) {
      const p = pos(y);
      const clearOfBreaks = stretches.every((x, i) => i === 0 || Math.abs(p - (x.from - GAP / 2)) >= 9);
      if (clearOfBreaks && (!ticks.length || p - ticks[ticks.length - 1].at >= 22)) ticks.push({ year: y, at: p });
    }
  }
  const breaks = stretches.slice(1).map((s) => s.from - GAP / 2);
  return { pos, ticks, breaks };
}


// ── a profile written by Claude, on request ───────────────────

/* Claude writes a deep-dive profile from the device (src/state/people.ts, the prompt in shared/profile.ts); it goes
   into the note: its frontmatter filled where empty, its body added under anything already written. Never for a
   locked note. */

/** What Claude returns for a profile, put into the note. */
export interface Profile { born: string | null; died: string | null; aliases: string[]; role: string; topics: string[]; body: string }

/** The frontmatter a profile adds: only what the note doesn't have yet. Dates as `born:` wants them (a date as text,
    a year as a number, BC negative); topics as [[links]] (`topicLink` gives each one's link). */
export function profilePatch(fm: Record<string, unknown>, p: Profile, topicLink: (id: string) => string | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const date = (v: string | null) => { const l = v ? lifeDateOf(v) : undefined; return l ? (l.date ?? l.year) : undefined; };
  if (fm.born == null && date(p.born) != null) out.born = date(p.born);
  if (fm.died == null && date(p.died) != null) out.died = date(p.died);
  const have = aliasesOf(fm);
  const more = p.aliases.map((a) => a.trim()).filter((a) => a && !have.some((h) => nameKey(h) === nameKey(a)));
  if (more.length) out.aliases = [...have, ...more];
  if (!(typeof fm.role === "string" && fm.role.trim()) && p.role.trim()) out.role = p.role.trim();
  if (!strList(fm.topics).length) { const links = p.topics.map(topicLink).filter((x): x is string => !!x); if (links.length) out.topics = [...new Set(links)]; }
  return out;
}

/** The note's body with the profile added: under what I'd written, else on its own. */
export const withProfile = (body: string, profile: string) => (body.trim() ? `${body.trimEnd()}\n\n${profile.trim()}\n` : `${profile.trim()}\n`);
