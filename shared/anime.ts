/* The anime list: one note, `Anime.md` at the top of the vault, three sections of one line per show, so it reads
   (and can be edited) the same in Obsidian:

     ## Watching
     - [Frieren: Beyond Journey's End](https://anilist.co/anime/154587) · 14/28
     - [Dandadan](https://anilist.co/anime/171018) · 3/12 — the dub is better

     ## Want to watch
     - [Vinland Saga](https://anilist.co/anime/101348)
     - Mushishi

     ## Watched
     - [Cowboy Bebop](https://anilist.co/anime/1) · 26/26 · ★ 9 · 2026-11-20

   A line: the title (a link to its AniList page when known: that's how a show is found there; a [[note]] or plain text
   otherwise), then `·`-separated parts in any order: `14/28` episodes watched (`14/?` without a total), `★ 9` my rating
   out of 10, `2026-11-20` the day I finished it, anything else kept as it is; after ` — ` my note. Watched is newest
   first. Other headings and text are kept as they are. The cover, synopsis and airing schedule come from AniList and
   are never written here. No DOM or Node APIs. */

export const ANIME_PATH = "Anime.md";

export type AnimeStatus = "watching" | "want" | "watched";
export const ANIME_SECTIONS: { id: AnimeStatus; heading: string }[] = [
  { id: "watching", heading: "Watching" },
  { id: "want", heading: "Want to watch" },
  { id: "watched", heading: "Watched" },
];
/** Headings read as each section (AniList's and MAL's names too), compared without case. */
const HEADINGS: Record<string, AnimeStatus> = {
  watching: "watching", "currently watching": "watching", current: "watching",
  "want to watch": "want", "plan to watch": "want", planning: "want", "to watch": "want", want: "want",
  watched: "watched", completed: "watched", finished: "watched", done: "watched",
};
export const sectionOf = (heading: string): AnimeStatus | undefined => HEADINGS[heading.trim().replace(/\s+/g, " ").toLowerCase()];

export interface Show {
  /** the line in the body (0-based) */
  line: number;
  status: AnimeStatus;
  title: string;
  /** how the title is written: a Markdown link, a [[wiki link]], or plain text */
  link: "md" | "wiki" | "plain";
  url?: string;
  /** AniList id, from the link */
  id?: number;
  /** episodes watched; undefined when the line has no progress part */
  watched?: number;
  total?: number;
  rating?: number;
  /** finished, YYYY-MM-DD */
  date?: string;
  note?: string;
  /** parts the app doesn't know, kept as they were */
  extra: string[];
  /** what identifies the show across edits: its AniList id, else its title */
  key: string;
}

export const ANILIST_URL = (id: number) => `https://anilist.co/anime/${id}`;
const idOf = (url?: string) => { const m = url && /anilist\.co\/anime\/(\d+)/.exec(url); return m ? Number(m[1]) : undefined; };
export const showKey = (s: { id?: number; title: string }) => (s.id ? `al:${s.id}` : `t:${s.title.trim().toLowerCase()}`);

const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const ITEM = /^[-*+]\s+(?:\[[ xX]\]\s+)?(.*\S)\s*$/;
const MD_LINK = /^\[((?:[^\]\\]|\\.)+)\]\((\S+?)\)/;
const WIKI = /^\[\[([^\]]+)\]\]/;
const PROGRESS = /^(\d+)\s*\/\s*(\d+|\?)$/;
const RATING = /^★\s*(\d+(?:\.\d+)?)$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const NOTE_SEP = " — ";
const PART_SEP = " · ";

