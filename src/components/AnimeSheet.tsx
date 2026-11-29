/* The anime list's sheets: a show's sheet (its status, episodes, rating, the day finished, my note; from finishing the
   last episode, the question "move it to Watched?"), and adding a show. */
import { useRef, useState, type FormEvent } from "react";
import { ANIME_SECTIONS, showKey as keyOf, type AnimeStatus } from "../../shared/anime.ts";
import { resolve } from "../../shared/index.ts";
import { todayISO } from "../../shared/vault.ts";
import { createNote } from "../state/actions";
import { addAnime, moveAnime, removeAnime, setAnime, useAnime } from "../state/anime";
import { useIndex } from "../state/store";
import { docHref, go } from "../lib/route";
import { openSheet } from "../lib/sheets";
import { IconExternal, IconPlus } from "./Icons";
import { Field, Seg, Sheet, Stepper, closeSheet } from "./ui";
import { AnimeCover } from "./anime";

const STATUS_OPTIONS = ANIME_SECTIONS.map((s) => ({ id: s.id, label: s.heading }));

/** The [[note]] a show's note part links to, if any. */
export const noteLinkOf = (note?: string) => (note ? /\[\[([^\]|#]+)/.exec(note)?.[1].trim() : undefined);

export function AnimeSheet({ showKey, finish, onClose }: { showKey: string; finish?: boolean; onClose: () => void }) {
  const ix = useIndex();
  const { list } = useAnime();
  const s = list.shows.find((x) => x.key === showKey);
  const box = useRef<HTMLDivElement>(null);
  const [asking, setAsking] = useState(!!finish);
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
          <AnimeCover show={s} />
          <div className="grow">
            <TitleField key={`t${key}`} value={s.title} onSave={(t) => {
              const title = t.trim();
              if (!title) return;
              setAnime(key, { title });
              // a show typed by hand is known by its title: follow it
              const next = keyOf({ id: s.id, title });
              if (next !== key) openSheet({ kind: "anime", key: next });
            }} />
            {s.url && <a className="link small" href={s.url} target="_blank" rel="noopener">{s.id ? "AniList" : "Link"} <IconExternal /></a>}
          </div>
        </div>
        <Seg<AnimeStatus> label="Status" className="full" value={s.status} options={STATUS_OPTIONS} onChange={(to) => moveAnime(key, to)} />
        <div className="anime-steppers">
          <Stepper label="Episodes watched" value={s.watched ?? 0} min={0} max={s.total ?? 9999} step={1} onChange={(v) => setAnime(key, { watched: v })} />
          <Field label="Of">
            <TotalField key={`e${key}${s.total ?? ""}`} value={s.total} onSave={(total) => setAnime(key, { total, ...(s.watched == null && total ? { watched: 0 } : {}) })} />
          </Field>
        </div>
        <Stepper label="Your rating" value={s.rating ?? 0} min={0} max={10} step={1} onChange={(v) => setAnime(key, { rating: v || undefined })} format={(v) => (v ? `★ ${v}` : "—")} />
        {s.status === "watched" && (
          <Field label="Finished">
            <input className="text-input" type="date" value={s.date ?? ""} onChange={(e) => setAnime(key, { date: e.target.value || undefined })} />
          </Field>
        )}
        <NoteField key={`n${key}`} value={s.note ?? ""} onSave={(note) => setAnime(key, { note })} />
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

/** Add a show by its title. */
export function AnimeAddSheet({ status: first, onClose }: { status: AnimeStatus; onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [status, setStatus] = useState<AnimeStatus>(first);
  const box = useRef<HTMLFormElement>(null);
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    if (addAnime({ title: title.trim(), ...(status === "watching" ? { watched: 0 } : status === "watched" ? { date: todayISO() } : {}) }, status)) closeSheet(box.current);
  };
  return (
    <Sheet title="Add a show" onClose={onClose}>
      <form ref={box} className="form-grid" onSubmit={add}>
        <input className="text-input" dir="auto" data-autofocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" aria-label="Title" enterKeyHint="done" />
        <Seg<AnimeStatus> label="Add to" className="full" value={status} options={STATUS_OPTIONS} onChange={setStatus} />
        <button type="submit" className="btn primary" disabled={!title.trim()}><IconPlus /> Add</button>
      </form>
    </Sheet>
  );
}
