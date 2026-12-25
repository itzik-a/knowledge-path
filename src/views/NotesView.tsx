/* #notes, organised like Bear (PLAN.md §31): sections (Notes, Today, Todo, Untagged, Locked, Other), tags as a tree,
   folders, and one list of rows with the note's text under its title. From 700 px of main area the sections are a
   column on the left; narrower, a button above the list opens them as a sheet. From 900 px (`pane`) a note opens in a
   third column beside the list: App renders this view for `#doc/<a note>` too, so the address stays the note's own.
   The note column is the page (it scrolls with the window, so the note page's floating Done, folding and Listen work
   as on its own page); the sections and the list are sticky columns that scroll by themselves. The logic is
   shared/notelist.ts. */
import { memo, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Doc } from "../../shared/index.ts";
import {
  filterNotes, foldersOf, inSection, isListed, listDate, notesLayout, SECTIONS, sectionCounts, sectionLabel, sortNotes, tagTree, toSection,
  type FixedSection, type NoteSort, type Section, type TagNode,
} from "../../shared/notelist.ts";
import { todayISO } from "../../shared/vault.ts";
import {
  IconCheck, IconCheckbox, IconChevronDown, IconClose, IconFolder, IconHash, IconLock, IconMore, IconNotes, IconPin, IconPlus, IconSearch, IconSun, IconJournal, IconGraph, IconCompose, IconBell, IconTrash, IconUnlock,
} from "../components/Icons";
import { BulkSheet, type BulkMode } from "../components/BulkSheet";
import { remindItem } from "../components/NoteRemind";
import { SwipeRow, type SwipeActs } from "../components/SwipeRow";
import { SelectBar, SelectButton, useSelection, type Selection } from "../components/Select";
import { Menu, Sheet, useMedia } from "../components/ui";
import { docHref, go } from "../lib/route";
import { PanesContext, usePanes } from "../lib/panes";
import { noteLock } from "../lib/notelock";
import { deleteDocs, setPinned } from "../state/actions";
import { bulkKinds } from "../state/bulk";
import { usePinnedTags } from "../state/tagpins";
import { readFile, useIndex } from "../state/store";
import { findSketch } from "../state/sketches";
import { useLocalImage } from "../state/images";
import { imageEmbeds } from "../../shared/images.ts";
import { parseSketch, sketchEmbeds, sketchMarkup } from "../../shared/sketch.ts";
import { DocPage, togglePrivate } from "./DocPage";
import { newNoteIn } from "./Notes";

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
  /** the tags shown (their heading folds them, like Folders) */
  tags: boolean;
  /** beside a note: the sections and list hidden, for a wide note */
  hideList: boolean;
}
const PREFS: NotesPrefs = { section: "notes", sort: "updated", open: [], folders: false, tags: true, hideList: false };

