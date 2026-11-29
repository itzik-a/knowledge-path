/* AniList (graphql.anilist.co): its public API needs no key or account and answers browsers. What it sees: the titles
   searched for, a username to import, and the ids of the shows on the list. Shows' details (cover, synopsis, episodes,
   the airing schedule) are kept per device in IndexedDB (meta `anime`) and never written to the vault; a show still
   airing is fetched again after 12 hours (or once its next episode has aired), others after a week. At most one
   request a second, 50 shows a request: AniList allows 90 a minute. */
import { useEffect, useSyncExternalStore } from "react";
import { getMeta, setMeta } from "../state/db";

export interface AnimeInfo {
  id: number;
  idMal?: number;
  title: { romaji?: string; english?: string; native?: string };
  cover?: string;
  episodes?: number;
  /** minutes an episode */
  duration?: number;
  /** TV, TV_SHORT, MOVIE, OVA, ONA, SPECIAL, MUSIC */
  format?: string;
  /** FINISHED, RELEASING, NOT_YET_RELEASED, CANCELLED, HIATUS */
  status?: string;
  season?: string;
  year?: number;
  genres: string[];
  studio?: string;
  /** AniList's average, out of 100 */
  score?: number;
  description?: string;
  /** the next episode: its number and when (epoch seconds) */
  next?: { episode: number; at: number };
  /** when this device fetched it (epoch ms) */
  fetched: number;
}

const URL = "https://graphql.anilist.co";
const FIELDS = `id idMal title { romaji english native } coverImage { large } episodes duration format status season seasonYear genres
  averageScore description(asHtml: false) studios(isMain: true) { nodes { name } } nextAiringEpisode { episode airingAt }`;

interface RawMedia {
  id: number; idMal?: number | null; title?: { romaji?: string | null; english?: string | null; native?: string | null };
  coverImage?: { large?: string | null }; episodes?: number | null; duration?: number | null; format?: string | null; status?: string | null;
  season?: string | null; seasonYear?: number | null; genres?: (string | null)[] | null; averageScore?: number | null; description?: string | null;
  studios?: { nodes?: { name: string }[] } | null; nextAiringEpisode?: { episode: number; airingAt: number } | null;
}

const opt = <T,>(v: T | null | undefined) => (v == null ? undefined : v);
/** AniList's description has a few HTML tags and entities. */
export function cleanText(s?: string | null): string | undefined {
  if (!s) return undefined;
  const t = s.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&mdash;/g, "—").replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n").trim();
  return t || undefined;
}

function toInfo(m: RawMedia): AnimeInfo {
  return {
    id: m.id, idMal: opt(m.idMal),
    title: { romaji: opt(m.title?.romaji), english: opt(m.title?.english), native: opt(m.title?.native) },
    cover: opt(m.coverImage?.large), episodes: opt(m.episodes), duration: opt(m.duration), format: opt(m.format), status: opt(m.status),
    season: opt(m.season), year: opt(m.seasonYear), genres: (m.genres ?? []).filter((g): g is string => !!g), studio: m.studios?.nodes?.[0]?.name,
    score: opt(m.averageScore), description: cleanText(m.description),
    next: m.nextAiringEpisode ? { episode: m.nextAiringEpisode.episode, at: m.nextAiringEpisode.airingAt } : undefined,
    fetched: Date.now(),
  };
}

// ── Requests, one a second ────────────────────────────────────
let lastAt = 0;
let chain: Promise<unknown> = Promise.resolve();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class AniListError extends Error {}

async function post<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const run = async (): Promise<T> => {
    const gap = lastAt + 1000 - Date.now();
    if (gap > 0) await wait(gap);
    lastAt = Date.now();
    let res: Response;
    try {
      res = await fetch(URL, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ query, variables }) });
    } catch { throw new AniListError("Couldn't reach AniList (offline?)"); }
    if (res.status === 429) {
      const after = Number(res.headers.get("Retry-After")) || 30;
      throw new AniListError(`AniList is busy: try again in ${after} s`);
    }
    const j = await res.json().catch(() => null) as { data?: T; errors?: { message: string; status?: number }[] } | null;
    if (j?.errors?.length) {
      if (j.errors.some((e) => e.status === 404)) throw new AniListError("Not found on AniList");
      throw new AniListError(j.errors[0].message);
    }
    if (!res.ok || !j?.data) throw new AniListError(`AniList answered ${res.status}`);
    return j.data;
  };
  const p = chain.then(run, run);
  chain = p.catch(() => undefined);
  return p;
}

