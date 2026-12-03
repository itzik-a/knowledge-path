/* The feed collector (from Feed Path), run by the vault's Feed workflow (see vault-template/.github/workflows/feed.yml)
   when I tap Run now. It never asks Claude (PLAN.md §21).

   A run reads every enabled source (items from the last 48 hours it hasn't seen, plus any that the reading passes of
   the old automatic runs saved), and turns each new item into a plain entry: its headline, the feed's own excerpt as
   the line under it, the feed topics its source hints. The same article from two feeds is one entry (the same key);
   near-identical headlines are joined, also to entries from the last 48 hours. Then it prunes and writes the `feed`
   branch.

   node feed/run.ts --vault <dir> --request    Run now: a run if a request in .hub/requests/feed-*.json hasn't been
                                                answered yet (else nothing); answers them in feed.json
   node feed/run.ts --vault <dir> --manual     Run workflow by hand: a run
   node feed/run.ts [--vault <dir>] --local    feed/out/ instead of the branch
   node feed/run.ts --dry                      feed/out/, fewer items a source (for trying the plumbing)
   --scheduled and --read-only (the removed automatic runs) do nothing. */
import { appendFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { excerptOf, langOf, sameHeadline, type Entry, type EntrySource, type RunInfo } from "../shared/feed.ts";
import { readBranch, readFolder, readRequests, readSettings, writeBranch, writeFolder, type Data } from "./files.ts";
import { canonicalUrl, hash, pool } from "./net.ts";
import { readFeed, resolveFeed, sourceInput, type RawItem } from "./sources.ts";

const argv = process.argv.slice(2);
const args = new Set(argv);
const VAULT = argv.includes("--vault") ? argv[argv.indexOf("--vault") + 1] : undefined;
const DRY = args.has("--dry");
/** feed/out/ instead of the branch: --local, or --dry without a vault */
const LOCAL = args.has("--local") || (DRY && !VAULT);
const OUT = fileURLToPath(new URL("./out/", import.meta.url));

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** items published before this are ignored */
const WINDOW = 48 * HOUR;
/** a source's first run only looks back this far, and takes fewer items, so adding one doesn't flood the feed */
const FIRST_WINDOW = 24 * HOUR;
const PER_SOURCE = DRY ? 4 : 40;
const PER_SOURCE_FIRST = DRY ? 4 : 15;

const now = Date.now();
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

type Plan = { kind: NonNullable<RunInfo["kind"]>; requests: string[] } | { skip: string };

function plan(data: Data): Plan {
  if (args.has("--scheduled") || args.has("--read-only")) return { skip: "Automatic runs were removed (PLAN.md §21): the feed runs on Run now." };
  if (args.has("--request")) {
    const waiting = readRequests(VAULT!).filter((id) => !data.feed.requests[id]);
    return waiting.length ? { kind: "request", requests: waiting } : { skip: "No Run now request waiting." };
  }
  return { kind: "manual", requests: [] };
}

async function summary(path: string, line: string, errors: string[]) {
  console.log(line);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const errs = errors.length ? `\n\n**Errors**\n\n${errors.map((e) => `- ${e}`).join("\n")}` : "";
    await appendFile(process.env.GITHUB_STEP_SUMMARY, `### ${path}\n\n${line}${errs}\n`);
  }
}

async function main() {
  if (!LOCAL && !VAULT) throw new Error("--vault <dir> is needed (or --local / --dry)");
  const data = LOCAL ? readFolder(OUT) : readBranch(VAULT!);
  const save = (message: string) => (LOCAL ? writeFolder(OUT, data) : writeBranch(VAULT!, data, message));
  const { feed } = data;
  const p = plan(data);
  if ("skip" in p) { console.log(p.skip); return; }
  try {
    await run(p.kind, data);
    const added = feed.runs[0]?.at === now ? feed.runs[0].added : 0;
    for (const id of p.requests) feed.requests[id] = { at: now, added };
  } catch (e) {
    for (const id of p.requests) feed.requests[id] = { at: now, added: 0, error: msg(e) };
    if (p.requests.length) { pruneRequests(data); save(`Feed: run failed`); }
    throw e;
  }
  pruneRequests(data);
  save(`Feed: ${feed.runs[0]?.added ?? 0} new`);
}

const pruneRequests = ({ feed }: Data) => { for (const [id, r] of Object.entries(feed.requests)) if (r.at < now - 7 * DAY) delete feed.requests[id]; };

const basisOf = (it: RawItem): EntrySource["basis"] =>
  it.kind === "headline" || !it.snippet ? "headline" : it.kind === "video" ? "description" : it.fullText ? "full" : "excerpt";
const toSource = (it: RawItem): EntrySource =>
  ({ url: it.url, title: it.title, sourceId: it.sourceId, sourceName: it.sourceName, kind: it.kind, publishedAt: it.publishedAt, basis: basisOf(it) });

async function run(kind: NonNullable<RunInfo["kind"]>, { feed, state }: Data) {
  const settings = readSettings(VAULT);
  const errors: string[] = [];
  const waiting = new Map(state.pending.filter((x) => !state.seen[x.key] && x.publishedAt >= now - WINDOW).map((x) => [x.key, x as RawItem]));
  const sources = settings.sources.filter((s) => s.enabled && !s.deletedAt);
  const topicIds = new Set(settings.topics.filter((t) => t.enabled && !t.deletedAt).map((t) => t.id));
  console.log(`Run (${kind}) · ${sources.length} sources · ${waiting.size} items saved earlier`);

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
      console.log(`  ${s.name}: ${items.length} in feed, ${news.length} new`);
    } catch (e) {
      feed.health[s.id] = { ...prev, lastRun: now, ok: false, items: prev?.items ?? 0, newItems: 0, error: msg(e) };
      errors.push(`${s.name}: ${msg(e)}`);
      console.log(`  ${s.name}: ERROR ${msg(e)}`);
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
  await summary("Feed run", `Added ${added.length} · joined ${merged} to earlier stories · ${errors.length} errors · ${feed.entries.length} entries (${kb} KB) · ${Math.round(runInfo.ms / 1000)} s`, errors);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