// one store for the list and the sidebar's sections (PLAN.md §33), so both follow a change
const PREFS_KEY = "knowledgePath.notesView";
let prefsNow: NotesPrefs = (() => { try { return { ...PREFS, ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") }; } catch { return PREFS; } })();
const prefSubs = new Set<() => void>();
export function setNotesPrefs(p: Partial<NotesPrefs>) {
  prefsNow = { ...prefsNow, ...p };
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefsNow)); } catch { /* ignore */ }
  prefSubs.forEach((f) => f());
}
export function useNotesPrefs() {
  const prefs = useSyncExternalStore((f) => { prefSubs.add(f); return () => prefSubs.delete(f); }, () => prefsNow);
  return [prefs, setNotesPrefs] as const;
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

export function NotesView({ nav, pane = false, open, sectionsFirst = false }: { nav: boolean; pane?: boolean; open?: string; sectionsFirst?: boolean }) {
  const ix = useIndex();
  const [prefs, setPrefs] = useNotesPrefs();
  const section = toSection(prefs.section);
  const [q, setQ] = useState("");
  // the launcher's Tags row (#notes/tags) opens the sections on a phone
  const panes = usePanes();
  // from 768 px with the whole sidebar, the sections and tags are in it under Notes (SideNotes), not a column here
  const wideScreen = useMedia("(min-width: 768px)");
  const inSide = !!panes && !panes.slim && wideScreen;
  const [sheet, setSheet] = useState(sectionsFirst && !nav && !inSide);
  const today = todayISO();

  const listed = useMemo(() => [...ix.docs.values()].filter(isListed), [ix]);
  const shown = useMemo(() => sortNotes(filterNotes(listed.filter((d) => inSection(d, section, today)), q), prefs.sort), [listed, section, today, q, prefs.sort]);
  const sel = useSelection(shown.map((d) => d.path));

  const pick = (s: Section) => { setPrefs({ section: s }); setSheet(false); window.scrollTo(0, 0); };
  const sections = <NotesNav listed={listed} section={section} today={today} prefs={prefs} setPrefs={setPrefs} pick={pick} />;
  const label = sectionLabel(section);
  const fixed = SECTIONS.some((s) => s.id === section);
  const hidden = pane && !!open && prefs.hideList;
  const showNav = nav && !inSide && !hidden;
  const [finding, setFinding] = useState(false);
  // a quick action's choices (a folder, a topic), for one note
  const [choose, setChoose] = useState<{ mode: BulkMode; path: string } | null>(null);
  const colPanes = useMemo(() => panes && { ...panes, list: { hidden, setHidden: (h: boolean) => setPrefs({ hideList: h }) } }, [panes, hidden, setPrefs]);

  // the open note's row in sight (a note opened from elsewhere, or by Back), without moving the page
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!pane || !open) return;
    const col = listRef.current, row = col?.querySelector<HTMLElement>(".nlist-row[aria-current]");
    if (!col || !row) return;
    const c = col.getBoundingClientRect(), r = row.getBoundingClientRect();
    if (r.top < c.top + 160 || r.bottom > c.bottom) col.scrollTop += r.top - c.top - c.height / 3;
  }, [pane, open, section]);

  return (
    <div className={`notes-view${showNav ? " has-nav" : ""}${pane ? " has-pane" : ""}${hidden ? " list-hidden" : ""}`}>
      {showNav && <aside className="notes-nav" aria-label="Sections">{sections}</aside>}
      {!hidden && <div className="notes-list-col" ref={listRef}>
        {/* Bear's head: the section (a button for the sections when they aren't beside it), ⋯ (sort, the journal, the
            graph, select), search, new note */}
        <div className="nlist-head" data-tauri-drag-region>
          {showNav || inSide
            ? <h1 className="notes-title" dir="auto">{label} <span className="muted">{shown.length}</span></h1>
            : (
              <button type="button" className="notes-pick" onClick={() => setSheet(true)} aria-haspopup="dialog">
                <span className="clamp1" dir="auto">{label}</span> <span className="muted">{shown.length}</span>
                <IconChevronDown width={16} height={16} />
              </button>
            )}
          {sel.on ? <SelectButton sel={sel} /> : (
            <div className="nlist-tools">
              <Menu label="Sort, journal, graph" icon={<IconMore />} items={[
                ...SORTS.map((x) => ({ label: x.label, checked: x.id === prefs.sort, run: () => setPrefs({ sort: x.id }) })),
                "-",
                { label: "Journal", icon: <IconJournal width={17} height={17} />, run: () => go("#notes/journal") },
                { label: "Graph", icon: <IconGraph width={17} height={17} />, run: () => go("#notes/graph") },
                "-",
                shown.length > 0 && { label: "Select notes", icon: <IconCheck width={17} height={17} />, run: sel.start },
              ]} />
              <button type="button" className={`icon-btn subtle${finding || q ? " on" : ""}`} aria-label="Search the notes" title="Search the notes" aria-pressed={finding || !!q}
                onClick={() => { if (finding || q) { setQ(""); setFinding(false); } else setFinding(true); }}><IconSearch width={19} height={19} /></button>
              <button type="button" className="icon-btn subtle" aria-label="New note" title="New note (N)" onClick={() => go(docHref(newNoteIn(section)))}><IconCompose /></button>
            </div>
          )}
        </div>
        {(finding || q) && (
          <label className="search">
            <IconSearch />
            <input type="search" dir="auto" autoFocus placeholder={`Search ${fixed ? label.toLowerCase() : label}`} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the notes"
              onKeyDown={(e) => { if (e.key === "Escape") { setQ(""); setFinding(false); } }} />
            {q && <button type="button" className="search-clear" onClick={() => setQ("")} aria-label="Clear"><IconClose /></button>}
          </label>
        )}
        {shown.length ? (
          <ul className="card item-list nlist-rows">
            {shown.map((d) => <NoteLine key={d.path} d={d} sort={prefs.sort} sel={sel} current={d.path === open} choose={(mode) => setChoose({ mode, path: d.path })} />)}
          </ul>
        ) : (
          <div className="card empty">
            <p className="muted">{q.trim() ? "No note matches." : fixed ? EMPTY[section as FixedSection] : `Nothing in ${label}.`}</p>
          </div>
        )}
      </div>}
      {pane && (
        <div className="note-col">
          {/* the note's ⋯ menu shows or hides the list (lib/panes.ts) */}
          {open ? <PanesContext.Provider value={colPanes}><DocPage key={open} path={open} /></PanesContext.Provider> : (
            <div className="note-col-empty">
              <svg className="note-col-logo" viewBox="8 6 48 45" aria-hidden="true">
                {/* the app icon's open book and spark, without its square */}
                <path d="M10 22c7-2.6 14-2.2 22 2v25c-8-4.2-15-4.6-22-2Z" fill="currentColor" opacity=".9" />
                <path d="M54 22c-7-2.6-14-2.2-22 2v25c8-4.2 15-4.6 22-2Z" fill="currentColor" opacity=".6" />
                <path d="M32 7.5l1.9 5.1 5.1 1.9-5.1 1.9L32 21.5l-1.9-5.1-5.1-1.9 5.1-1.9Z" fill="currentColor" />
              </svg>
              <p className="muted">No note open</p>
              <button type="button" className="btn sm" onClick={() => go(docHref(newNoteIn(section)))}><IconPlus /> New note</button>
            </div>
          )}
        </div>
      )}
      {sheet && <Sheet title="Show" onClose={() => setSheet(false)}>{sections}</Sheet>}
      {choose && <BulkSheet mode={choose.mode} paths={[choose.path]} onDone={() => setChoose(null)} onClose={() => setChoose(null)} />}
      <SelectBar sel={sel} />
    </div>
  );
}

