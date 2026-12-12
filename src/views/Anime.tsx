/* #anime: the anime list (Anime.md), in three tabs: Watching (+1 an episode), Want to watch (covers in my order,
   dragged by their handle), Watched (by date or rating). The note can be edited as text too. */
import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { ANIME_PATH, showsIn, type AnimeStatus, type Show } from "../../shared/anime.ts";
import { AnimeCover, WatchingCard } from "../components/anime";
import { IconGrip, IconMore, IconPlus } from "../components/Icons";
import { Markdown } from "../components/Markdown";
import { NoteBody } from "../components/NoteBody";
import { Menu, Seg, useLocalState } from "../components/ui";
import { medDate } from "../lib/dates";
import { openSheet } from "../lib/sheets";
import { reorderAnime, useAnime, useAnimeTotals } from "../state/anime";
import { useAnimeInfo, type AnimeInfo } from "../lib/anilist";
import { useIndex } from "../state/store";

const TABS: { id: AnimeStatus; label: string; short?: string; href: string }[] = [
  { id: "watching", label: "Watching", href: "#anime" },
  { id: "want", label: "Want to watch", short: "To watch", href: "#anime/want" },
  { id: "watched", label: "Watched", href: "#anime/watched" },
];

export function Anime({ sub }: { sub?: string }) {
  const tab: AnimeStatus = sub === "want" ? "want" : sub === "watched" ? "watched" : "watching";
  const { list, exists } = useAnime();
  const d = useIndex().docs.get(ANIME_PATH);
  const [editing, setEditing] = useState(false);
  const count = (s: AnimeStatus) => showsIn(list, s).length;
  const shows = showsIn(list, tab);
  const info = useAnimeInfo(list.shows.map((s) => s.id));
  useAnimeTotals(list, info);

  return (
    <>
      <div className="page-head row-head">
        <div>
          <h1 className="display">Anime</h1>
          <p className="muted">{list.shows.length ? `${count("watching")} watching · ${count("want")} to watch · ${count("watched")} watched` : "Nothing on the list yet"}</p>
        </div>
        <div className="head-actions">
          <button type="button" className="icon-btn subtle" title="Add a show" aria-label="Add a show" onClick={() => openSheet({ kind: "animeAdd", status: tab })}><IconPlus /></button>
          <Menu label="More" icon={<IconMore />} items={[
            exists && { label: editing ? "Done editing" : "Edit as text", run: () => setEditing((x) => !x) },
            { label: "Import from AniList or MAL", run: () => openSheet({ kind: "animeImport" }) },
          ]} />
        </div>
      </div>

      <Seg<AnimeStatus> label="Section" className="full anime-tabs" value={tab} onChange={(id) => location.replace(TABS.find((t) => t.id === id)!.href)}
        options={TABS.map((t) => ({ id: t.id, label: <>{t.short ? <><span className="lbl-long">{t.label}</span><span className="lbl-short">{t.short}</span></> : t.label}{count(t.id) ? <span className="seg-count"> {count(t.id)}</span> : null}</> }))} />

      {editing && d ? (
        <section className="card">
          <p className="muted small">The list is the note <code>{ANIME_PATH}</code>: a line per show under <code>## Watching</code>, <code>## Want to watch</code> and <code>## Watched</code>, like <code>- Title · 3/12 · ★ 8 · 2026-11-29 — a note</code>.</p>
          <NoteBody path={ANIME_PATH} body={d.body} autoFocus />
        </section>
      ) : tab === "watching" ? <WatchingList shows={shows} info={info} />
        : tab === "want" ? <WantGrid shows={shows} info={info} />
        : <WatchedList shows={shows} info={info} />}

      {!editing && list.other && (
        <section className="card">
          <h2 className="eyebrow">Also in the note</h2>
          <Markdown body={list.other} from={ANIME_PATH} />
        </section>
      )}
    </>
  );
}

function Empty({ children, status }: { children: React.ReactNode; status: AnimeStatus }) {
  const { list } = useAnime();
  return (
    <section className="card empty">
      <p className="muted">{children}</p>
      <div className="btn-row">
        <button type="button" className="btn primary sm" onClick={() => openSheet({ kind: "animeAdd", status })}><IconPlus /> Add a show</button>
        {!list.shows.length && <button type="button" className="btn ghost sm" onClick={() => openSheet({ kind: "animeImport" })}>Import from AniList or MAL</button>}
      </div>
    </section>
  );
}

