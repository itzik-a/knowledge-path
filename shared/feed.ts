/* The feed (from Feed Path, merged in): sources and topics I follow, read by the collector (feed/collect.ts, run on a
   device: src/jobs/feed.ts), and reviewed in the Inbox's Feed tab before anything becomes part of the knowledge base.
   DOM- and Node-free (the app, the collector and the tests use it).

   Where things live:
   - .hub/feed/settings.json (vault, written by the app): sources, topics, days to keep. One source or
     topic a line; devices merge it item by item (`mergeFeedSettings`, used by the sync).
   - .hub/feed/marks.json (vault, written by the app): per entry id, kept / dismissed, one a line, merged
     entry by entry (`mergeFeedMarks`).
   - .hub/feed/feed.json and .hub/feed/collector.json (vault, written by the collector): entries, source health
     and runs; what it has seen. Nothing from them is in the knowledge base until it's kept. */

import { cutAt } from "./vault.ts";

export const FEED_SETTINGS_PATH = ".hub/feed/settings.json";
export const FEED_MARKS_PATH = ".hub/feed/marks.json";

export const isFeedSettingsPath = (p: string) => p === FEED_SETTINGS_PATH;
export const isFeedMarksPath = (p: string) => p === FEED_MARKS_PATH;
/** The collector's two files: vault files, sealed and synced like the rest. */
export const FEED_DATA_PATH = ".hub/feed/feed.json";
export const FEED_STATE_PATH = ".hub/feed/collector.json";
export const isFeedDataPath = (p: string) => p === FEED_DATA_PATH || p === FEED_STATE_PATH;
/** Two devices ran the feed before syncing: the later run's feed.json wins; collector.json is the other side's. */
export function mergeFeedData(path: string, mine: string, theirs: string): string {
  if (path !== FEED_DATA_PATH) return theirs;
  const at = (t: string) => { try { return Number((JSON.parse(t) as { updatedAt?: number }).updatedAt) || 0; } catch { return 0; } };
  return at(mine) > at(theirs) ? mine : theirs;
}

// ── settings (the app writes) ───────────────────────────────────

export type SourceKind = "youtube" | "rss" | "search";
/** Google News edition used by a "search" source. */
export type Edition = "en-US" | "he-IL";

/** Something specific to follow. */
export interface Source {
  id: string;
  kind: SourceKind;
  name: string;
  /** youtube / rss: what I pasted (a channel URL or @handle, a site or feed URL) */
  url?: string;
  /** search: the phrase looked up on Google News */
  query?: string;
  edition?: Edition;
  /** feed topic ids this source is usually about: what it finds goes under them */
  topics?: string[];
  enabled: boolean;
  updatedAt: number;
  deletedAt?: number;
}

/** A subject of interest for the feed (not a knowledge-base topic): it groups the sources about it. */
export interface Topic {
  id: string;
  name: string;
  /** a note of my own about it */
  description: string;
  enabled: boolean;
  updatedAt: number;
  deletedAt?: number;
}

export interface FeedSettings {
  v: 1;
  sources: Source[];
  topics: Topic[];
  /** unreviewed entries drop out of the feed after this many days */
  keepDays: number;
  /** when keepDays last changed (the newer copy wins in a merge) */
  prefsAt: number;
}

// ── marks (the app writes) ──────────────────────────────────────

export interface Mark {
  /** reviewed: kept (now a saved link) or dismissed; none = still waiting */
  s?: "kept" | "dismissed";
  /** the saved link a kept entry became */
  path?: string;
  at: number;
}
export type FeedMarks = Record<string, Mark>;

// ── what the collector writes ───────────────────────────────────

export interface EntrySource {
  url: string;
  title: string;
  sourceId: string;
  sourceName: string;
  kind: "article" | "video" | "headline";
  publishedAt: number;
}