/** A note's quick actions, behind its row (PLAN.md §60): Pin on one side; Remind, More and Delete on the other. */
function quickActs(d: Doc, sel: Selection, current: boolean, choose: (m: BulkMode) => void): SwipeActs {
  const k = bulkKinds([d.path]);
  return {
    lead: [{ label: d.pinned ? "Unpin" : "Pin", icon: <IconPin width={20} height={20} />, tone: "accent", run: () => setPinned(d.path, !d.pinned) }],
    trail: [
      { label: "Remind", icon: <IconBell width={20} height={20} />, tone: "quiet", run: remindItem(d).run },
      { label: "More", icon: <IconMore width={20} height={20} />, tone: "mid", menu: [
        k.lockable && !d.sealed && { label: !d.private ? "Lock" : noteLock() === "off" ? "Unlock…" : "Take the lock off…", icon: d.private ? <IconUnlock /> : <IconLock />, run: () => void togglePrivate(d.path, !!d.private) },
        k.movable && { label: "Move to folder…", icon: <IconFolder />, run: () => choose("folder") },
        k.topical && { label: "Add a topic…", icon: <IconPlus />, run: () => choose("topic-add") },
        "-",
        { label: "Select", icon: <IconCheck />, run: () => { sel.start(); sel.toggle(d.path); } },
      ] },
      { label: "Delete", icon: <IconTrash width={20} height={20} />, tone: "danger", run: () => void deleteDocs([d.path]).then((ok) => { if (ok && current) go("#notes"); }) },
    ],
  };
}

/** One row, as Bear has them: the title, two lines of the note's text, the date under them, and a picture of the
    note's first sketch or web image on the side. */
