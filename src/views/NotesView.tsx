/* #notes, organised like Bear (PLAN.md §31): sections (Notes, Today, Todo, Untagged, Locked, Other), tags as a tree,
   folders, and one list of rows with the note's text under its title. From 700 px of main area the sections are a
   column on the left; narrower, a button above the list opens them as a sheet. The logic is shared/notelist.ts. */
import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Doc } from "../../shared/index.ts";
import {
  filterNotes, foldersOf, inSection, isListed, listDate, notesLayout, SECTIONS, sectionCounts, sectionLabel, sortNotes, tagTree, toSection,
  type FixedSection, type NoteSort, type Section, type TagNode,
} from "../../shared/notelist.ts";
import { todayISO } from "../../shared/vault.ts";
import {
  IconCheck, IconCheckbox, IconChevronDown, IconClose, IconFolder, IconHash, IconLock, IconMore, IconNotes, IconPin, IconSearch, IconSort, IconSun,
} from "../components/Icons";
import { SelectBar, useSelection, type Selection } from "../components/Select";
import { Menu, Sheet, useLocalState } from "../components/ui";
import { docHref } from "../lib/route";
import { usePinnedTags } from "../state/tagpins";
import { useIndex } from "../state/store";
import { NotesHead } from "./Notes";

const onResize = (f: () => void) => { window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); };

/** The Notes tab's columns for this window: the main area is the window less the sidebar (232 px, 68 slim; none
    under 768 px). */
export function useNotesLayout(sideSlim: boolean) {
  const w = useSyncExternalStore(onResize, () => window.innerWidth);
  return notesLayout(w < 768 ? w : w - (sideSlim ? 68 : 232));
}

/** What this device remembers (localStorage `knowledgePath.notesView`). */
interface NotesPrefs {
  section: string;
  sort: NoteSort;
  /** tags whose sub-tags show */
  open: string[];
  folders: boolean;
}
const PREFS: NotesPrefs = { section: "notes", sort: "updated", open: [], folders: false };

export function useNotesPrefs() {
  const [raw, setRaw] = useLocalState<NotesPrefs>("knowledgePath.notesView", PREFS);
  const prefs: NotesPrefs = { ...PREFS, ...raw };
  return [prefs, (p: Partial<NotesPrefs>) => setRaw((o) => ({ ...PREFS, ...o, ...p }))] as const;
}

const SECTION_ICON: Record<FixedSection, ReactNode> = {
  notes: <IconNotes width={20} height={20} />, today: <IconSun />, todo: <IconCheckbox width={20} height={20} />,
  untagged: <IconHash />, locked: <IconLock width={20} height={20} />, other: <IconMore width={20} height={20} />,
};
const SORTS: { id: NoteSort; label: string }[] = [{ id: "updated", label: "Recently updated" }, { id: "created", label: "Recently created" }, { id: "title", label: "By title" }];
const EMPTY: Record<FixedSection, string> = {
  notes: "No notes yet. Notes can be about anything; give them a tag or a topic to find them again.",
  today: "Nothing written or changed today.",
  todo: "No note has a task left to do.",
  untagged: "Every note has a tag.",
  locked: "No locked notes.",
  other: "No study paths, templates or app notes.",
};

export function NotesView({ nav, sectionsFirst = false }: { nav: boolean; sectionsFirst?: boolean }) {
  const ix = useIndex();
  const [prefs, setPrefs] = useNotesPrefs();
  const section = toSection(prefs.section);
  const [q, setQ] = useState("");
  // the launcher's Tags row (#notes/tags) opens the sections on a phone
  const [sheet, setSheet] = useState(sectionsFirst && !nav);
  const today = todayISO();

  const listed = useMemo(() => [...ix.docs.values()].filter(isListed), [ix]);
  const shown = useMemo(() => sortNotes(filterNotes(listed.filter((d) => inSection(d, section, today)), q), prefs.sort), [listed, section, today, q, prefs.sort]);
  const sel = useSelection(shown.map((d) => d.path));

  const pick = (s: Section) => { setPrefs({ section: s }); setSheet(false); window.scrollTo(0, 0); };
  const sections = <NotesNav listed={listed} section={section} today={today} prefs={prefs} setPrefs={setPrefs} pick={pick} />;
  const label = sectionLabel(section);
  const fixed = SECTIONS.some((s) => s.id === section);

  return (
    <div className={`notes-view${nav ? " has-nav" : ""}`}>
      {nav && <aside className="notes-nav" aria-label="Sections">{sections}</aside>}
      <div className="notes-list-col">
        <NotesHead tab="notes" sel={sel} newNote={section} />
        <div className="notes-bar">
          {nav
            ? <h2 className="notes-title" dir="auto">{label} <span className="muted">{shown.length}</span></h2>
            : (
              <button type="button" className="notes-pick" onClick={() => setSheet(true)} aria-haspopup="dialog">
                {fixed ? SECTION_ICON[section as FixedSection] : section.startsWith("tag:") ? <IconHash /> : <IconFolder />}
                <span className="clamp1" dir="auto">{label}</span> <span className="muted">{shown.length}</span>
                <IconChevronDown width={16} height={16} />
              </button>
            )}
          <Menu label={`Sort: ${SORTS.find((s) => s.id === prefs.sort)!.label}`} icon={<IconSort />}
            items={SORTS.map((s) => ({ label: `${s.id === prefs.sort ? "✓ " : ""}${s.label}`, run: () => setPrefs({ sort: s.id }) }))} />
        </div>
        <label className="search">
          <IconSearch />
          <input type="search" dir="auto" placeholder={`Filter ${fixed ? label.toLowerCase() : label}`} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter notes" />
          {q && <button type="button" className="search-clear" onClick={() => setQ("")} aria-label="Clear"><IconClose /></button>}
        </label>
        {shown.length ? (
          <ul className="card item-list nlist-rows">
            {shown.map((d) => <NoteLine key={d.path} d={d} sort={prefs.sort} sel={sel} />)}
          </ul>
        ) : (
          <div className="card empty">
            <p className="muted">{q.trim() ? "No note matches." : fixed ? EMPTY[section as FixedSection] : `Nothing in ${label}.`}</p>
          </div>
        )}
      </div>
      {sheet && <Sheet title="Show" onClose={() => setSheet(false)}>{sections}</Sheet>}
      <SelectBar sel={sel} />
    </div>
  );
}