// ── The cache ─────────────────────────────────────────────────
const cache = new Map<number, AnimeInfo>();
let version = 0;
const subs = new Set<() => void>();
let loaded: Promise<void> | null = null;
let saveT: ReturnType<typeof setTimeout> | undefined;

function load() {
  loaded ??= getMeta<AnimeInfo[]>("anime").then((list) => {
    for (const i of list ?? []) if (!cache.has(i.id)) cache.set(i.id, i);
    bump();
  }).catch(() => undefined);
  return loaded;
}
function bump() { version++; subs.forEach((f) => f()); }
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(() => void setMeta("anime", [...cache.values()]).catch(() => undefined), 500);
}
function remember(list: AnimeInfo[]) {
  for (const i of list) cache.set(i.id, i);
  if (list.length) { bump(); save(); }
}

const HOUR = 3600_000;
/** Due for a fresh copy: still airing after 12 hours (or past its next episode), the rest after a week. */
export function isStale(i: AnimeInfo, now = Date.now()) {
  const age = now - i.fetched;
  if (i.next && i.next.at * 1000 < now && i.fetched < i.next.at * 1000) return true;
  return age > (i.status === "RELEASING" || i.status === "NOT_YET_RELEASED" ? 12 * HOUR : 7 * 24 * HOUR);
}

const pending = new Set<number>();
const failedAt = new Map<number, number>();
let flushT: ReturnType<typeof setTimeout> | undefined;

async function flush() {
  const ids = [...pending];
  pending.clear();
  for (let i = 0; i < ids.length; i += 50) {
    const part = ids.slice(i, i + 50);
    try {
      const d = await post<{ Page: { media: RawMedia[] } }>(`query ($ids: [Int]) { Page(perPage: 50) { media(id_in: $ids, type: ANIME) { ${FIELDS} } } }`, { ids: part });
      remember(d.Page.media.map(toInfo));
    } catch {
      const t = Date.now();
      for (const id of part) failedAt.set(id, t);
    }
  }
}

/** Fetch what's missing or stale (in the background, batched; a failure waits 5 minutes before trying again). */
export async function ensureInfo(ids: number[]) {
  await load();
  const now = Date.now();
  for (const id of ids) {
    const i = cache.get(id);
    if ((i && !isStale(i, now)) || now - (failedAt.get(id) ?? 0) < 5 * 60_000) continue;
    pending.add(id);
  }
  if (!pending.size) return;
  clearTimeout(flushT);
  flushT = setTimeout(() => void flush(), 60);
}

export const infoOf = (id?: number) => (id ? cache.get(id) : undefined);

/** The details of these shows, as far as known; fetches the rest. Re-renders when they arrive. */
export function useAnimeInfo(ids: (number | undefined)[]): (id?: number) => AnimeInfo | undefined {
  useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => version);
  const list = ids.filter((x): x is number => !!x);
  const sig = list.join(",");
  useEffect(() => { void ensureInfo(list); }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps
  return infoOf;
}

// ── Searches and lists ────────────────────────────────────────

export async function searchAnime(q: string): Promise<AnimeInfo[]> {
  const d = await post<{ Page: { media: RawMedia[] } }>(
    `query ($q: String) { Page(perPage: 10) { media(search: $q, type: ANIME, sort: SEARCH_MATCH) { ${FIELDS} } } }`, { q });
  const list = d.Page.media.map(toInfo);
  remember(list);
  return list;
}

/** AniList ids for MAL ids (50 at a time). */
export async function byMalIds(ids: number[]): Promise<Map<number, AnimeInfo>> {
  const out = new Map<number, AnimeInfo>();
  for (let i = 0; i < ids.length; i += 50) {
    const d = await post<{ Page: { media: RawMedia[] } }>(`query ($ids: [Int]) { Page(perPage: 50) { media(idMal_in: $ids, type: ANIME) { ${FIELDS} } } }`, { ids: ids.slice(i, i + 50) });
    const list = d.Page.media.map(toInfo);
    remember(list);
    for (const x of list) if (x.idMal) out.set(x.idMal, x);
  }
  return out;
}