function NoteLine({ d, sort, sel, current = false, choose }: { d: Doc; sort: NoteSort; sel: Selection; current?: boolean; choose: (m: BulkMode) => void }) {
  const text = d.sealed ? "Locked" : d.kind === "path" ? `Study path${d.excerpt ? " · " + d.excerpt : ""}` : d.excerpt;
  const inner = (
    <>
      <span className="nl-main">
        <span className="nl-top">
          <span className="nl-title clamp1" dir="auto">{d.title}</span>
          {d.private && <IconLock className="inline-icon" role="img" aria-label="Locked" aria-hidden={false} />}
          {d.pinned && <IconPin className="inline-icon pin-mark" role="img" aria-label="Pinned" aria-hidden={false} />}
        </span>
        {text && <span className="nl-text clamp" dir="auto">{text}</span>}
        <span className="nl-date">{listDate(d, sort)}</span>
      </span>
      {!d.private && <NoteThumb body={d.body} />}
    </>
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
  return (
    <SwipeRow acts={() => quickActs(d, sel, current, choose)}>
      <a className="item-row nlist-row" href={docHref(d.path)} aria-current={current ? "page" : undefined}>{inner}</a>
    </SwipeRow>
  );
}

/** The note's first picture, sketch (drawn without its paper) or web image, as a small square; nothing when there's
    none. A picture shows only from this device's copy (the list never downloads one). Locked notes get none, so
    nothing of them shows in the list. */
const NoteThumb = memo(function NoteThumb({ body }: { body: string }) {
  const thumb = useMemo(() => {
    const at = (re: RegExp) => { const m = re.exec(body); return m ? m.index : Infinity; };
    const firstPic = imageEmbeds(body)[0];
    const firstSketch = at(/!\[\[[^\]\n]+\.svg(?:\|[^\]\n]*)?\]\]/i);
    const web = /!\[[^\]\n]*\]\((https:\/\/[^\s)]+)[^)\n]*\)/.exec(body);
    const order = [
      { k: "pic" as const, i: firstPic?.index ?? Infinity },
      { k: "sketch" as const, i: firstSketch },
      { k: "web" as const, i: web?.index ?? Infinity },
    ].filter((x) => Number.isFinite(x.i)).sort((x, y) => x.i - y.i);
    for (const { k } of order) {
      if (k === "pic") return { pic: firstPic!.target };
      if (k === "web") return { src: web![1] };
      const name = sketchEmbeds(body)[0];
      const p = name ? findSketch(name) : undefined;
      const svg = p ? readFile(p) : undefined;
      const s = svg ? parseSketch(svg) : null;
      if (s) return { svg: sketchMarkup({ ...s, paper: undefined }, "nl-thumb-svg") };
    }
    return null;
  }, [body]);
  if (!thumb) return null;
  if (thumb.pic) return <PicThumb target={thumb.pic} />;
  return thumb.svg != null
    ? <span className="nl-thumb sketch" aria-hidden="true" dangerouslySetInnerHTML={{ __html: thumb.svg }} />
    : <span className="nl-thumb" aria-hidden="true"><img src={thumb.src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={(e) => { (e.currentTarget.parentElement as HTMLElement).hidden = true; }} /></span>;
});

function PicThumb({ target }: { target: string }) {
  const url = useLocalImage(target);
  if (!url) return null;
  return <span className="nl-thumb" aria-hidden="true"><img src={url} alt="" decoding="async" /></span>;
}

/** The sections, the tags and the folders: the left column, or the sheet on a phone. */
function NotesNav({ listed, section, today, prefs, setPrefs, pick, side = false }: {
  listed: Doc[]; section?: Section; today: string; prefs: NotesPrefs; setPrefs: (p: Partial<NotesPrefs>) => void; pick: (s: Section) => void;
  /** in the main sidebar under its Notes link, which stands for the Notes section */
  side?: boolean;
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
    <nav className={side ? "nn side-notes" : "nn"} aria-label={side ? "Notes sections and tags" : undefined}>
      <div className="nn-group">{SECTIONS.filter((s) => !side || s.id !== "notes").map((s) => <div key={s.id}>{item(s.id, SECTION_ICON[s.id], s.label, counts[s.id])}</div>)}</div>
      {(tree.pinned.length > 0 || tree.rest.length > 0) && (
        <div className="nn-group">
          <button type="button" className="nn-head nn-head-btn" aria-expanded={prefs.tags} onClick={() => setPrefs({ tags: !prefs.tags })}>
            Tags <IconChevronDown width={14} height={14} className={prefs.tags ? "open" : undefined} />
          </button>
          {prefs.tags && tree.pinned.map((n) => tagRows(n, 0, true))}
          {prefs.tags && tree.rest.map((n) => tagRows(n, 0))}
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

/** Bear's sidebar: in Notes, with the whole sidebar, the sections and tags sit in it under the Notes link (PLAN.md §33).
    `onList`: the list is on screen (not the journal), so its section is marked and picking one stays here. */
export function SideNotes({ onList }: { onList: boolean }) {
  const ix = useIndex();
  const [prefs, setPrefs] = useNotesPrefs();
  const today = todayISO();
  const listed = useMemo(() => [...ix.docs.values()].filter(isListed), [ix]);
  const section = toSection(prefs.section);
  const pick = (s: Section) => {
    setPrefs({ section: s });
    if (!onList) go("#notes");
    else if (!location.hash.startsWith("#doc/")) window.scrollTo(0, 0);
  };
  return <NotesNav side listed={listed} section={onList ? section : undefined} today={today} prefs={prefs} setPrefs={setPrefs} pick={pick} />;
}