/** One story. */
export interface Entry {
  id: string;
  title: string;
  /** the feed's own excerpt, "" when it has none */
  tldr: string;
  /** BCP-47 code of the headline's language */
  lang: string;
  /** the feed topics its sources cover */
  topics: { topic: string }[];
  /** every source that covered it, the main one first */
  sources: EntrySource[];
  image?: string;
  publishedAt: number;
  createdAt: number;
  updatedAt: number;
}

export interface SourceHealth {
  lastRun: number;
  ok: boolean;
  items: number;
  newItems: number;
  error?: string;
  feedUrl?: string;
}

export interface RunInfo {
  at: number;
  ms: number;
  candidates: number;
  added: number;
  merged: number;
  errors: string[];
}

export interface FeedFile {
  v: 1;
  /** when the last run wrote it */
  updatedAt: number;
  entries: Entry[];
  health: Record<string, SourceHealth>;
  /** newest first, the last 20 */
  runs: RunInfo[];
}

/** An item read from a source. */
export interface FeedItem {
  key: string;
  sourceId: string;
  sourceName: string;
  kind: "article" | "video" | "headline";
  url: string;
  title: string;
  snippet: string;
  publishedAt: number;
  image?: string;
  hints: string[];
}

export interface CollectorState {
  v: 1;
  /** item key → when a run took it in; pruned after a week */
  seen: Record<string, number>;
  /** source id → the feed URL found for what was pasted */
  resolved: Record<string, { input: string; feedUrl: string }>;
}

// ── starting topics and sources (never rename or reuse an id: hints, health and marks use them) ──

export const SEED_TOPICS: Topic[] = [
  {
    id: "israel", name: "Israeli news", enabled: true, updatedAt: 0,
    description: "News about Israel: politics, security, the economy and society. Major developments over routine items.",
  },
  {
    id: "usa", name: "US news", enabled: true, updatedAt: 0,
    description: "US politics, policy, the economy and major events in the United States.",
  },
  {
    id: "world", name: "Global news", enabled: true, updatedAt: 0,
    description: "Major international events outside Israel and the US: geopolitics, conflicts, elections, the world economy, disasters.",
  },
  {
    id: "longevity", name: "Longevity & health science", enabled: true, updatedAt: 0,
    description:
      "Research and developments in longevity, the biology of aging and health: new studies, clinical trials, treatments and evidence-based health findings. Prefer peer-reviewed results and real trials over hype, supplements marketing and lifestyle listicles.",
  },
];

const rss = (id: string, name: string, url: string, topics: string[]): Source => ({ id, kind: "rss", name, url, topics, enabled: true, updatedAt: 0 });

export const SEED_SOURCES: Source[] = [
  rss("ynet", "Ynet", "https://www.ynet.co.il/Integration/StoryRss2.xml", ["israel"]),
  rss("toi", "The Times of Israel", "https://www.timesofisrael.com/feed/", ["israel"]),
  rss("npr", "NPR News", "https://feeds.npr.org/1001/rss.xml", ["usa"]),
  rss("nyt-us", "New York Times · U.S.", "https://rss.nytimes.com/services/xml/rss/nyt/US.xml", ["usa"]),
  rss("bbc-world", "BBC News · World", "https://feeds.bbci.co.uk/news/world/rss.xml", ["world"]),
  rss("nyt-world", "New York Times · World", "https://rss.nytimes.com/services/xml/rss/nyt/World.xml", ["world"]),
  rss("sciencedaily-health", "ScienceDaily · Health & Medicine", "https://www.sciencedaily.com/rss/health_medicine.xml", ["longevity"]),
  rss("fightaging", "Fight Aging!", "https://www.fightaging.org/feed/", ["longevity"]),
  rss("lifespan", "Lifespan.io", "https://lifespan.io/feed/", ["longevity"]),
  rss("nature-aging", "Nature Aging", "https://www.nature.com/nataging.rss", ["longevity"]),
  {
    id: "gn-longevity", kind: "search", name: "Google News · longevity research", query: "longevity OR \"aging research\" study",
    edition: "en-US", topics: ["longevity"], enabled: true, updatedAt: 0,
  },
];

