/* #notes: the notes, organised like Bear (views/NotesView.tsx; #notes/tags opens its sections on a phone).
   #notes/journal: the journal, a month at a time. #tag/<tag>: everything with a tag. #notes/graph: the graph (views/Graph.tsx). */
import { useMemo, useState } from "react";
import type { Doc } from "../../shared/index.ts";
import type { Section } from "../../shared/notelist.ts";
import { journalPath, todayISO } from "../../shared/vault.ts";
import { DocRow, NoteRow } from "../components/bits";
import { IconBack, IconNext, IconPin, IconPlus } from "../components/Icons";
import { SelectBar, SelectButton, useSelection, type Selection } from "../components/Select";
import { useQuickActs } from "../components/quickacts";
import { Seg } from "../components/ui";
import { iso, monthName, parseISO, shortDate } from "../lib/dates";
import { docHref, go } from "../lib/route";
import { createNote } from "../state/actions";
import { setTagPinned, usePinnedTags } from "../state/tagpins";
import { useIndex } from "../state/store";
import { GraphPage } from "./Graph";
import { NotesView } from "./NotesView";

export function Notes({ sub, nav, pane }: { sub?: string; nav: boolean; pane: boolean }) {
  return sub === "journal" ? <Journal /> : sub === "graph" ? <GraphPage /> : <NotesView nav={nav} pane={pane} sectionsFirst={sub === "tags"} />;
}

type NotesTab = "notes" | "journal" | "graph";
const TAB_TITLE: Record<NotesTab, string> = { notes: "Notes", journal: "Journal", graph: "Graph" };

/** A new note from the Notes list goes where it's looking: a tag's section gives it the tag, written in the text as Bear
    does (a blank line to write on, then the tag), a folder's the folder. */
export function newNoteIn(section?: Section): string {
  if (section?.startsWith("tag:")) return createNote({ title: "Untitled", body: `\n\n#${section.slice(4)}\n` });
  if (section?.startsWith("folder:")) return createNote({ title: "Untitled", folder: section.slice(7) });
  return createNote({ title: "Untitled" });
}

export function NotesHead({ tab, sel, newNote }: { tab: NotesTab; sel?: Selection; newNote?: Section }) {
  return (
    <>
      <div className="page-head row-head">
        <div><h1 className="display">{TAB_TITLE[tab]}</h1></div>
        <div className="head-actions">
          {sel && <SelectButton sel={sel} />}
          {(tab === "notes" || tab === "journal") && !sel?.on && (tab === "notes"
            ? <button type="button" className="btn sm" onClick={() => go(docHref(newNoteIn(newNote)))}><IconPlus /> Note</button>
            : <a className="btn sm" href={docHref(journalPath(todayISO()))}>Today</a>)}
        </div>
      </div>
      <Seg<NotesTab> label="Notes, journal or graph" value={tab} onChange={(t) => go(t === "notes" ? "#notes" : `#notes/${t}`)}
        options={[{ id: "notes", label: "Notes" }, { id: "journal", label: "Journal" }, { id: "graph", label: "Graph" }]} />
    </>
  );
}

function Journal() {
  const ix = useIndex();
  const today = todayISO();
  const [month, setMonth] = useState(today.slice(0, 7));
  const entries = useMemo(() => [...ix.docs.values()].filter((d) => d.kind === "journal" && d.date).sort((a, b) => b.date!.localeCompare(a.date!)), [ix]);
  const byDate = new Map(entries.map((d) => [d.date!, d]));
  const inMonth = entries.filter((d) => d.date!.startsWith(month));
  const first = parseISO(month + "-01");
  const lead = (first.getDay() + 6) % 7; // weeks start on Monday
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const shift = (n: number) => { const d = new Date(first.getFullYear(), first.getMonth() + n, 1); setMonth(iso(d).slice(0, 7)); };
  // days in a row with an entry, up to today (or yesterday, if today's isn't written yet)
  let streak = 0;
  for (const d = new Date(byDate.has(today) ? Date.now() : Date.now() - 86_400_000); byDate.has(iso(d)); d.setDate(d.getDate() - 1)) streak++;
  const sel = useSelection(inMonth.map((d) => d.path));
  const quick = useQuickActs(sel);

  return (
    <>
      <NotesHead tab="journal" sel={sel} />
      <section className="card">
        <div className="month-nav">
          <button type="button" className="icon-btn subtle" onClick={() => shift(-1)} aria-label="Month before"><IconBack /></button>
          <h2>{monthName(month)}</h2>
          <button type="button" className="icon-btn subtle" onClick={() => shift(1)} disabled={month >= today.slice(0, 7)} aria-label="Month after"><IconNext /></button>
        </div>
        <div className="cal" role="grid" aria-label={monthName(month)}>
          {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i} className="cal-h" aria-hidden="true">{d}</span>)}
          {Array.from({ length: lead }, (_, i) => <span key={`x${i}`} />)}
          {Array.from({ length: days }, (_, i) => {
            const date = `${month}-${String(i + 1).padStart(2, "0")}`;
            const has = byDate.has(date);
            const future = date > today;
            return (
              <a key={date} href={future ? undefined : docHref(journalPath(date))} className={`cal-d${has ? " has" : ""}${date === today ? " today" : ""}${future ? " future" : ""}`}
                aria-label={`${shortDate(date)}${has ? ", has an entry" : ""}`}>{i + 1}</a>
            );
          })}
        </div>
        <p className="muted small">{entries.length} entries{streak > 1 ? ` · ${streak} days in a row` : ""}</p>
      </section>
      {inMonth.length ? (
        <ul className="card item-list">{inMonth.map((d) => <NoteRow key={d.path} d={d} ix={ix} sel={sel} acts={quick.acts(d)} />)}</ul>
      ) : (
        <div className="card empty"><p className="muted">No entries this month.</p></div>
      )}
      {quick.sheet}
      <SelectBar sel={sel} />
    </>
  );
}

export function TagPage({ tag }: { tag: string }) {
  const ix = useIndex();
  const docs = (ix.tags.get(tag) ?? []).map((p) => ix.docs.get(p)).filter((d): d is Doc => !!d).sort((a, b) => b.mtime - a.mtime);
  const topic = [...ix.topics.values()].find((t) => t.name.toLowerCase().replace(/\s+/g, "-") === tag || t.id.toLowerCase().replace(/\s+/g, "-") === tag);
  const pinned = usePinnedTags().includes(tag.toLowerCase());
  const label = pinned ? "Unpin this tag" : "Pin this tag";
  return (
    <>
      <div className="page-head">
        <a className="crumb eyebrow" href="#notes">Notes</a>
        <div className="tag-title">
          <h1 className="display">#{tag}</h1>
          <button type="button" className={`icon-btn subtle${pinned ? " on" : ""}`} aria-pressed={pinned} aria-label={label} title={label} onClick={() => setTagPinned(tag, !pinned)}><IconPin /></button>
        </div>
        {topic && <p className="muted">Everything tagged #{tag} is also in <a href={`#topics/${topic.id}`}>{topic.name}</a>.</p>}
      </div>
      {docs.length ? <ul className="card item-list">{docs.map((d) => <DocRow key={d.path} d={d} ix={ix} />)}</ul>
        : <div className="card empty"><p className="muted">Nothing has this tag.</p></div>}
    </>
  );
}
