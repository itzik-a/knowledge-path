/* #people: everyone with a page in People/. By era or by name, filtered by topic (their own, or through their works)
   and by name; as a list (select mode, bulk actions) or as a timeline of lives on one axis of years. */
import { useMemo, useState } from "react";
import { subtree, type Doc } from "../../shared/index.ts";
import { lifeSpan, lifeText, namesOf, nameKey, peopleIn } from "../../shared/people.ts";
import { PersonAvatar, PersonRow } from "../components/bits";
import { IconClose, IconPlus, IconSearch } from "../components/Icons";
import { TimelineBars } from "../components/Timeline";
import { SelectBar, SelectButton, useSelection } from "../components/Select";
import { Menu, Seg, useSessionState } from "../components/ui";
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
          {!sel.on && <button type="button" className="icon-btn subtle" title="New person" aria-label="New person" onClick={add}><IconPlus /></button>}
        </div>
      </div>
      {total > 0 && (
        <section className="card filters">
          <label className="search">
            <IconSearch />
            <input type="search" dir="auto" placeholder="Find by name or role" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find by name or role" />
            {q && <button type="button" className="search-clear" onClick={() => setQ("")} aria-label="Clear"><IconClose /></button>}
          </label>
          <div className="filter-bar">
            <Menu label="Topic" start className={topic ? "on" : undefined} text={ix.topics.get(topic)?.name ?? "Every topic"} items={[
              { label: "Every topic", checked: !topic, run: () => setTopic("") },
              ...ix.topicOrder.map((id) => { const t = ix.topics.get(id)!; return { label: `${"\u2003".repeat(t.depth)}${t.name}`, checked: topic === id, run: () => setTopic(id) }; }),
            ]} />
            {view === "list" && <Menu label="Sort" start text={sort === "era" ? "By era" : "By name"} items={[
              { label: "By era", checked: sort === "era", run: () => setSort("era") },
              { label: "By name", checked: sort === "name", run: () => setSort("name") },
            ]} />}
            <span className="grow" />
            <Seg<View> label="Show" value={view} onChange={(v) => { sel.stop(); setView(v); }} options={[{ id: "list", label: "List" }, { id: "timeline", label: "Timeline" }]} />
          </div>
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
  const dated = rows.flatMap((d) => { const l = d.person && lifeSpan(d.person); return l ? [{ d, ...l }] : []; })
    .sort((a, b) => a.start - b.start || a.d.title.localeCompare(b.d.title));
  const undated = rows.filter((d) => !d.person?.born && !d.person?.died);
  if (!dated.length) return <div className="card empty"><p className="muted">Nobody here has life dates yet. Add them in a person's Details.</p></div>;
  return (
    <section className="card timeline-card">
      <TimelineBars spans={dated.map(({ d, start, end, open, guess }) => ({
        key: d.path, href: docHref(d.path), title: d.title, sub: lifeText(d.person!), start, end,
        cls: `${open ? "open" : ""}${guess ? " guess" : ""}`.trim() || undefined,
      }))} />
      {undated.length > 0 && (
        <>
          <h3 className="sub-head">No dates yet <span className="muted">· {undated.length}</span></h3>
          <div className="chips">{undated.map((d) => <a key={d.path} className="chip person-chip" href={docHref(d.path)} dir="auto"><PersonAvatar d={d} /> {d.title}</a>)}</div>
        </>
      )}
    </section>
  );
}