/** One list line (without the `- `) as a show; undefined when it's empty. */
export function parseShowText(text: string, status: AnimeStatus, line = 0): Show | undefined {
  let rest = text.trim();
  if (!rest) return undefined;
  let note: string | undefined;
  let title: string, link: Show["link"] = "plain", url: string | undefined;
  const md = MD_LINK.exec(rest), wiki = WIKI.exec(rest);
  if (md) { title = md[1].replace(/\\(.)/g, "$1"); url = md[2]; link = "md"; rest = rest.slice(md[0].length); }
  else if (wiki) { title = wiki[1].split("|").pop()!.trim(); link = "wiki"; rest = rest.slice(wiki[0].length); }
  else {
    // a plain title runs to the first part or the note
    const cut = [rest.indexOf(PART_SEP), rest.indexOf(NOTE_SEP)].filter((i) => i >= 0);
    const at = cut.length ? Math.min(...cut) : rest.length;
    title = rest.slice(0, at).trim();
    rest = rest.slice(at);
  }
  const n = rest.indexOf(NOTE_SEP.trim());
  if (n >= 0) { note = rest.slice(n + 1).trim() || undefined; rest = rest.slice(0, n); }
  const s: Show = { line, status, title, link, url, id: idOf(url), extra: [], key: "" };
  for (const raw of rest.split("·")) {
    const p = raw.trim();
    if (!p) continue;
    let m: RegExpExecArray | null;
    if ((m = PROGRESS.exec(p))) { s.watched = Number(m[1]); s.total = m[2] === "?" ? undefined : Number(m[2]); }
    else if ((m = RATING.exec(p))) s.rating = Number(m[1]);
    else if (DATE.test(p)) s.date = p;
    else s.extra.push(p);
  }
  if (note) s.note = note;
  s.key = showKey(s);
  return s;
}

/** The list line for a show (with its `- `), parts in the app's order. */
export function showLine(s: Omit<Show, "line" | "status" | "key">): string {
  const title = s.title.trim() || "Untitled";
  const head = s.link === "md" && s.url ? `[${title.replace(/([[\]\\])/g, "\\$1")}](${s.url})`
    : s.link === "wiki" ? `[[${title}]]` : title;
  const parts: string[] = [];
  if (s.watched != null) parts.push(`${s.watched}/${s.total ?? "?"}`);
  if (s.rating != null) parts.push(`★ ${s.rating}`);
  if (s.date) parts.push(s.date);
  parts.push(...s.extra);
  return `- ${[head, ...parts].join(PART_SEP)}${s.note ? `${NOTE_SEP}${s.note}` : ""}`;
}

export interface AnimeList {
  shows: Show[];
  /** lines outside the three sections (and stray lines inside them), for showing under the lists */
  other: string;
}

/** Each line's section: undefined outside the three. A `##` heading starts a section (or leaves them, when it's
   another heading), a `#` heading leaves them, deeper headings stay inside. */
function sectionsByLine(lines: string[]): (AnimeStatus | undefined)[] {
  let cur: AnimeStatus | undefined;
  return lines.map((l) => {
    const h = HEADING.exec(l);
    if (h && h[1].length <= 2) cur = h[1].length === 2 ? sectionOf(h[2]) : undefined;
    return cur;
  });
}