/** One row, as Bear has them: the title and the date, then two lines of the note's text. */
function NoteLine({ d, sort, sel, current }: { d: Doc; sort: NoteSort; sel: Selection; current?: boolean }) {
  const text = d.sealed ? "Locked" : d.kind === "path" ? `Study path${d.excerpt ? " · " + d.excerpt : ""}` : d.excerpt;
  const inner = (
    <span className="nl-main">
      <span className="nl-top">
        <span className="nl-title clamp1" dir="auto">{d.title}</span>
        {d.private && <IconLock className="inline-icon" role="img" aria-label="Locked" aria-hidden={false} />}
        {d.pinned && <IconPin className="inline-icon pin-mark" role="img" aria-label="Pinned" aria-hidden={false} />}
        <span className="nl-date">{listDate(d, sort)}</span>
      </span>
      {text && <span className="nl-text clamp" dir="auto">{text}</span>}
    </span>
  );
  if (sel.on) {
    const on = sel.has(d.path);
    return (
      <li>
        <button type="button" className="item-row nlist-row picking" role="checkbox" aria-checked={on} onClick={() => sel.toggle(d.path)}>
          <span className={`pick${on ? " on" : ""}`} aria-hidden="true">{on && <IconCheck width={13} height={13} />}</span>
          {inner}
        </button>
      </li>
    );
  }
  return <li><a className="item-row nlist-row" href={docHref(d.path)} aria-current={current ? "page" : undefined}>{inner}</a></li>;
}

/** The sections, the tags and the folders: the left column, or the sheet on a phone. */
function NotesNav({ listed, section, today, prefs, setPrefs, pick }: {
  listed: Doc[]; section: Section; today: string; prefs: NotesPrefs; setPrefs: (p: Partial<NotesPrefs>) => void; pick: (s: Section) => void;
}) {
  const pins = usePinnedTags();
  const counts = useMemo(() => sectionCounts(listed, today), [listed, today]);
  const tree = useMemo(() => tagTree(listed, pins), [listed, pins]);
  const folders = useMemo(() => foldersOf(listed), [listed]);
  const toggle = (tag: string) => setPrefs({ open: prefs.open.includes(tag) ? prefs.open.filter((t) => t !== tag) : [...prefs.open, tag] });
  const item = (s: Section, icon: ReactNode, label: ReactNode, count: number, depth = 0, extra?: ReactNode) => (
    <div className="nn-row" style={depth ? { paddingInlineStart: depth * 18 } : undefined}>
      <button type="button" className="nn-item" aria-current={section === s ? "true" : undefined} onClick={() => pick(s)}>
        {icon}<span className="nn-label clamp1" dir="auto">{label}</span><span className="nn-count">{count}</span>
      </button>
      {extra || <span className="nn-fold-space" aria-hidden="true" />}
    </div>
  );
  const tagRows = (n: TagNode, depth: number, pinned = false): ReactNode => {
    const open = prefs.open.includes(n.tag);
    const fold = n.children.length > 0 && (
      <button type="button" className={`nn-fold${open ? " open" : ""}`} onClick={() => toggle(n.tag)} aria-expanded={open}
        aria-label={`${open ? "Hide" : "Show"} the tags under #${n.tag}`}><IconChevronDown width={14} height={14} /></button>
    );
    return (
      <div key={(pinned ? "p:" : "") + n.tag}>
        {item(`tag:${n.tag}`, pinned ? <IconPin width={18} height={18} /> : <IconHash />, pinned ? n.tag : n.name, n.count, depth, fold)}
        {open && n.children.map((c) => tagRows(c, depth + 1))}
      </div>
    );
  };
  return (
    <nav className="nn">
      <div className="nn-group">{SECTIONS.map((s) => <div key={s.id}>{item(s.id, SECTION_ICON[s.id], s.label, counts[s.id])}</div>)}</div>
      {(tree.pinned.length > 0 || tree.rest.length > 0) && (
        <div className="nn-group">
          <h3 className="nn-head">Tags</h3>
          {tree.pinned.map((n) => tagRows(n, 0, true))}
          {tree.rest.map((n) => tagRows(n, 0))}
        </div>
      )}
      {folders.length > 1 && (
        <div className="nn-group">
          <button type="button" className="nn-head nn-head-btn" aria-expanded={prefs.folders} onClick={() => setPrefs({ folders: !prefs.folders })}>
            Folders <IconChevronDown width={14} height={14} className={prefs.folders ? "open" : undefined} />
          </button>
          {prefs.folders && folders.map((f) => <div key={f.folder}>{item(`folder:${f.folder}`, <IconFolder />, f.folder || "Vault", f.count)}</div>)}
        </div>
      )}
    </nav>
  );
}