type Info = (id?: number) => AnimeInfo | undefined;

function WatchingList({ shows, info }: { shows: Show[]; info: Info }) {
  if (!shows.length) return <Empty status="watching">Nothing on the go. Start something from Want to watch, or add a show.</Empty>;
  return <ul className="anime-watching">{shows.map((s) => <WatchingCard key={s.key} s={s} info={info(s.id)} />)}</ul>;
}

/** Covers in my order; the handle drags one onto another's place (arrow keys on a focused handle move it by one). */
function WantGrid({ shows, info }: { shows: Show[]; info: Info }) {
  const tiles = useRef(new Map<string, HTMLElement>());
  const [drag, setDrag] = useState<{ key: string; x0: number; y0: number; dx: number; dy: number; over: number | null } | null>(null);
  if (!shows.length) return <Empty status="want">Shows you'd like to see go here. The first ones are next.</Empty>;
  const from = (key: string) => shows.findIndex((s) => s.key === key);
  const onDown = (e: PointerEvent<HTMLButtonElement>, key: string) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    document.documentElement.classList.add("dragging");
    setDrag({ key, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, over: null });
  };
  const onMove = (e: PointerEvent<HTMLButtonElement>) => {
    if (!drag) return;
    let over: number | null = null;
    shows.forEach((s, i) => {
      if (s.key === drag.key) return;
      const r = tiles.current.get(s.key)?.getBoundingClientRect();
      if (r && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) over = i;
    });
    setDrag({ ...drag, dx: e.clientX - drag.x0, dy: e.clientY - drag.y0, over });
  };
  const onUp = () => {
    document.documentElement.classList.remove("dragging");
    if (drag?.over != null && drag.over !== from(drag.key)) reorderAnime(drag.key, drag.over);
    setDrag(null);
  };
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, key: string) => {
    const by = e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : 0;
    const i = from(key), j = i + by;
    if (!by || j < 0 || j >= shows.length) return;
    e.preventDefault();
    reorderAnime(key, j);
  };
  return (
    <ul className={`anime-grid${drag ? " dragging" : ""}`}>
      {shows.map((s, i) => {
        const me = drag?.key === s.key;
        return (
          <li key={s.key} ref={(el) => { if (el) tiles.current.set(s.key, el); else tiles.current.delete(s.key); }}
            className={`anime-tile${me ? " lifted" : ""}${drag?.over === i ? " over" : ""}`}
            style={me ? { transform: `translate(${drag.dx}px, ${drag.dy}px)` } : undefined}>
            <button type="button" className="anime-open" onClick={() => openSheet({ kind: "anime", key: s.key })}>
              <AnimeCover show={s} src={info(s.id)?.cover} />
              <span className="anime-title" dir="auto">{s.title}</span>
            </button>
            {shows.length > 1 && (
              <button type="button" className="icon-btn grip" aria-label={`Move ${s.title} (drag, or use the arrow keys)`}
                onPointerDown={(e) => onDown(e, s.key)} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onKeyDown={(e) => onKey(e, s.key)}>
                <IconGrip width={18} height={18} />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

type WatchedSort = "date" | "rating";

function WatchedList({ shows, info }: { shows: Show[]; info: Info }) {
  const [sort, setSort] = useLocalState<WatchedSort>("knowledgePath.anime.sort", "date");
  const sorted = useMemo(() => sort === "rating"
    ? [...shows].sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1) || (b.date ?? "").localeCompare(a.date ?? ""))
    : shows, [shows, sort]);
  if (!shows.length) return <Empty status="watched">What you've finished goes here, with your rating and when.</Empty>;
  return (
    <>
      <Seg<WatchedSort> label="Sort" value={sort} onChange={setSort} options={[{ id: "date", label: "Latest" }, { id: "rating", label: "Rating" }]} />
      <ul className="card item-list anime-rows">
        {sorted.map((s) => (
          <li key={s.key}>
            <button type="button" className="item-row picking" onClick={() => openSheet({ kind: "anime", key: s.key })}>
              <AnimeCover show={s} src={info(s.id)?.cover} />
              <span className="grow anime-text">
                <span className="anime-title" dir="auto">{s.title}</span>
                <span className="anime-meta">{[s.rating != null ? `★ ${s.rating}` : "", s.date ? medDate(s.date) : "", s.total ? `${s.total} ep` : ""].filter(Boolean).join(" · ")}</span>
                {s.note && <span className="muted small clamp1" dir="auto">{s.note}</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
