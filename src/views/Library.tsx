/* #library: every resource, filtered by status, type and topic, sorted by when it was added, title or author. */
import { useMemo, useState } from "react";
import { byRecentlyUpdated, subtree, type Doc } from "../../shared/index.ts";
import { RESOURCE_TYPES, STATUSES, type ResourceType, type Status } from "../../shared/vault.ts";
import { STATUS_LABEL } from "../lib/status";
import { ResourceRow, TYPE_LABEL } from "../components/bits";
import { IconBook, IconClose, IconInbox, IconPlus, IconSearch } from "../components/Icons";
import { useQuickActs } from "../components/quickacts";
import { SelectBar, SelectButton, useSelection } from "../components/Select";
import { Menu, useSessionState } from "../components/ui";
import { openSheet } from "../lib/sheets";
import { inbox } from "../../shared/index.ts";
import { useWaiting } from "../state/feed";
import { getIndex, useIndex } from "../state/store";
import { linkPdf, unlinkedPdfs } from "../state/pdfs";
import { linkEpub, unlinkedEpubs } from "../state/epubs";
import { docHref, go } from "../lib/route";

type Sort = "added" | "updated" | "title" | "author";
const SORTS: { id: Sort; label: string }[] = [{ id: "added", label: "Newest first" }, { id: "updated", label: "Recently updated" }, { id: "title", label: "By title" }, { id: "author", label: "By author" }];