export function parseAnime(body: string): AnimeList {
  const lines = body.split("\n");
  const sec = sectionsByLine(lines);
  const shows: Show[] = [];
  const other: string[] = [];
  let inCode = false;
  lines.forEach((l, i) => {
    if (/^\s*(```|~~~)/.test(l)) inCode = !inCode;
    const s = sec[i];
    const h = HEADING.exec(l);
    if (s && !inCode) {
      if (h && h[1].length === 2) return; // the section's own heading
      const m = ITEM.exec(l);
      const show = m ? parseShowText(m[1], s, i) : undefined;
      if (show) { shows.push(show); return; }
      if (!l.trim()) return;
    }
    other.push(l);
  });
  return { shows, other: other.join("\n").replace(/^\n+|\n+$/g, "").replace(/\n{3,}/g, "\n\n") };
}

export const showsIn = (list: AnimeList, status: AnimeStatus) => list.shows.filter((s) => s.status === status);

// ── Writing ───────────────────────────────────────────────────

/** Where a section's heading is, and where its list ends (after its last item; before trailing blank lines). */
function sectionSpan(lines: string[], status: AnimeStatus): { head: number; firstItem: number; end: number } | undefined {
  const sec = sectionsByLine(lines);
  const head = lines.findIndex((l, i) => { const h = HEADING.exec(l); return !!h && h[1].length === 2 && sec[i] === status; });
  if (head < 0) return undefined;
  let next = lines.length;
  for (let i = head + 1; i < lines.length; i++) { const h = HEADING.exec(lines[i]); if (h && h[1].length <= 2) { next = i; break; } }
  let end = next;
  while (end > head + 1 && !lines[end - 1].trim()) end--;
  let firstItem = head + 1;
  while (firstItem < end && !lines[firstItem].trim()) firstItem++;
  return { head, firstItem, end };
}

/** Make sure a section exists, in the order Watching, Want to watch, Watched (before the next of those that exists,
   else at the end). */
function ensureSection(lines: string[], status: AnimeStatus): string[] {
  if (sectionSpan(lines, status)) return lines;
  const order = ANIME_SECTIONS.map((x) => x.id);
  const later = order.slice(order.indexOf(status) + 1).map((x) => sectionSpan(lines, x)?.head).filter((x): x is number => x != null);
  const heading = `## ${ANIME_SECTIONS.find((x) => x.id === status)!.heading}`;
  const out = [...lines];
  if (later.length) {
    out.splice(Math.min(...later), 0, heading, "");
  } else {
    while (out.length && !out[out.length - 1].trim()) out.pop();
    if (out.length) out.push("");
    out.push(heading, "");
  }
  return out;
}

/** Put a line into a section: Watched at the top (newest first), the others at the end; `at` = before that many
   of the section's items. */
function insertInto(lines: string[], status: AnimeStatus, text: string, at?: number): { lines: string[]; line: number } {
  const out = ensureSection(lines, status);
  const span = sectionSpan(out, status)!;
  const items: number[] = [];
  for (let i = span.firstItem; i < span.end; i++) if (ITEM.test(out[i])) items.push(i);
  let pos: number;
  const want = at ?? (status === "watched" ? 0 : items.length);
  // before the item at that place, else after the section's last line (right under the heading when it's empty)
  if (want < items.length) pos = items[Math.max(0, want)];
  else pos = span.end;
  out.splice(pos, 0, text);
  // a blank line between the list and the next heading
  if (pos + 1 < out.length && HEADING.test(out[pos + 1])) out.splice(pos + 1, 0, "");
  return { lines: out, line: pos };
}

export interface NewShow { title: string; id?: number; url?: string; watched?: number; total?: number; rating?: number; date?: string; note?: string }

const fromNew = (n: NewShow): Omit<Show, "line" | "status" | "key"> => {
  const url = n.url ?? (n.id ? ANILIST_URL(n.id) : undefined);
  return { title: n.title, link: url ? "md" : "plain", url, id: n.id ?? idOf(url), watched: n.watched, total: n.total, rating: n.rating, date: n.date, note: n.note, extra: [] };
};

/** Add a show (nothing when one with the same key is already in the list). */
export function addShow(body: string, n: NewShow, status: AnimeStatus): string {
  const s = fromNew(n);
  if (parseAnime(body).shows.some((x) => x.key === showKey(s))) return body;
  return insertInto(body.split("\n"), status, showLine(s)).lines.join("\n");
}

/** Add several at once, each in its section, in the order given (Watched ones as given, newest first). */
export function addShows(body: string, list: { show: NewShow; status: AnimeStatus }[]): string {
  let lines = body.split("\n");
  const have = new Set(parseAnime(body).shows.map((s) => s.key));
  const counts: Partial<Record<AnimeStatus, number>> = {};
  for (const { show, status } of list) {
    const s = fromNew(show);
    const k = showKey(s);
    if (have.has(k)) continue;
    have.add(k);
    // Watched: after the ones added before it in this batch, ahead of what was there
    const pos = status === "watched" ? (counts.watched ?? 0) : undefined;
    lines = insertInto(lines, status, showLine(s), pos).lines;
    counts[status] = (counts[status] ?? 0) + 1;
  }
  return lines.join("\n");
}

export type ShowPatch = Partial<Pick<Show, "title" | "url" | "id" | "watched" | "total" | "rating" | "date" | "note">>;

const patched = (s: Show, p: ShowPatch): Show => {
  const n = { ...s, ...p };
  if ("url" in p || "id" in p) { n.url = p.url ?? (p.id ? ANILIST_URL(p.id) : n.url); n.id = idOf(n.url); n.link = n.url ? "md" : s.link === "md" ? "plain" : s.link; }
  for (const k of Object.keys(p) as (keyof ShowPatch)[]) if (p[k] === undefined) delete n[k];
  if (n.note != null && !n.note.trim()) delete n.note;
  return n;
};

/** The show on a line (checked against its key, so a list changed since isn't edited in the wrong place). */
function showAt(body: string, line: number, key?: string): Show | undefined {
  const s = parseAnime(body).shows.find((x) => x.line === line);
  return s && (!key || s.key === key) ? s : undefined;
}

/** Change a show's parts in place. */
export function updateShow(body: string, line: number, p: ShowPatch, key?: string): string {
  const s = showAt(body, line, key);
  if (!s) return body;
  const lines = body.split("\n");
  const indent = /^\s*/.exec(lines[line])![0];
  lines[line] = indent + showLine(patched(s, p));
  return lines.join("\n");
}

/** Move a show to another section (with changes on the way: the day finished, a rating). */
export function moveShow(body: string, line: number, to: AnimeStatus, p: ShowPatch = {}, key?: string): string {
  const s = showAt(body, line, key);
  if (!s) return body;
  if (s.status === to) return updateShow(body, line, p, key);
  const lines = body.split("\n");
  lines.splice(line, 1);
  return insertInto(lines, to, showLine(patched(s, p))).lines.join("\n");
}

/** Move a show within its section to position `index` among its items. */
export function reorderShow(body: string, line: number, index: number, key?: string): string {
  const s = showAt(body, line, key);
  if (!s) return body;
  const lines = body.split("\n");
  const text = lines[line];
  lines.splice(line, 1);
  return insertInto(lines, s.status, text, Math.max(0, index)).lines.join("\n");
}

export function removeShow(body: string, line: number, key?: string): string {
  if (!showAt(body, line, key)) return body;
  const lines = body.split("\n");
  lines.splice(line, 1);
  return lines.join("\n");
}

/** +1 episode (from 0 when the line has none). */
export const nextEpisode = (s: Show) => Math.min((s.watched ?? 0) + 1, s.total ?? Infinity);

// ── The sync ──────────────────────────────────────────────────

/** Two devices changed the list where a line-by-line merge can't: merge show by show. Each show is mine or theirs,
   whichever changed it; changed on both, the one further along (Watched beats the rest, then more episodes) and
   otherwise mine. Added on either side: kept; removed on one side and unchanged on the other: removed. My text is
   the frame (other lines, order); shows only theirs go into their section. */
export function mergeAnime(base: string, mine: string, theirs: string): string {
  const o = new Map(parseAnime(base).shows.map((s) => [s.key, s]));
  const a = parseAnime(mine).shows, b = new Map(parseAnime(theirs).shows.map((s) => [s.key, s]));
  const lineOf = (s: Show) => showLine(s);
  const rank = (s: Show) => (s.status === "watched" ? 1e6 : 0) + (s.watched ?? 0);
  const pick = (k: string, x?: Show, y?: Show): Show | undefined => {
    const was = o.get(k);
    const same = (p?: Show, q?: Show) => (!p && !q) || (!!p && !!q && p.status === q.status && lineOf(p) === lineOf(q));
    if (same(x, was)) return was && !y ? undefined : y;          // only theirs changed (or removed it)
    if (same(y, was)) return was && !x ? undefined : x;          // only mine changed
    if (!x || !y) return x ?? y;                                  // removed on one side, changed on the other: keep it
    return rank(y) > rank(x) ? y : x;
  };
  let lines = mine.split("\n");
  // shows of mine, from the bottom so line numbers stay right
  for (const s of [...a].sort((p, q) => q.line - p.line)) {
    const r = pick(s.key, s, b.get(s.key));
    if (!r) { lines.splice(s.line, 1); continue; }
    if (r.status === s.status) lines[s.line] = /^\s*/.exec(lines[s.line])![0] + lineOf(r);
    else { lines.splice(s.line, 1); lines = insertInto(lines, r.status, lineOf(r)).lines; }
  }
  const mineKeys = new Set(a.map((s) => s.key));
  for (const s of parseAnime(theirs).shows) {
    if (mineKeys.has(s.key)) continue;
    const r = pick(s.key, undefined, s);
    if (r) lines = insertInto(lines, r.status, lineOf(r)).lines;
  }
  return lines.join("\n");
}

// ── MyAnimeList's export ──────────────────────────────────────

export interface MalEntry { malId: number; title: string; status: string; watched: number; total?: number; score?: number; finished?: string; type?: string }

const tag = (block: string, name: string) => {
  const m = new RegExp(`<${name}>\\s*(?:<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|([\\s\\S]*?))\\s*</${name}>`).exec(block);
  const v = m ? (m[1] ?? m[2] ?? "") : "";
  return v.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, "&").trim();
};

/** The anime in MAL's XML export (`animelist_….xml`). */
export function parseMalXml(xml: string): MalEntry[] {
  const out: MalEntry[] = [];
  for (const m of xml.matchAll(/<anime>([\s\S]*?)<\/anime>/g)) {
    const b = m[1];
    const malId = Number(tag(b, "series_animedb_id"));
    const title = tag(b, "series_title");
    if (!malId || !title) continue;
    const total = Number(tag(b, "series_episodes")) || undefined;
    const score = Number(tag(b, "my_score")) || undefined;
    const fin = tag(b, "my_finish_date");
    out.push({ malId, title, status: tag(b, "my_status"), watched: Number(tag(b, "my_watched_episodes")) || 0, total, score,
      finished: DATE.test(fin) && fin !== "0000-00-00" ? fin : undefined, type: tag(b, "series_type") || undefined });
  }
  return out;
}

/** MAL's and AniList's statuses as one of the three; undefined: left out (dropped, unless asked for). */
export function statusFrom(s: string, dropped = false): AnimeStatus | undefined {
  const k = s.trim().toLowerCase().replace(/[\s_-]+/g, " ");
  if (k === "watching" || k === "current" || k === "repeating" || k === "on hold" || k === "paused" || k === "1" || k === "3") return "watching";
  if (k === "plan to watch" || k === "planning" || k === "6") return "want";
  if (k === "completed" || k === "2") return "watched";
  if (k === "dropped" || k === "4") return dropped ? "watched" : undefined;
  return undefined;
}

/** A show from another list (AniList, MAL), before it's mapped: its status there and what's known. */
export interface ImportItem { status: string; title: string; id?: number; altTitles?: string[]; progress: number; total?: number; score?: number; date?: string }

export interface ImportPlan {
  add: { show: NewShow; status: AnimeStatus }[];
  /** already on the list (same AniList id, or the same title) */
  have: number;
  /** left out: dropped (unless asked for) or an unknown status */
  left: number;
  /** dropped shows in the import, brought in or not */
  dropped: number;
  counts: Record<AnimeStatus, number>;
}

/** What an import adds: the three statuses mapped (`statusFrom`), shows already on the list skipped, the episodes
   watched kept (all of them for a finished show that doesn't say), Watched newest first (undated last). */
export function importPlan(list: AnimeList, items: ImportItem[], dropped = false): ImportPlan {
  const ids = new Set(list.shows.map((s) => s.id).filter(Boolean));
  const titles = new Set(list.shows.map((s) => s.title.trim().toLowerCase()));
  const add: ImportPlan["add"] = [];
  let have = 0, left = 0, drops = 0;
  for (const r of items) {
    if (statusFrom(r.status, true) && !statusFrom(r.status)) drops++;
    const status = statusFrom(r.status, dropped);
    if (!status) { left++; continue; }
    const names = [r.title, ...(r.altTitles ?? [])].map((x) => x.trim().toLowerCase());
    if ((r.id && ids.has(r.id)) || names.some((n) => titles.has(n))) { have++; continue; }
    if (r.id) ids.add(r.id);
    names.forEach((n) => titles.add(n));
    const watched = status === "watched" ? (r.progress || r.total) : status === "watching" ? r.progress : r.progress || undefined;
    add.push({ status, show: { title: r.title, id: r.id, total: r.total, watched, rating: r.score || undefined, date: status === "watched" ? r.date : undefined } });
  }
  const done = add.filter((x) => x.status === "watched").sort((a, b) => (b.show.date ?? "").localeCompare(a.show.date ?? ""));
  const counts = { watching: 0, want: 0, watched: 0 } as Record<AnimeStatus, number>;
  for (const x of add) counts[x.status]++;
  return { add: [...add.filter((x) => x.status !== "watched"), ...done], have, left, dropped: drops, counts };
}
