/* One feed run (see run.ts), shared by the vault's Feed workflow (run.ts) and the app (src/jobs/feed.ts, on the device,
   fetching through the sync service; PLAN.md §43, milestone 177). No Node, no DOM. */
import { excerptOf, langOf, sameHeadline, type CollectorState, type Entry, type EntrySource, type FeedFile, type FeedSettings, type RunInfo } from "../shared/feed.ts";
import { canonicalUrl, hash, pool } from "./net.ts";
import { readFeed, resolveFeed, sourceInput, type RawItem } from "./sources.ts";

export interface Data { feed: FeedFile; state: CollectorState }

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** items published before this are ignored */
const WINDOW = 48 * HOUR;
/** a source's first run only looks back this far, and takes fewer items, so adding one doesn't flood the feed */
const FIRST_WINDOW = 24 * HOUR;
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

const basisOf = (it: RawItem): EntrySource["basis"] =>
  it.kind === "headline" || !it.snippet ? "headline" : it.kind === "video" ? "description" : it.fullText ? "full" : "excerpt";
const toSource = (it: RawItem): EntrySource =>
  ({ url: it.url, title: it.title, sourceId: it.sourceId, sourceName: it.sourceName, kind: it.kind, publishedAt: it.publishedAt, basis: basisOf(it) });

/** One run: reads every enabled source and adds what's new to `data` (changed in place). */
export async function collect(kind: NonNullable<RunInfo["kind"]>, { feed, state }: Data, settings: FeedSettings, opts: { dry?: boolean; log?: (m: string) => void; now?: number } = {}): Promise<{ added: number; errors: string[]; line: string }> {
  const now = opts.now ?? Date.now();
  const DRY = !!opts.dry;
  const PER_SOURCE = DRY ? 4 : 40;
  const PER_SOURCE_FIRST = DRY ? 4 : 15;
  const log = opts.log ?? (() => {});
  const errors: string[] = [];
  const waiting = new Map(state.pending.filter((x) => !state.seen[x.key] && x.publishedAt >= now - WINDOW).map((x) => [x.key, x as RawItem]));
  const sources = settings.sources.filter((s) => s.enabled && !s.deletedAt);
  const topicIds = new Set(settings.topics.filter((t) => t.enabled && !t.deletedAt).map((t) => t.id));
  log(`Run (${kind}) · ${sources.length} sources · ${waiting.size} items saved earlier`);

  // 1. sources
  const fresh: RawItem[] = [];
  await pool(sources, 6, async (s) => {
    const prev = feed.health[s.id];
    try {
      const feedUrl = await resolveFeed(s, state.resolved[s.id]);
      if (s.kind !== "search") state.resolved[s.id] = { input: sourceInput(s), feedUrl };
      const items = await readFeed(s, feedUrl);
      const since = now - (prev ? WINDOW : FIRST_WINDOW);
      const news = items.filter((i) => !state.seen[i.key] && !waiting.has(i.key) && i.publishedAt >= since).slice(0, prev ? PER_SOURCE : PER_SOURCE_FIRST);
      fresh.push(...news);
      feed.health[s.id] = { lastRun: now, ok: true, items: items.length, newItems: news.length, feedUrl };
      log(`  ${s.name}: ${items.length} in feed, ${news.length} new`);
    } catch (e) {
      feed.health[s.id] = { ...prev, lastRun: now, ok: false, items: prev?.items ?? 0, newItems: 0, error: msg(e) };
      errors.push(`${s.name}: ${msg(e)}`);
      log(`  ${s.name}: ERROR ${msg(e)}`);
    }
  });
  const live = new Set(settings.sources.filter((s) => !s.deletedAt).map((s) => s.id));
  for (const id of Object.keys(feed.health)) if (!live.has(id)) delete feed.health[id];

  // The same article can come from two feeds (e.g. NYT U.S. and NYT World): keep one, with both hints.
  const byKey = new Map<string, RawItem>(waiting);
  for (const it of fresh) {
    const had = byKey.get(it.key);
    if (had) had.hints = [...new Set([...had.hints, ...it.hints])];
    else byKey.set(it.key, it);
  }
  const candidates = [...byKey.values()].sort((a, b) => a.publishedAt - b.publishedAt);

  // 2. join near-identical headlines: to an entry from the last 48 hours, else to each other
  const recent = feed.entries.filter((e) => e.publishedAt >= now - WINDOW);
  const known = new Set(recent.flatMap((e) => e.sources.map((s) => canonicalUrl(s.url))));
  const groups: RawItem[][] = [];
  let merged = 0;
  for (const it of candidates) {
    state.seen[it.key] = now;
    if (known.has(canonicalUrl(it.url))) continue;
    const entry = recent.find((e) => sameHeadline(e.title, it.title) || e.sources.some((s) => sameHeadline(s.title, it.title)));
    if (entry) {
      entry.sources.push(toSource(it));
      const topics = new Set(entry.topics.map((t) => t.topic));
      for (const h of it.hints) if (topicIds.has(h) && !topics.has(h)) entry.topics.push({ topic: h, score: 0 });
      entry.updatedAt = now;
      known.add(canonicalUrl(it.url));
      merged++;
      continue;
    }
    const g = groups.find((x) => x.some((y) => sameHeadline(y.title, it.title)));
    if (g) g.push(it); else groups.push([it]);
  }

  // 3. a plain entry per group: articles and videos before bare headlines, then the earliest
  const rank = (i: RawItem) => (i.kind === "headline" ? 2 : 1);
  const added: Entry[] = groups.map((g) => {
    const items = [...g].sort((a, b) => rank(a) - rank(b) || a.publishedAt - b.publishedAt);
    const main = items[0];
    const withText = items.find((i) => excerptOf(i.snippet, i.title));
    const hints = [...new Set(items.flatMap((i) => i.hints))].filter((h) => topicIds.has(h));
    return {
      id: `e_${hash(main.key, 12)}`,
      title: main.title,
      tldr: withText ? excerptOf(withText.snippet, withText.title) : "",
      bullets: [],
      lang: langOf(main.title),
      topics: hints.map((topic) => ({ topic, score: 0 })),
      score: 0,
      plain: true,
      sources: items.map(toSource),
      image: items.find((i) => i.image)?.image,
      publishedAt: Math.min(...items.map((i) => i.publishedAt)),
      createdAt: now,
      updatedAt: now,
    };
  });

  // 4. prune
  const keep = now - Math.max(1, settings.keepDays) * DAY;
  feed.entries = [...added, ...feed.entries.filter((e) => e.createdAt >= keep)].sort((a, b) => b.publishedAt - a.publishedAt);
  feed.filtered = feed.filtered.filter((f) => f.at >= now - 2 * DAY);
  for (const [k, t] of Object.entries(state.seen)) if (t < now - 7 * DAY) delete state.seen[k];
  state.pending = [];
  feed.lastRead = now;
  feed.waiting = 0;

  const runInfo: RunInfo = { at: now, ms: Date.now() - now, candidates: candidates.length, added: added.length, merged, dropped: 0, errors: errors.slice(0, 30), dry: DRY || undefined, kind };
  feed.runs = [runInfo, ...feed.runs].slice(0, 20);
  feed.updatedAt = now;

  const kb = Math.round(JSON.stringify(feed).length / 1024);
  return { added: added.length, errors, line: `Added ${added.length} · joined ${merged} to earlier stories · ${errors.length} errors · ${feed.entries.length} entries (${kb} KB) · ${Math.round(runInfo.ms / 1000)} s` };
}

