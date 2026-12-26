/* #topics: every topic. #topics/<id>: one topic: its overview, subtopics, and everything in it. */
import { LineIcon } from "../components/LineIcons";
import { useMemo } from "react";
import { itemsIn, subtree, type Doc, type Index, type Topic } from "../../shared/index.ts";
import { peopleIn } from "../../shared/people.ts";
import type { Status } from "../../shared/vault.ts";
import { STATUS_LABEL } from "../lib/status";
import { Breadcrumb, DocRow, PersonRow, topicIcon } from "../components/bits";
import { Explore } from "../components/Explore";
import { RoadmapNow } from "../components/Roadmap";
import { TopicTimeline, timelineCount } from "../components/TopicTimeline";
import { IconCheck, IconMore, IconPath, IconPeople, IconPlus, IconSpark } from "../components/Icons";
import { NoteBody } from "../components/NoteBody";
import { Menu, useSessionState } from "../components/ui";
import { askHref, docHref, go, graphHref, topicHref } from "../lib/route";
import { openSheet } from "../lib/sheets";
import { createNote, createPath, createPerson } from "../state/actions";
import { useIndex } from "../state/store";
import { ReminderLine, remindItem } from "../components/NoteRemind";
import { PeriodLine, periodItem } from "../components/PeriodSheet";

const count = (docs: Doc[]) => ({
  resources: docs.filter((d) => d.kind === "resource").length,
  notes: docs.filter((d) => d.kind !== "resource" && d.kind !== "person").length,
});

export function Topics({ sub }: { sub?: string }) {
  const ix = useIndex();
  if (sub) {
    const t = ix.topics.get(sub);
    if (!t) return <NoTopic id={sub} />;
    return <TopicPage key={t.id} t={t} ix={ix} />;
  }
  const top = ix.topicOrder.map((id) => ix.topics.get(id)!).filter((t) => !t.parent);
  return (
    <>
      <div className="page-head row-head">
        <div><h1 className="display">Topics</h1><p className="muted">{ix.topics.size} topics</p></div>
        <div className="head-actions">
          <a className="btn ghost sm" href="#paths"><IconPath /> Study paths</a>
          <a className="btn ghost sm" href="#people"><IconPeople /> People</a>
          <button type="button" className="icon-btn subtle" title="New topic" aria-label="New topic" onClick={() => openSheet({ kind: "topic" })}><IconPlus /></button>
        </div>
      </div>
      {top.length > 0 && <ul className="item-list topic-list">{top.map((t) => <TopicRow key={t.id} t={t} ix={ix} />)}</ul>}
      {!top.length && <div className="card empty"><p className="muted">No topics yet. Add the first thing you want to learn about.</p></div>}
    </>
  );
}

/** A topic in the list (PLAN.md §35): its emoji bare, the name, a line of description, how much is in it, and its
    subtopics as grey pills like Bear's tags. */
function TopicRow({ t, ix }: { t: Topic; ix: Index }) {
  const c = count(itemsIn(ix, t.id));
  return (
    <li className="topic-li">
      <a className="item-row topic-row" href={topicHref(t.id)}>
        <span className="thumb glyph" aria-hidden="true"><LineIcon name={topicIcon(t)} size={22} /></span>
        <span className="item-main">
          <span className="item-title" dir="auto">{t.name}</span>
          {t.description && <span className="item-meta clamp" dir="auto">{t.description}</span>}
        </span>
        <span className="topic-counts">{c.resources} {c.resources === 1 ? "resource" : "resources"} · {c.notes} {c.notes === 1 ? "note" : "notes"}</span>
      </a>
      {t.children.length > 0 && (
        <div className="sub-pills">
          {t.children.map((id) => { const s = ix.topics.get(id)!; return <a key={id} className="sub-pill" href={topicHref(id)} dir="auto">{s.name}</a>; })}
        </div>
      )}
    </li>
  );
}

function NoTopic({ id }: { id: string }) {
  return (
    <div className="card empty">
      <h2>No topic “{id}”</h2>
      <p className="muted">It may have been renamed or removed.</p>
      <a className="btn" href="#topics">All topics</a>
    </div>
  );
}