export interface ListEntry { status: string; progress: number; score?: number; completed?: string; info: AnimeInfo }

/** A user's public anime list. */
export async function userList(userName: string): Promise<ListEntry[]> {
  const d = await post<{ MediaListCollection: { lists: { entries: { status: string; progress?: number | null; score?: number | null; completedAt?: { year?: number | null; month?: number | null; day?: number | null } | null; media: RawMedia }[] }[] } }>(
    `query ($u: String) { MediaListCollection(userName: $u, type: ANIME) { lists { entries { status progress score(format: POINT_10) completedAt { year month day } media { ${FIELDS} } } } } }`,
    { u: userName });
  const out: ListEntry[] = [];
  const seen = new Set<number>();
  for (const l of d.MediaListCollection.lists) for (const e of l.entries) {
    if (seen.has(e.media.id)) continue; // custom lists repeat entries
    seen.add(e.media.id);
    const c = e.completedAt;
    const completed = c?.year && c.month && c.day ? `${c.year}-${String(c.month).padStart(2, "0")}-${String(c.day).padStart(2, "0")}` : undefined;
    out.push({ status: e.status, progress: e.progress ?? 0, score: e.score || undefined, completed, info: toInfo(e.media) });
  }
  remember(out.map((e) => e.info));
  return out;
}

// ── Showing it ────────────────────────────────────────────────

export type TitlePref = "english" | "romaji" | "native";
const PREF = "knowledgePath.animeTitles";
export const titlePref = (): TitlePref => { try { const v = JSON.parse(localStorage.getItem(PREF) ?? '"english"'); return v === "romaji" || v === "native" ? v : "english"; } catch { return "english"; } };
export const TITLE_PREF_KEY = PREF;

/** The title to write for a show: English when it has one (or as chosen), else romaji. */
export function titleOf(i: AnimeInfo, pref: TitlePref = titlePref()) {
  const t = i.title;
  return (pref === "english" ? t.english ?? t.romaji : pref === "native" ? t.native ?? t.romaji : t.romaji ?? t.english) ?? t.native ?? `AniList ${i.id}`;
}

const FORMAT: Record<string, string> = { TV: "TV", TV_SHORT: "TV short", MOVIE: "Movie", SPECIAL: "Special", OVA: "OVA", ONA: "ONA", MUSIC: "Music" };
const SEASON: Record<string, string> = { WINTER: "Winter", SPRING: "Spring", SUMMER: "Summer", FALL: "Fall" };
/** "TV · Fall 2023 · 28 episodes" */
export function infoLine(i: AnimeInfo, opts: { studio?: boolean } = {}) {
  return [
    i.format ? FORMAT[i.format] ?? i.format : "",
    i.season && i.year ? `${SEASON[i.season] ?? i.season} ${i.year}` : i.year ? String(i.year) : "",
    i.episodes ? (i.format === "MOVIE" && i.episodes === 1 ? (i.duration ? `${i.duration} min` : "") : `${i.episodes} ${i.episodes === 1 ? "episode" : "episodes"}${i.duration ? ` × ${i.duration} min` : ""}`) : "",
    opts.studio && i.studio ? i.studio : "",
    i.status === "RELEASING" ? "Airing" : i.status === "NOT_YET_RELEASED" ? "Not yet aired" : "",
  ].filter(Boolean).join(" · ");
}

/** Episodes out so far: the one before the next to air, or all of a finished show. */
export function airedOf(i?: AnimeInfo): number | undefined {
  if (!i) return undefined;
  if (i.next) return i.next.episode - 1;
  return i.status === "FINISHED" ? i.episodes : undefined;
}

/** "today 17:30", "tomorrow", "in 3 days", "Mon 2 Dec" */
export function whenAiring(at: number, now = Date.now()): string {
  const d = new Date(at * 1000), t = new Date(now);
  const day = (x: Date) => Math.floor((x.getTime() - x.getTimezoneOffset() * 60_000) / 864e5);
  const n = day(d) - day(t);
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (n <= 0) return at * 1000 - now < 3600_000 ? `in ${Math.max(1, Math.round((at * 1000 - now) / 60_000))} min` : `today ${time}`;
  if (n === 1) return `tomorrow ${time}`;
  if (n < 7) return `in ${n} days`;
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}
