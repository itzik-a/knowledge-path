/* #people: everyone with a page in People/. By era or by name, filtered by topic (their own, or through their works)
   and by name; as a list (select mode, bulk actions) or as a timeline of lives on one axis of years. */
import { useMemo, useState } from "react";
import { subtree, type Doc } from "../../shared/index.ts";
import { axisOf, lifeText, namesOf, nameKey, peopleIn, yearText } from "../../shared/people.ts";
import { PersonAvatar, PersonRow } from "../components/bits";
import { IconClose, IconPlus, IconSearch } from "../components/Icons";
import { SelectBar, SelectButton, useSelection } from "../components/Select";
import { Seg, Select, useSessionState } from "../components/ui";
import { docHref, go } from "../lib/route";
import { createPerson } from "../state/actions";
import { useIndex } from "../state/store";

type Sort = "era" | "name";
type View = "list" | "timeline";

export function People() {
  const ix = useIndex();
  const [sort, setSort] = useSessionState<Sort>("kp.people.sort", "era");
  const [view, setView] = useSessionState<View>("kp.people.view", "list");
  const [topic, setTopic] = useSessionState<string>("kp.people.topic", "");
  const [q, setQ] = useState("");

  const rows = useMemo(() => {
    const all: { d: Doc; viaWorks: boolean }[] = topic && ix.topics.has(topic)
      ? peopleIn(ix, subtree(ix, topic))
      : ix.people.all.map((p) => ({ d: ix.docs.get(p)!, viaWorks: false })).filter((x) => x.d);
    const key = nameKey(q);
    const hit = key ? all.filter((x) => namesOf(x.d).some((n) => n.includes(key)) || nameKey(x.d.person?.role ?? "").includes(key)) : all;
    return sort === "name" ? [...hit].sort((a, b) => a.d.title.localeCompare(b.d.title)) : hit;
  }, [ix, topic, q, sort]);
  const total = ix.people.all.length;
  const sel = useSelection(view === "list" ? rows.map((x) => x.d.path) : []);
  const add = () => go(docHref(createPerson(q.trim() || "New person", { topics: topic ? [topic] : [] })));

  return (
    <>
      <div className="page-head row-head">
        <div>
          <h1 className="display">People</h1>
          <p className="muted">{total} {total === 1 ? "person" : "people"}{rows.length !== total ? ` · ${rows.length} shown` : ""}</p>
        </div>
        <div className="head-actions">
          {view === "list" && <SelectButton sel={sel} />}
          {!sel.on && <button type="button" className="btn primary sm" onClick={add}><IconPlus /> Person</button>}
        </div>
      </div>
      {total > 0 && (
        <section className="card filters">
          <label className="search">
            <IconSearch />
            <input type="search" dir="auto" placeholder="Find by name or role" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find by name or role" />
            {q && <button type="button" className="search-clear" onClick={() => setQ("")} aria-label="Clear"><IconClose /></button>}
          </label>
          <div className="form-row">
            <Select<string> value={topic} onChange={setTopic} label="Topic" options={[{ id: "", label: "Every topic" }, ...ix.topicOrder.map((id) => { const t = ix.topics.get(id)!; return { id, label: `${"  ".repeat(t.depth)}${t.name}` }; })]} />
            {view === "list" && <Select<Sort> value={sort} onChange={setSort} label="Sort" options={[{ id: "era", label: "By era" }, { id: "name", label: "By name" }]} />}
          </div>
          <Seg<View> label="Show" value={view} onChange={(v) => { sel.stop(); setView(v); }} options={[{ id: "list", label: "List" }, { id: "timeline", label: "Timeline" }]} />
        </section>
      )}
      {!rows.length ? (
        <div className="card empty">
          <p className="muted">{total ? "Nobody matches." : "No people yet. A note in the People folder is a person; on a saved link, + Person makes a page for its author."}</p>
          {q.trim() && <button type="button" className="btn sm" onClick={add}><IconPlus /> New person “{q.trim()}”</button>}
        </div>
      ) : view === "timeline" ? (
        <Timeline rows={rows.map((x) => x.d)} />
      ) : (
        <section className="card"><ul className="item-list">{rows.map(({ d, viaWorks }) => <PersonRow key={d.path} d={d} ix={ix} sel={sel} viaWorks={viaWorks} />)}</ul></section>
      )}
      <SelectBar sel={sel} />
    </>
  );
}

/** Lives as bars on one axis of years, oldest first, so contemporaries line up. People with no years are listed below. */
function Timeline({ rows }: { rows: Doc[] }) {
  const now = new Date().getFullYear();
  const dated = rows.filter((d) => d.person?.born || d.person?.died)
    .map((d) => {
      const b = d.person!.born?.year, x = d.person!.died?.year;
      // a missing end: living if born within 110 years, else a short stub (unknown); a missing start: a stub before death
      const start = b ?? x! - 60, end = x ?? (b! > now - 110 ? now : b! + 60);
      return { d, start, end, open: x == null, guessStart: b == null };
    })
    .sort((a, b) => a.start - b.start || a.d.title.localeCompare(b.d.title));
  const undated = rows.filter((d) => !d.person?.born && !d.person?.died);
  if (!dated.length) return <div className="card empty"><p className="muted">Nobody here has life dates yet. Add them in a person's Details.</p></div>;
  const { pos, ticks, breaks } = axisOf(dated);
  const pct = (y: number) => `${pos(y)}%`;
  return (
    <section className="card timeline-card">
      <div className="lives">
        <div className="lives-axis" aria-hidden="true">
          {ticks.map((t) => <span key={t.year} className={t.at < 6 ? "start" : t.at > 94 ? "end" : undefined} style={{ left: `${t.at}%` }}>{t.year === 0 ? "AD 1" : yearText(t.year)}</span>)}
          {breaks.map((b) => <b key={b} className="axis-break" style={{ left: `${b}%` }}>≈</b>)}
        </div>
        <ul className="lives-list">
          {dated.map(({ d, start, end, open, guessStart }) => (
            <li key={d.path}>
              <a href={docHref(d.path)} className="life" title={`${d.title}: ${lifeText(d.person!) ?? ""}`}>
                <span className="life-grid" aria-hidden="true">{ticks.map((t) => <i key={t.year} style={{ left: `${t.at}%` }} />)}{breaks.map((b) => <i key={"b" + b} className="gap" style={{ left: `${b}%` }} />)}</span>
                <span className={`life-bar${open ? " open" : ""}${guessStart ? " guess" : ""}`} style={{ left: pct(start), width: `calc(${pct(end)} - ${pct(start)})` }} />
                <span className="life-label" style={{ ["--at" as string]: pct(start) }}>
                  <span className="life-name" dir="auto">{d.title}</span>
                  <span className="muted small">{lifeText(d.person!)}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      </div>
      {undated.length > 0 && (
        <>
          <h3 className="sub-head">No dates yet <span className="muted">· {undated.length}</span></h3>
          <div className="chips">{undated.map((d) => <a key={d.path} className="chip person-chip" href={docHref(d.path)} dir="auto"><PersonAvatar d={d} /> {d.title}</a>)}</div>
        </>
      )}
    </section>
  );
}
