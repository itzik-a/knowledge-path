/* The anime list's changes, in the note `Anime.md` (shared/anime.ts has the format). Each finds its show by key, so
   a list changed since (another device, an edit as text) is never edited in the wrong place. */
import { useEffect, useMemo } from "react";
import type { AnimeInfo } from "../lib/anilist";
import { addShow, addShows, ANIME_PATH, ANIME_SECTIONS, moveShow, nextEpisode, parseAnime, removeShow, reorderShow, updateShow,
  type AnimeList, type AnimeStatus, type NewShow, type Show, type ShowPatch } from "../../shared/anime.ts";
import { setBody, splitFrontmatter, todayISO } from "../../shared/vault.ts";
import { showToast } from "../lib/toast";
import { readFile, removeFiles, useIndex, writeFile } from "./store";

export const sectionName = (s: AnimeStatus) => ANIME_SECTIONS.find((x) => x.id === s)!.heading;

/** The list as the note has it now. */
export function useAnime(): { list: AnimeList; exists: boolean } {
  const d = useIndex().docs.get(ANIME_PATH);
  const list = useMemo(() => parseAnime(d?.body ?? ""), [d?.body]);
  return { list, exists: !!d };
}

const current = () => { const c = readFile(ANIME_PATH); return c == null ? null : c; };
const find = (key: string) => { const c = current(); return c == null ? undefined : parseAnime(splitFrontmatter(c).body).shows.find((s) => s.key === key); };

/** Change the note's body; with a toast, offer Undo (the note as it was). */
function change(fn: (body: string) => string, toast?: string): boolean {
  const before = current();
  const body = before != null ? splitFrontmatter(before).body : "";
  const next = fn(body);
  if (next === body) return false;
  writeFile(ANIME_PATH, before != null ? setBody(before, next) : next);
  if (toast) showToast(toast, { label: "Undo", run: () => { if (before == null) removeFiles([ANIME_PATH]); else writeFile(ANIME_PATH, before); } });
  return true;
}

export function addAnime(n: NewShow, status: AnimeStatus): boolean {
  const ok = change((b) => addShow(b, n, status), `Added ${n.title} to ${sectionName(status)}`);
  if (!ok) showToast(`${n.title} is already on the list`);
  return ok;
}

/** Many at once (an import): one write, one Undo. */
export const addAnimeMany = (list: { show: NewShow; status: AnimeStatus }[], toast: string) => change((b) => addShows(b, list), toast);

/** Change a show's parts (from its sheet: no toast, each change is small and shows at once). */
export function setAnime(key: string, p: ShowPatch) {
  const s = find(key);
  if (s) change((b) => updateShow(b, s.line, p, key));
}

/** +1 episode; a show I wanted to watch starts. Returns true when that was the last episode. */
export function plusOne(key: string): boolean {
  const s = find(key);
  if (!s) return false;
  const n = nextEpisode(s);
  if (s.status === "want") change((b) => moveShow(b, s.line, "watching", { watched: n }, key), `Started ${s.title}`);
  else change((b) => updateShow(b, s.line, { watched: n }, key), `${s.title}: episode ${n}${s.total ? ` of ${s.total}` : ""}`);
  return !!s.total && n >= s.total && s.status !== "watched";
}

/** Move to another section: starting sets 0 episodes; finishing sets the day and every episode. */
export function moveAnime(key: string, to: AnimeStatus, p: ShowPatch = {}) {
  const s = find(key);
  if (!s || s.status === to) return;
  const extra: ShowPatch = to === "watched" ? { date: s.date ?? todayISO(), ...(s.total ? { watched: s.total } : {}) }
    : to === "watching" ? { watched: s.watched ?? 0, date: undefined } : { date: undefined };
  change((b) => moveShow(b, s.line, to, { ...extra, ...p }, key), `${s.title} moved to ${sectionName(to)}`);
}

export function reorderAnime(key: string, index: number) {
  const s = find(key);
  if (s) change((b) => reorderShow(b, s.line, index, key));
}

export function removeAnime(key: string) {
  const s = find(key);
  if (s) change((b) => removeShow(b, s.line, key), `Removed ${s.title}`);
}

/** AniList's episode count written into lines that count episodes (`3/?` → `3/12`), so Obsidian shows it too. Once per
   show and total per session, and only where it differs. */
const totalled = new Set<string>();
export function useAnimeTotals(list: AnimeList, info: (id?: number) => AnimeInfo | undefined) {
  const todo = list.shows.flatMap((s) => {
    const n = info(s.id)?.episodes;
    return n && s.watched != null && s.total !== n && !totalled.has(`${s.key}:${n}`) ? [{ key: s.key, n }] : [];
  });
  const sig = todo.map((t) => `${t.key}:${t.n}`).join(",");
  useEffect(() => {
    if (!todo.length) return;
    for (const t of todo) totalled.add(`${t.key}:${t.n}`);
    change((b) => {
      let out = b;
      for (const t of todo) { const s = parseAnime(out).shows.find((x) => x.key === t.key); if (s) out = updateShow(out, s.line, { total: t.n }, t.key); }
      return out;
    });
  }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps
}

export type { Show };
