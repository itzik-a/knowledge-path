/* The anime list's sheets: a show's sheet (its status, episodes, rating, the day finished, my note, AniList's details;
   from finishing the last episode, the question "move it to Watched?"), and adding a show (searching AniList). */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ANIME_SECTIONS, showKey as keyOf, type AnimeStatus } from "../../shared/anime.ts";
import { resolve } from "../../shared/index.ts";
import { todayISO } from "../../shared/vault.ts";
import { createNote } from "../state/actions";
import { addAnime, moveAnime, removeAnime, setAnime, useAnime } from "../state/anime";
import { useIndex } from "../state/store";
import { docHref, go } from "../lib/route";
import { openSheet } from "../lib/sheets";
import { IconExternal } from "./Icons";
import { Field, Seg, Sheet, Stepper, closeSheet, useLocalState } from "./ui";
import { AiringLine, AnimeCover } from "./anime";
import { infoLine, searchAnime, titleOf, titlePref, TITLE_PREF_KEY, useAnimeInfo, type AnimeInfo, type TitlePref } from "../lib/anilist";

const STATUS_OPTIONS = ANIME_SECTIONS.map((s) => ({ id: s.id, label: s.heading }));

/** The [[note]] a show's note part links to, if any. */
export const noteLinkOf = (note?: string) => (note ? /\[\[([^\]|#]+)/.exec(note)?.[1].trim() : undefined);

export function AnimeSheet({ showKey, finish, onClose }: { showKey: string; finish?: boolean; onClose: () => void }) {
  const ix = useIndex();
  const { list } = useAnime();
  const s = list.shows.find((x) => x.key === showKey);
  const box = useRef<HTMLDivElement>(null);
  const [asking, setAsking] = useState(!!finish);
  const [finding, setFinding] = useState(false);
  const [more, setMore] = useState(false);
  const info = useAnimeInfo([s?.id])(s?.id);
  if (!s) return null;
  const key = s.key;
  const linked = noteLinkOf(s.note);
  const notePath = linked ? resolve(ix, linked, "") : undefined;
  const makeNote = () => {
    const path = createNote({ title: s.title });
    const title = ix.docs.get(path)?.title ?? path.replace(/^.*\//, "").replace(/\.md$/, "");
    setAnime(key, { note: [`[[${title}]]`, s.note].filter(Boolean).join(" ") });
    closeSheet(box.current);
    go(docHref(path));
  };
  // a show typed by hand, matched to AniList: its key becomes the id, so the sheet follows it
  const link = (i: AnimeInfo) => {
    setAnime(key, { id: i.id, ...(i.episodes ? { total: i.episodes } : {}) });
    openSheet({ kind: "anime", key: `al:${i.id}` });
  };

  if (asking) {
    return (
      <Sheet title={`Finished ${s.title}?`} onClose={onClose}>
        <div ref={box} className="form-grid">
          <p className="muted">That was the last episode{s.total ? ` (${s.total})` : ""}.</p>
          <Stepper label="Your rating" value={s.rating ?? 0} min={0} max={10} step={1} onChange={(v) => setAnime(key, { rating: v || undefined })} format={(v) => (v ? `★ ${v}` : "—")} />
          <NoteField key={`n${key}`} value={s.note ?? ""} onSave={(note) => setAnime(key, { note })} />
          <div className="btn-row">
            <button type="button" className="btn primary" onClick={() => { moveAnime(key, "watched", { date: todayISO() }); closeSheet(box.current); }}>Move to Watched</button>
            <button type="button" className="btn ghost" onClick={() => setAsking(false)}>Not yet</button>
          </div>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet title="Show" onClose={onClose}>
      <div ref={box} className="form-grid anime-sheet">
        <div className="anime-sheet-head">
          <AnimeCover show={s} src={info?.cover} />
          <div className="grow">
            <TitleField key={`t${key}`} value={s.title} onSave={(t) => {
              const title = t.trim();
              if (!title) return;
              setAnime(key, { title });
              // a show typed by hand is known by its title: follow it
              const next = keyOf({ id: s.id, title });
              if (next !== key) openSheet({ kind: "anime", key: next });
            }} />
            {info && <span className="muted small">{infoLine(info, { studio: true })}</span>}
            {s.status === "watching" && <AiringLine s={s} info={info} />}
            {s.url ? <a className="link small" href={s.url} target="_blank" rel="noopener">{s.id ? "AniList" : "Link"} <IconExternal /></a>
              : <button type="button" className="link-btn small" onClick={() => setFinding((x) => !x)}>{finding ? "Cancel" : "Find it on AniList"}</button>}
          </div>
        </div>
        {finding && !s.id && <AniListSearch initial={s.title} onPick={link} />}
        <Seg<AnimeStatus> label="Status" className="full" value={s.status} options={STATUS_OPTIONS} onChange={(to) => moveAnime(key, to)} />
        <div className="anime-steppers">
          <Stepper label="Episodes watched" value={s.watched ?? 0} min={0} max={s.total ?? 9999} step={1} onChange={(v) => setAnime(key, { watched: v })} />
          {info?.episodes ? <span className="muted anime-of">of {info.episodes}</span> : (
            <Field label="Of">
              <TotalField key={`e${key}${s.total ?? ""}`} value={s.total} onSave={(total) => setAnime(key, { total, ...(s.watched == null && total ? { watched: 0 } : {}) })} />
            </Field>
          )}
        </div>
        <Stepper label="Your rating" value={s.rating ?? 0} min={0} max={10} step={1} onChange={(v) => setAnime(key, { rating: v || undefined })} format={(v) => (v ? `★ ${v}` : "—")} />
        {s.status === "watched" && (
          <Field label="Finished">
            <input className="text-input" type="date" value={s.date ?? ""} onChange={(e) => setAnime(key, { date: e.target.value || undefined })} />
          </Field>
        )}
        <NoteField key={`n${key}`} value={s.note ?? ""} onSave={(note) => setAnime(key, { note })} />
        {info && (info.genres.length > 0 || info.description || info.score) && (
          <div className="anime-info">
            {(info.genres.length > 0 || info.score) && (
              <div className="anime-genres">
                {info.score ? <span className="tag accent">AniList {info.score}%</span> : null}
                {info.genres.map((g) => <span key={g} className="tag">{g}</span>)}
              </div>
            )}
            {info.description && (
              <>
                <p className={`anime-synopsis${more ? "" : " clamp4"}`} dir="auto">{info.description}</p>
                {info.description.length > 260 && <button type="button" className="link-btn small" onClick={() => setMore((x) => !x)}>{more ? "Less" : "More"}</button>}
              </>
            )}
          </div>
        )}
        <div className="btn-row">
          {notePath ? <a className="btn ghost sm" href={docHref(notePath)} onClick={() => closeSheet(box.current)}>Open the note</a>
            : <button type="button" className="btn ghost sm" onClick={makeNote}>Make a note</button>}
          <button type="button" className="btn ghost sm danger-text" onClick={() => { removeAnime(key); closeSheet(box.current); }}>Remove</button>
        </div>
      </div>
    </Sheet>
  );
}

/** A text field that saves when it loses focus or on Enter. */
function TitleField({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  return <input className="title-input anime-title-input" dir="auto" value={v} aria-label="Title" onChange={(e) => setV(e.target.value)}
    onBlur={() => v !== value && onSave(v)} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />;
}

function NoteField({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  return (
    <Field label="Your note">
      <input className="text-input" dir="auto" value={v} placeholder="A line about it; [[links]] work" onChange={(e) => setV(e.target.value)}
        onBlur={() => v !== value && onSave(v)} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
    </Field>
  );
}

function TotalField({ value, onSave }: { value?: number; onSave: (v: number | undefined) => void }) {
  const [v, setV] = useState(value ? String(value) : "");
  const save = () => { const n = Math.round(Number(v)); const next = v.trim() && n > 0 ? n : undefined; if (next !== value) onSave(next); };
  return <input className="text-input" inputMode="numeric" value={v} placeholder="?" aria-label="Episodes in all" onChange={(e) => setV(e.target.value.replace(/\D/g, ""))}
    onBlur={save} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />;
}

/** Search AniList as you type; a result picked is passed on. `have`: AniList ids already on the list (shown dimmed). */
function AniListSearch({ initial = "", onPick, have, onQuery, autoFocus, pref = titlePref() }: {
  initial?: string; onPick: (i: AnimeInfo) => void; have?: Set<number>; onQuery?: (q: string) => void; autoFocus?: boolean; pref?: TitlePref;
}) {
  const [q, setQ] = useState(initial);
  const [res, setRes] = useState<AnimeInfo[] | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const t = q.trim();
    onQuery?.(t);
    if (t.length < 2) { setRes(null); setErr(""); return; }
    let live = true;
    const h = setTimeout(() => {
      setBusy(true);
      searchAnime(t).then((r) => { if (live) { setRes(r); setErr(""); } })
        .catch((e: Error) => { if (live) setErr(e.message); })
        .finally(() => { if (live) setBusy(false); });
    }, 400);
    return () => { live = false; clearTimeout(h); };
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="form-grid anime-search">
      <input className="text-input" type="search" dir="auto" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search AniList: a title in English, romaji or Japanese"
        aria-label="Search AniList" enterKeyHint="search" {...(autoFocus ? { "data-autofocus": true } : {})} />
      {err ? <p className="muted small">{err}</p>
        : busy && !res ? <p className="muted small">Searching…</p>
        : res && !res.length ? <p className="muted small">Nothing on AniList for “{q.trim()}”.</p> : null}
      {res && res.length > 0 && (
        <ul className="anime-results">
          {res.map((i) => {
            const on = have?.has(i.id);
            const t = titleOf(i, pref);
            return (
              <li key={i.id}>
                <button type="button" className={`anime-result${on ? " have" : ""}`} onClick={() => onPick(i)}>
                  <AnimeCover show={{ title: t }} src={i.cover} />
                  <span className="anime-text">
                    <span className="anime-title" dir="auto">{t}</span>
                    <span className="anime-meta">{[infoLine(i), on ? "On your list" : ""].filter(Boolean).join(" · ")}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Add a show: search AniList, or add the title as typed. */
export function AnimeAddSheet({ status: first, onClose }: { status: AnimeStatus; onClose: () => void }) {
  const { list } = useAnime();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<AnimeStatus>(first);
  const [pref, setPref] = useLocalState<TitlePref>(TITLE_PREF_KEY, "english");
  const box = useRef<HTMLFormElement>(null);
  const have = new Set(list.shows.map((s) => s.id).filter((x): x is number => !!x));
  const start = (total?: number) => (status === "watching" ? { watched: 0 } : status === "watched" ? { date: todayISO(), ...(total ? { watched: total } : {}) } : {});
  const pick = (i: AnimeInfo) => {
    if (have.has(i.id)) { openSheet({ kind: "anime", key: `al:${i.id}` }); return; }
    if (addAnime({ title: titleOf(i, pref), id: i.id, total: i.episodes, ...start(i.episodes) }, status)) closeSheet(box.current);
  };
  const typed = (e?: FormEvent) => {
    e?.preventDefault();
    if (q && addAnime({ title: q, ...start() }, status)) closeSheet(box.current);
  };
  return (
    <Sheet title="Add a show" onClose={onClose}>
      <form ref={box} className="form-grid" onSubmit={typed}>
        <Seg<AnimeStatus> label="Add to" className="full" value={status} options={STATUS_OPTIONS} onChange={setStatus} />
        <AniListSearch onPick={pick} have={have} onQuery={setQ} autoFocus pref={pref} />
        {q && <button type="submit" className="btn ghost sm">Add “{q}” as typed</button>}
        <div className="anime-pref">
          <span className="muted small">Titles</span>
          <Seg<TitlePref> label="Titles" value={pref} onChange={setPref} options={[{ id: "english", label: "English" }, { id: "romaji", label: "Romaji" }, { id: "native", label: "Japanese" }]} />
        </div>
      </form>
    </Sheet>
  );
}