export const DEFAULT_KEEP_DAYS = 10;

export function seedFeedSettings(): FeedSettings {
  return { v: 1, sources: structuredClone(SEED_SOURCES), topics: structuredClone(SEED_TOPICS), keepDays: DEFAULT_KEEP_DAYS, prefsAt: 0 };
}

// ── reading the files (anything missing or broken falls back, so an older or hand-edited copy still loads) ──

const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const obj = <T extends object>(v: unknown): T => (v && typeof v === "object" && !Array.isArray(v) ? (v as T) : ({} as T));
const json = (text: string | null | undefined): unknown => { if (!text) return undefined; try { return JSON.parse(text); } catch { return undefined; } };

export function normalizeSettings(raw: unknown): FeedSettings {
  const seed = seedFeedSettings();
  if (!raw || typeof raw !== "object") return seed;
  const x = raw as Partial<FeedSettings>;
  return {
    v: 1,
    sources: Array.isArray(x.sources) ? x.sources : seed.sources,
    topics: Array.isArray(x.topics) ? x.topics : seed.topics,
    keepDays: typeof x.keepDays === "number" && x.keepDays >= 1 ? Math.round(x.keepDays) : DEFAULT_KEEP_DAYS,
    prefsAt: typeof x.prefsAt === "number" ? x.prefsAt : 0,
  };
}
export const parseFeedSettings = (text: string | null | undefined) => normalizeSettings(json(text));

export function parseMarks(text: string | null | undefined): FeedMarks {
  const x = obj<Record<string, unknown>>(json(text));
  const out: FeedMarks = {};
  for (const [id, m] of Object.entries(x)) {
    if (!m || typeof m !== "object") continue;
    const k = m as Partial<Mark>;
    if (k.s !== "kept" && k.s !== "dismissed") continue; // a 👍 / 👎 alone, from before 2026-12-23
    out[id] = {
      s: k.s,
      ...(typeof k.path === "string" ? { path: k.path } : {}),
      at: typeof k.at === "number" ? k.at : 0,
    };
  }
  return out;
}

export function normalizeFeed(raw: unknown): FeedFile {
  const x = obj<Partial<FeedFile>>(raw);
  return {
    v: 1, updatedAt: x.updatedAt ?? 0,
    entries: arr(x.entries), health: obj(x.health), runs: arr(x.runs),
  };
}
export const parseFeed = (text: string | null | undefined) => normalizeFeed(json(text));

export function normalizeState(raw: unknown): CollectorState {
  const x = obj<Partial<CollectorState>>(raw);
  return { v: 1, seen: obj(x.seen), resolved: obj(x.resolved) };
}

// ── writing them: one item a line, so a three-way merge (and a person reading a diff) sees item by item ──

const line = (v: unknown) => JSON.stringify(v);
const list = (xs: unknown[]) => (xs.length ? `[\n${xs.map(line).join(",\n")}\n]` : "[]");

export function serializeSettings(s: FeedSettings): string {
  const byId = <T extends { id: string }>(xs: T[]) => [...xs].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return `{\n"v": 1,\n"keepDays": ${s.keepDays},\n"prefsAt": ${s.prefsAt},\n"topics": ${list(byId(s.topics))},\n"sources": ${list(byId(s.sources))}\n}\n`;
}

/** Marks a line each, oldest first; ones older than `keepMs` (default 60 days) are dropped: their entries are long gone. */
export function serializeMarks(m: FeedMarks, now = Date.now(), keepMs = 60 * 86_400_000): string {
  const rows = Object.entries(m).filter(([, x]) => x.at >= now - keepMs).sort((a, b) => a[1].at - b[1].at || (a[0] < b[0] ? -1 : 1));
  return rows.length ? `{\n${rows.map(([id, x]) => `${line(id)}: ${line(x)}`).join(",\n")}\n}\n` : "{}\n";
}

// ── merging two devices' copies (the sync calls these instead of a line merge) ──

