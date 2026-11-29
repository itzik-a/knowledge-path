/* Pieces of the anime list shared by #anime and Home's card: a show's cover, a Watching card with +1. */
import type { Show } from "../../shared/anime.ts";
import { airedOf, whenAiring, type AnimeInfo } from "../lib/anilist";
import { openSheet } from "../lib/sheets";
import { plusOne } from "../state/anime";

/** The cover; until it's known (or for a show typed by hand), its first letter on a tile. */
export function AnimeCover({ show, src, className }: { show: Pick<Show, "title">; src?: string; className?: string }) {
  const cls = `anime-cover${className ? " " + className : ""}`;
  if (src) return <img className={cls} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" />;
  return <span className={`${cls} none`} aria-hidden="true">{[...show.title.trim()][0]?.toUpperCase() ?? "?"}</span>;
}

/** "14 / 28 episodes", "3 episodes", "Not started". */
export function progressText(s: Show) {
  const w = s.watched ?? 0;
  if (s.total) return `${w} / ${s.total}`;
  return w ? `${w} ${w === 1 ? "episode" : "episodes"}` : "Not started";
}

/** +1: on the last episode, asks whether to move it to Watched. */
export function plusOneAndAsk(s: Show) {
  if (plusOne(s.key)) openSheet({ kind: "anime", key: s.key, finish: true });
}

/** Episodes out that I haven't watched (from AniList's schedule). */
export const behindOf = (s: Show, i?: AnimeInfo) => { const a = airedOf(i); return a != null ? Math.max(0, a - (s.watched ?? 0)) : 0; };

/** "2 new episodes" (out, not watched), else "Ep 15 tomorrow 17:30"; nothing for a show not airing. */
export function AiringLine({ s, info }: { s: Show; info?: AnimeInfo }) {
  const behind = behindOf(s, info);
  if (behind && info?.status === "RELEASING") return <span className="anime-next">{behind === 1 ? "1 new episode" : `${behind} new episodes`}</span>;
  if (info?.next && (!behind || info.status !== "FINISHED")) return <span className="anime-next muted">Ep {info.next.episode} {whenAiring(info.next.at)}</span>;
  return null;
}

/** A show I'm watching: cover, title, progress, +1, when the next episode airs. */
export function WatchingCard({ s, info, compact }: { s: Show; info?: AnimeInfo; compact?: boolean }) {
  const cover = info?.cover;
  const extra = <AiringLine s={s} info={info} />;
  const pct = s.total ? Math.min(100, ((s.watched ?? 0) / s.total) * 100) : 0;
  const done = !!s.total && (s.watched ?? 0) >= s.total;
  return (
    <li className={compact ? "anime-row" : "card anime-card"}>
      <button type="button" className="anime-main" onClick={() => openSheet({ kind: "anime", key: s.key })}>
        <AnimeCover show={s} src={cover} />
        <span className="anime-text">
          <span className="anime-title" dir="auto">{s.title}</span>
          <span className="anime-meta">{progressText(s)}</span>
          {s.total ? <span className="progress" aria-hidden="true"><span style={{ width: `${pct}%` }} /></span> : null}
          {extra}
          {!compact && s.note && <span className="muted small clamp1" dir="auto">{s.note}</span>}
        </span>
      </button>
      <button type="button" className={`btn ${done ? "ghost" : "primary"} sm anime-plus`} onClick={() => (done ? openSheet({ kind: "anime", key: s.key, finish: true }) : plusOneAndAsk(s))}
        aria-label={done ? `Finish ${s.title}` : `Watched episode ${(s.watched ?? 0) + 1} of ${s.title}`}>
        {done ? "Done?" : "+1"}
      </button>
    </li>
  );
}