type Section = "resources" | "notes" | "journal" | "paths" | "people" | "habits" | "recipes" | "timeline";
type ListSection = Exclude<Section, "timeline">;
type Filter = "all" | Status;

function TopicPage({ t, ix }: { t: Topic; ix: Index }) {
  const [deep, setDeep] = useSessionState("kp.topic.deep", true);
  const [chosen, setSection] = useSessionState<Section>(`kp.topic.section`, "resources");
  const [filter, setFilter] = useSessionState<Filter>("kp.topic.filter", "all");
  const overview = ix.docs.get(t.path);
  const items = useMemo(() => itemsIn(ix, t.id, deep), [ix, t.id, deep]);
  // people who list this topic, or have a work in it
  const people = useMemo(() => peopleIn(ix, deep ? subtree(ix, t.id) : [t.id]), [ix, t.id, deep]);

  const groups: Record<ListSection, Doc[]> = useMemo(() => {
    const byRecent = (a: Doc, b: Doc) => (b.resource?.added ?? "").localeCompare(a.resource?.added ?? "") || b.mtime - a.mtime || a.title.localeCompare(b.title);
    return {
      resources: items.filter((d) => d.kind === "resource").sort((a, b) => rank(a) - rank(b) || byRecent(a, b)),
      notes: items.filter((d) => d.kind === "note").sort((a, b) => b.mtime - a.mtime),
      journal: items.filter((d) => d.kind === "journal").sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")),
      paths: items.filter((d) => d.kind === "path"),
      habits: items.filter((d) => d.kind === "habit").sort((a, b) => a.title.localeCompare(b.title)),
      recipes: items.filter((d) => d.kind === "recipe").sort((a, b) => a.title.localeCompare(b.title)),
      people: people.map((x) => x.d),
    };
  }, [items, people]);
  const section: Section = (chosen === "habits" || chosen === "recipes" || chosen === "people") && !groups[chosen].length ? "resources" : chosen;
  const resources = filter === "all" ? groups.resources : groups.resources.filter((d) => d.resource!.status === filter);
  const list = section === "resources" ? resources : section === "timeline" ? [] : groups[section];
  const tabs: { id: Section; label: string }[] = [
    { id: "resources", label: "Resources" }, { id: "notes", label: "Notes" }, { id: "journal", label: "Journal" }, { id: "paths", label: "Paths" },
    ...(groups.people.length ? [{ id: "people" as Section, label: "People" }] : []),
    ...(groups.habits.length ? [{ id: "habits" as Section, label: "Habits" }] : []),
    ...(groups.recipes.length ? [{ id: "recipes" as Section, label: "Recipes" }] : []),
    { id: "timeline", label: "Timeline" },
  ];
  const counts: Record<Section, number> = { ...Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, v.length])) as Record<ListSection, number>, timeline: timelineCount(items, groups.people) };

  function add() {
    if (section === "resources") openSheet({ kind: "capture", init: { topics: [t.id], mode: "link" } });
    else if (section === "notes") go(docHref(createNote({ title: "Untitled", topics: [t.id] })));
    else if (section === "paths") go(docHref(createPath(`${t.name} path`, [t.id])));
    else if (section === "habits") openSheet({ kind: "habit", topics: [t.id] });
    else if (section === "recipes") openSheet({ kind: "capture", init: { topics: [t.id], mode: "recipe" } });
    else if (section === "people") go(docHref(createPerson("New person", { topics: [t.id] })));
  }

  return (
    <>
      <Breadcrumb ix={ix} id={t.id} />
      <section className="card topic-head">
        <div className="note-head">
          <span className="page-glyph" aria-hidden="true"><LineIcon name={topicIcon(t)} size={30} /></span>
          <div className="grow">
            <h1 className="display" dir="auto">{t.name}</h1>
            {t.description && <p className="muted" dir="auto">{t.description}</p>}
            {overview && <ReminderLine d={overview} />}
            {overview && <PeriodLine d={overview} />}
          </div>
          <div className="head-tools">
            <a className="icon-btn subtle" href={askHref(undefined, t.id)} aria-label={`Ask Claude about ${t.name}`} title={`Ask Claude about ${t.name}`}><IconSpark /></a>
            <Menu label="Topic options" icon={<IconMore />} items={[
              { label: "Edit topic", run: () => openSheet({ kind: "topic", id: t.id }) },
              { label: "Add a subtopic", run: () => openSheet({ kind: "topic", parent: t.id }) },
              { label: "Show in graph", run: () => go(graphHref(t.path)) },
              overview && remindItem(overview),
              overview && periodItem(overview),
            ]} />
          </div>
        </div>
        <div className="body-wrap">
          <NoteBody path={t.path} body={overview?.body ?? ""} placeholder={`What ${t.name} means to me, what I want to learn, open questions…`} />
        </div>
        {(t.children.length > 0) && (
          <div className="chips sub-chips">
            {t.children.map((id) => {
              const s = ix.topics.get(id)!;
              const n = itemsIn(ix, id).length;
              return <a key={id} className="chip" href={topicHref(id)}><span dir="auto">{s.name}</span> <span className="muted">{n}</span></a>;
            })}
            <button type="button" className="chip add" onClick={() => openSheet({ kind: "topic", parent: t.id })}><IconPlus width={14} height={14} /> Subtopic</button>
          </div>
        )}
      </section>

      <RoadmapNow t={t} ix={ix} />
      <Explore t={t} ix={ix} />

      <section className="card">
        <div className="tabs" role="tablist" aria-label="In this topic">
          {tabs.map((x) => (
            <button key={x.id} type="button" role="tab" aria-selected={section === x.id} onClick={() => setSection(x.id)}>
              {x.label} <span className="count">{counts[x.id]}</span>
            </button>
          ))}
        </div>
        {(section === "resources" || t.children.length > 0) && (
          <div className="filter-bar">
            {section === "resources" && (
              <Menu label="Status" start className={filter !== "all" ? "on" : undefined} text={filter === "all" ? "Any status" : STATUS_LABEL[filter]}
                items={(["all", "next", "in-progress", "done", "saved"] as Filter[]).map((f) => ({
                  label: f === "all" ? "Any status" : STATUS_LABEL[f], checked: filter === f, run: () => setFilter(f),
                  note: f === "all" ? groups.resources.length : groups.resources.filter((d) => d.resource!.status === f).length,
                }))} />
            )}
            <span className="grow" />
            {t.children.length > 0 && (
              <button type="button" className="menu-pick" aria-pressed={deep} onClick={() => setDeep(!deep)} title="Include what's in its subtopics">
                <span className={`tick${deep ? " on" : ""}`} aria-hidden="true">{deep && <IconCheck width={12} height={12} />}</span> Subtopics too
              </button>
            )}
          </div>
        )}
        {section === "timeline" ? (
          <TopicTimeline t={t} ix={ix} items={items} people={groups.people} deep={deep} />
        ) : list.length ? (
          <ul className="item-list">{section === "people"
            ? people.map(({ d, viaWorks }) => <PersonRow key={d.path} d={d} ix={ix} viaWorks={viaWorks} showTopics={deep && t.children.length > 0} />)
            : list.map((d) => <DocRow key={d.path} d={d} ix={ix} showTopics={deep && t.children.length > 0} />)}</ul>
        ) : (
          <p className="muted small">{EMPTY[section as ListSection]}</p>
        )}
        {section !== "journal" && section !== "timeline" && (
          <button type="button" className="add-line" onClick={add}><IconPlus /> {section === "resources" ? "Add a resource" : section === "notes" ? "New note" : section === "habits" ? "New habit" : section === "recipes" ? "New recipe" : section === "people" ? "New person" : "New study path"}</button>
        )}
      </section>
    </>
  );
}

const EMPTY: Record<ListSection, string> = {
  resources: "Nothing here yet.",
  notes: "No notes yet. Notes join a topic when they list it in their topics or link to it.",
  journal: "Journal entries that mention this topic (with [[its name]] or #its-tag) show up here.",
  paths: "A study path is an ordered list of things to read, watch and do.",
  habits: "Habits that list this topic show up here.",
  recipes: "Recipes that list this topic show up here.",
  people: "People who list this topic, or whose works are in it, show up here.",
};

const rank = (d: Doc) => ({ "in-progress": 0, next: 1, saved: 2, done: 3 })[d.resource!.status];