function mergeItems<T extends { id: string; updatedAt: number }>(a: T[], b: T[]): T[] {
  const out = new Map<string, T>();
  for (const x of a) out.set(x.id, x);
  for (const y of b) { const x = out.get(y.id); if (!x || (y.updatedAt || 0) > (x.updatedAt || 0)) out.set(y.id, y); }
  return [...out.values()];
}

/** Sources and topics item by item (the newer `updatedAt` wins, deletes too); days to keep from the copy that
    changed them last. `base` isn't needed: every item carries its own time. */
export function mergeFeedSettings(_base: string, mine: string, theirs: string): string {
  const a = parseFeedSettings(mine), b = parseFeedSettings(theirs);
  const prefs = b.prefsAt > a.prefsAt ? b : a;
  return serializeSettings({ v: 1, sources: mergeItems(a.sources, b.sources), topics: mergeItems(a.topics, b.topics), keepDays: prefs.keepDays, prefsAt: prefs.prefsAt });
}

/** Entry by entry: the mark changed last wins. */
export function mergeFeedMarks(_base: string, mine: string, theirs: string, now = Date.now()): string {
  const a = parseMarks(mine), b = parseMarks(theirs);
  const out: FeedMarks = { ...a };
  for (const [id, y] of Object.entries(b)) { const x = out[id]; if (!x || y.at > x.at) out[id] = y; }
  return serializeMarks(out, now);
}

// ── the review queue ────────────────────────────────────────────

/** Entries still waiting for a decision (not kept or dismissed), newest first. */
export const waitingEntries = (feed: FeedFile, marks: FeedMarks) =>
  feed.entries.filter((e) => !marks[e.id]?.s).sort((a, b) => b.publishedAt - a.publishedAt);

// ── entries from headlines, without Claude (PLAN.md §21) ────────

/** An entry is under a feed topic when one of its sources covers it. */
export const entryInTopic = (e: Entry, t: Topic) => e.topics.some((x) => x.topic === t.id);

const STOP = new Set(["the", "and", "for", "with", "from", "that", "this", "into", "over", "after", "says", "said", "will", "have", "has", "are", "was", "were", "its", "their", "about", "what", "how", "why", "new", "של", "על", "את", "עם", "לא", "גם", "זה", "כי", "אחרי"]);
/** The words of a headline that say something (lower case, 3+ letters, no common words). */
export function headlineWords(title: string): Set<string> {
  return new Set((title.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((w) => w.length >= 3 && !STOP.has(w)));
}
/** Two headlines that are near-identical (the same story from two feeds, or a re-published item): at least 4
    telling words each, and most of them shared. Not a judge of "the same story" in different words. */
export function sameHeadline(a: string, b: string): boolean {
  const x = headlineWords(a), y = headlineWords(b);
  if (x.size < 4 || y.size < 4) return false;
  let both = 0;
  for (const w of x) if (y.has(w)) both++;
  return both / (x.size + y.size - both) >= 0.6;
}

/** The line under an entry's headline: the feed's own excerpt, cut at a sentence near 280 characters; empty when
    it only repeats the headline. */
export function excerptOf(snippet: string, title: string): string {
  const s = snippet.replace(/\s+/g, " ").trim();
  if (!s || s.toLowerCase() === title.toLowerCase().trim()) return "";
  if (s.length <= 280) return s;
  const cut = cutAt(s, 280);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  return end > 120 ? cut.slice(0, end + 1) : `${cut.replace(/\s+\S*$/, "")}…`;
}

/** Hebrew (or another right-to-left script) in a headline: its language for the entry. */
export const langOf = (text: string) => (/[֐-׿]/.test(text) ? "he" : /[؀-ۿ]/.test(text) ? "ar" : "en");

/** The text a kept entry's saved link starts with: every source, when there are several. */
export const keptNotes = (e: Entry): string =>
  e.sources.length > 1 ? `Covered by: ${e.sources.map((s) => `[${s.sourceName}](${s.url})`).join(" · ")}` : "";
