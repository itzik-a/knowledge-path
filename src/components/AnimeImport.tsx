/* Import an anime list into Anime.md: an AniList user's public list, or MyAnimeList's export file (the .xml.gz from
   MAL's export page, or the .xml inside it). A preview first; then one write with Undo. Shows already on the list are
   skipped, nothing is ever removed, so it can be run again later. Dropped shows are left out unless asked for. */
import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { importPlan, parseMalXml, type ImportItem } from "../../shared/anime.ts";
import { AniListError, byMalIds, titleOf, userList, type AnimeInfo } from "../lib/anilist";
import { addAnimeMany, useAnime } from "../state/anime";
import { Seg, Sheet, Switch, closeSheet } from "./ui";

type Source = "anilist" | "mal";

/** The other names a show goes by, so one typed by hand under its English or romaji title counts as on the list. */
const alt = (i: AnimeInfo) => [i.title.english, i.title.romaji, i.title.native].filter((x): x is string => !!x);

async function readMaybeGzip(file: File): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer());
  if (buf[0] === 0x1f && buf[1] === 0x8b) {
    if (typeof DecompressionStream === "undefined") throw new Error("This browser can't open .gz files: unzip it and pick the .xml inside.");
    return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
  }
  return new TextDecoder().decode(buf);
}

export function AnimeImportSheet({ onClose }: { onClose: () => void }) {
  const { list } = useAnime();
  const [source, setSource] = useState<Source>("anilist");
  const [user, setUser] = useState("");
  const [raw, setRaw] = useState<ImportItem[] | null>(null);
  const [from, setFrom] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [dropped, setDropped] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  const fromAniList = async (e: FormEvent) => {
    e.preventDefault();
    const name = user.trim();
    if (!name) return;
    setErr(""); setRaw(null); setBusy("Reading the list…");
    try {
      const entries = await userList(name);
      setRaw(entries.map((x) => ({ status: x.status, title: titleOf(x.info), id: x.info.id, altTitles: alt(x.info), progress: x.progress, total: x.info.episodes, score: x.score, date: x.completed })));
      setFrom(`${name}'s AniList`);
    } catch (x) {
      setErr(x instanceof AniListError && /not found/i.test(x.message) ? `No AniList user called “${name}” (or the list is private).` : (x as Error).message);
    } finally { setBusy(""); }
  };

  const fromFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setErr(""); setRaw(null); setBusy("Reading the file…");
    try {
      const entries = parseMalXml(await readMaybeGzip(file));
      if (!entries.length) throw new Error("No anime in that file: it should be MAL's anime list export.");
      setBusy(`Finding ${entries.length} shows on AniList…`);
      // a failed lookup still imports the titles as typed
      const found = await byMalIds(entries.map((x) => x.malId)).catch(() => new Map<number, AnimeInfo>());
      setRaw(entries.map((x) => {
        const info = found.get(x.malId);
        return { status: x.status, title: info ? titleOf(info) : x.title, id: info?.id, altTitles: [x.title, ...(info ? alt(info) : [])], progress: x.watched, total: info?.episodes ?? x.total, score: x.score, date: x.finished };
      }));
      setFrom(file.name.replace(/\.xml(\.gz)?$/i, ""));
    } catch (x) {
      setErr((x as Error).message);
    } finally { setBusy(""); }
  };

  const plan = useMemo(() => (raw ? importPlan(list, raw, dropped) : null), [raw, list, dropped]);

  const go = () => {
    if (!plan?.add.length) return;
    addAnimeMany(plan.add, `Imported ${plan.add.length} ${plan.add.length === 1 ? "show" : "shows"} from ${from}`);
    closeSheet(box.current);
  };

  return (
    <Sheet title="Import a list" onClose={onClose}>
      <div ref={box} className="form-grid">
        <Seg<Source> label="From" className="full" value={source} onChange={(s) => { setSource(s); setRaw(null); setErr(""); }}
          options={[{ id: "anilist", label: "AniList" }, { id: "mal", label: "MyAnimeList" }]} />
        {source === "anilist" ? (
          <form className="shop-add" onSubmit={fromAniList}>
            <input className="text-input" value={user} onChange={(e) => setUser(e.target.value)} placeholder="AniList username" aria-label="AniList username"
              autoCapitalize="none" autoCorrect="off" spellCheck={false} data-autofocus enterKeyHint="go" />
            <button type="submit" className="btn primary sm" disabled={!user.trim() || !!busy}>Look up</button>
          </form>
        ) : (
          <div className="form-grid">
            <p className="muted small">On MyAnimeList: your profile → Settings → Export, Anime List. Pick the file it downloads (<code>animelist_….xml.gz</code>).</p>
            <label className="btn ghost sm">
              Choose the file
              {/* visually hidden rather than display: none, which iOS won't open from its label */}
              <input type="file" accept=".xml,.gz,application/gzip,application/x-gzip,application/xml,text/xml" className="visually-hidden" onChange={(e) => void fromFile(e)} />
            </label>
          </div>
        )}
        {busy && <p className="muted small" role="status">{busy}</p>}
        {err && <p className="small danger-text" role="alert">{err}</p>}
        {plan && (
          <div className="form-grid anime-import-plan">
            <p>{plan.add.length
              ? <>From {from}: <b>{plan.counts.watching}</b> to Watching, <b>{plan.counts.want}</b> to Want to watch, <b>{plan.counts.watched}</b> to Watched.</>
              : <>Nothing new in {from}.</>}
              {plan.have ? <span className="muted"> {plan.have} already on your list.</span> : null}
              {plan.left ? <span className="muted"> {plan.left} left out (dropped).</span> : null}
            </p>
            {plan.dropped > 0 && (
              <label className="switch-row">
                <span className="grow">Bring in dropped shows (into Watched)</span>
                <Switch on={dropped} onChange={setDropped} label="Bring in dropped shows" />
              </label>
            )}
            <button type="button" className="btn primary" disabled={!plan.add.length} onClick={go}>Import {plan.add.length || ""} {plan.add.length === 1 ? "show" : "shows"}</button>
          </div>
        )}
      </div>
    </Sheet>
  );
}