/** PDFs and EPUBs in the vault with no page here (put there from Obsidian, say): one tap gives each a saved link. */
function UnlinkedPdfs() {
  useIndex();
  const list = [...unlinkedPdfs().map((p) => ({ p, link: linkPdf })), ...unlinkedEpubs().map((p) => ({ p, link: linkEpub }))];
  if (!list.length) return null;
  const epubs = list.every((x) => /\.epub$/i.test(x.p)), pdfs = list.every((x) => /\.pdf$/i.test(x.p));
  const what = pdfs ? ["A PDF", "PDFs"] : epubs ? ["An EPUB", "EPUBs"] : ["A file", "files"];
  return (
    <section className="card">
      <h2>{list.length === 1 ? `${what[0]} in the vault has` : `${list.length} ${what[1]} in the vault have`} no page here</h2>
      <ul className="item-list">
        {list.map(({ p, link }) => (
          <li key={p} className="row-between">
            <span className="clamp1" dir="auto">{p.split("/").pop()}</span>
            <button type="button" className="btn sm" onClick={() => go(docHref(link(p)))}>Add to the Library</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What "By author" sorts on: the person's name when the author has a page (so "Steiner" and "Rudolf Steiner" sit
    together), else the author as written; no author last. */
function authorKey(d: Doc): string {
  const ix = getIndex();
  const p = ix.people.authors.get(d.path)?.[0];
  return (p ? ix.docs.get(p)?.title : undefined) ?? d.resource?.author ?? "~";
}

export function Library() {
  const ix = useIndex();
  const [status, setStatus] = useSessionState<Status | "all">("kp.lib.status", "all");
  const [type, setType] = useSessionState<ResourceType | "all">("kp.lib.type", "all");
  const [topic, setTopic] = useSessionState<string>("kp.lib.topic", "");
  const [sort, setSort] = useSessionState<Sort>("kp.lib.sort", "added");
  const [q, setQ] = useState("");

  const all = useMemo(() => [...ix.docs.values()].filter((d) => d.kind === "resource"), [ix]);
  const inTopic = useMemo(() => (topic && ix.topics.has(topic) ? new Set(subtree(ix, topic)) : null), [ix, topic]);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return all
      .filter((d) => status === "all" || d.resource!.status === status)
      .filter((d) => type === "all" || d.resource!.type === type)
      .filter((d) => !inTopic || (ix.topicsOf.get(d.path) ?? []).some((id) => inTopic.has(id)))
      .filter((d) => !s || d.title.toLowerCase().includes(s) || (d.resource!.author ?? "").toLowerCase().includes(s))
      .sort((a, b) =>
        sort === "updated" ? byRecentlyUpdated(a, b)
        : sort === "title" ? a.title.localeCompare(b.title)
        : sort === "author" ? authorKey(a).localeCompare(authorKey(b)) || a.title.localeCompare(b.title)
        : (b.resource!.added ?? "").localeCompare(a.resource!.added ?? "") || b.mtime - a.mtime || a.title.localeCompare(b.title));
  }, [all, status, type, inTopic, ix, q, sort]);

  const types = RESOURCE_TYPES.filter((t) => all.some((d) => d.resource!.type === t));
  const counts = Object.fromEntries(STATUSES.map((s) => [s, all.filter((d) => d.resource!.status === s).length])) as Record<Status, number>;
  const waiting = inbox(ix).length;
  const feed = useWaiting().length;
  const sel = useSelection(list.map((d) => d.path));
  const quick = useQuickActs(sel);

  return (
    <>
      <div className="page-head row-head">
        <div><h1 className="display">Library</h1><p className="muted">{all.length} resources · {counts["in-progress"]} in progress · {counts.done} done</p></div>
        <div className="head-actions">
          {!sel.on && <a className="icon-btn subtle" href="#books" title="Books" aria-label="Books: reading, to read, read"><IconBook /></a>}
          <SelectButton sel={sel} />
          {!sel.on && <button type="button" className="icon-btn subtle" title="Add a link" aria-label="Add a link" onClick={() => openSheet({ kind: "capture", init: { mode: "link" } })}><IconPlus /></button>}
        </div>
      </div>
      {waiting > 0 && (
        <a className="card inbox-banner" href="#inbox"><IconInbox /> <span className="grow"><b>{waiting} in the Inbox</b> <span className="muted">waiting for a topic</span></span><span className="chev">›</span></a>
      )}
      {feed > 0 && (
        <a className="card inbox-banner" href="#inbox/feed"><IconInbox /> <span className="grow"><b>{feed} from the feed</b> <span className="muted">to review</span></span><span className="chev">›</span></a>
      )}
      <UnlinkedPdfs />
      <label className="search">
        <IconSearch />
        <input type="search" dir="auto" placeholder="Filter by title or author" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter by title or author" />
        {q && <button type="button" className="search-clear" onClick={() => setQ("")} aria-label="Clear"><IconClose /></button>}
      </label>
      <div className="filter-bar">
        <Menu label="Status" start className={status !== "all" ? "on" : undefined} text={status === "all" ? "Any status" : STATUS_LABEL[status]} items={[
          { label: "Any status", note: all.length, checked: status === "all", run: () => setStatus("all") },
          ...(["in-progress", "next", "saved", "done"] as Status[]).map((s) => ({ label: STATUS_LABEL[s], note: counts[s], checked: status === s, run: () => setStatus(s) })),
        ]} />
        {types.length > 1 && (
          <Menu label="Type" start className={type !== "all" ? "on" : undefined} text={type === "all" ? "Any type" : TYPE_LABEL[type]} items={[
            { label: "Any type", checked: type === "all", run: () => setType("all") },
            ...types.map((t) => ({ label: TYPE_LABEL[t], note: all.filter((d) => d.resource!.type === t).length, checked: type === t, run: () => setType(t) })),
          ]} />
        )}
        <Menu label="Topic" start className={topic ? "on" : undefined} text={ix.topics.get(topic)?.name ?? "Every topic"} items={[
          { label: "Every topic", checked: !topic, run: () => setTopic("") },
          ...ix.topicOrder.map((id) => { const t = ix.topics.get(id)!; return { label: `${"\u2003".repeat(t.depth)}${t.name}`, checked: topic === id, run: () => setTopic(id) }; }),
        ]} />
        <span className="grow" />
        <Menu label="Sort" text={SORTS.find((x) => x.id === sort)?.label} items={SORTS.map((x) => ({ label: x.label, checked: sort === x.id, run: () => setSort(x.id) }))} />
      </div>
      {list.length ? (
        <ul className="card item-list">{list.map((d) => <ResourceRow key={d.path} d={d} ix={ix} sel={sel} acts={quick.acts(d)} />)}</ul>
      ) : (
        <div className="card empty"><p className="muted">{all.length ? "Nothing matches these filters." : "Nothing saved yet. Add a link, a book, a video…"}</p></div>
      )}
      {quick.sheet}
      <SelectBar sel={sel} />
    </>
  );
}
