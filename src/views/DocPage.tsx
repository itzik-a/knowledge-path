/* One file's page: a resource, a note, a journal entry, a study path, a habit, a recipe or a book's chapter (#doc/<path>). */
import { LineIcon } from "../components/LineIcons";
import { confirmAsk } from "../lib/confirm";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { kbBarBottom, listenDockTop, onKbBar, onListenDock } from "../lib/kbbar";
import { useNarrow } from "../lib/narrow";
import { resolve, topicIdOf, type Doc, type Index } from "../../shared/index.ts";
import { currentStage, extractTags, journalDate, onlyTags, journalPath, kindOf, parseHighlights, parseStages, parseSteps, STATUSES, todayISO, type Highlight, type Status, type Step } from "../../shared/vault.ts";
import { DocDates, DocRow, PersonAvatar, Progress, QuoteText, STATUS_LABEL, TYPE_ICON, TYPE_LABEL, TopicPicker } from "../components/bits";
import { IconBook, IconCheck, IconPlus, IconSpark, IconRecipe, IconBack, IconEdit, IconExternal, IconLock, IconMore, IconPin, IconUnlock, IconNext, IconQuote, IconRead, IconSketch, IconGraph, IconCards, IconPaperclip, IconSearch, IconListen, IconTrash } from "../components/Icons";
import { Markdown } from "../components/Markdown";
import { NoteBody } from "../components/NoteBody";
import { FindButton, FindHost, findItem } from "../components/FindBar";
import { ReadingButton } from "../components/ReadingPanel";
import { InfoButton } from "../components/NoteInfo";
import { ResourceSheet } from "../components/ResourceSheet";
import { Menu, Seg, useMedia, type MenuItem } from "../components/ui";
import { setFormatBar, useFormatBar } from "../lib/formatbar";
import { layoutItems, usePanes, type Panes } from "../lib/panes";
import { ReminderLine, remindItem } from "../components/NoteRemind";
import { versionsItem } from "../components/versionsItem";
import { PeriodLine, periodItem } from "../components/PeriodSheet";
import { WordsLine } from "../components/Words";
import { addDays, longDate, medDate } from "../lib/dates";
import { back, docHref, go, graphHref, tagHref, topicHref } from "../lib/route";
import { openSheet } from "../lib/sheets";
import { attachTo } from "../lib/attach";
import { addChapterHighlight, addHighlight, createResource, deleteDocs, editHighlight, inboxItem, makeBook, makeRecipe, pinItem, patchResource, retitle, setPinned, setStatus, setTopics } from "../state/actions";
import { acceptSuggestedTag, dismissSuggestions, summarise, summaryJob } from "../state/summary";
import { canReadLink, fetchArticle, fetchJob, savedArticle } from "../state/linkread";
import { tickPathStep } from "../state/roadmap";
import { videoOf } from "../../shared/video.ts";
import { VideoCard } from "../components/VideoCard";
import { readFile, useIndex, useVault } from "../state/store";
import { uploadNow } from "../state/sync";
import { isCard, readCards, setCard } from "../state/cards";
import { highlightKey } from "../../shared/bookimport.ts";
import { takeHighlight } from "../lib/hljump";
import { mb, usePdfState, type PdfState } from "../state/pdfs";
import { pickEpubFor } from "../state/epubs";
import { chapterOf, epubOf } from "../../shared/epubs.ts";
import { PageImage } from "../components/PageImage";
import { pageOf, pdfOf } from "../../shared/pdfs.ts";
import type { CardMap } from "../../shared/cards.ts";
import { pieceOf } from "../../shared/writing.ts";
import { WritingPanel } from "../components/writing/WritingPanel";
import { ReflectCard } from "../components/writing/Reflect";
import { canMakeCards } from "../../shared/cardmaker.ts";
import { amountText, habitIcon } from "../components/habits";
import { HabitPage } from "./Habits";
import { RecipePage } from "./Recipes";
import { TripPage } from "./Trips";
import { LockedBody } from "../components/PrivateNotes";
import { getPassphrase } from "../lib/passphrase";
import { setPrivate } from "../state/privacy";
import { bookOf, chaptersIn, isRsarchive, plainLinks, readingText, sectionsOf } from "../../shared/books.ts";
import { EpubButton, EpubStatus } from "../components/Epub";
import { makeEpubHere } from "../jobs/epubHere";
import { hubActive } from "../state/hubsync";
import { useHeldSelection } from "../lib/selection";
import { ageOf, lifeText, nameKey, sourcesOf, workTopics } from "../../shared/people.ts";
import { askProfile, profileJob } from "../state/people";
import { stopJob, useJob, wordsSoFar } from "../state/claudeJobs";
import { showToast } from "../lib/toast";
import { SelectBar, SelectButton, useSelection } from "../components/Select";
import { AboutLine, AuthorLine } from "../components/people";
import { ListenButton, useListenItem } from "../components/Listen";
import { RelatedCard, UnlinkedMentions } from "../components/Mentions";
import { aroundOf, type ExplainTarget } from "../components/Explain";
import { WordDrawer, type DrawerWord } from "../components/WordDrawer";
import { oneWord } from "../../shared/translate.ts";


export function DocPage({ path }: { path: string }) {
  return <><FindHost /><DocView path={path} /></>;
}

function DocView({ path }: { path: string }) {
  const ix = useIndex();
  const d = ix.docs.get(path);
  const kind = kindOf(path);
  if (kind === "journal") return <JournalPage path={path} d={d} ix={ix} />;
  // the food log has its own page (a day's file, or Me.md)
  if (kind === "food") return <Redirect to={/(\d{4}-\d{2}-\d{2})\.md$/.exec(path) ? `#nutrition/${/(\d{4}-\d{2}-\d{2})\.md$/.exec(path)![1]}` : "#nutrition"} />;
  if (!d) return <Missing path={path} />;
  if (d.kind === "topic") return <Redirect to={topicHref(topicIdOf(path))} />;
  if (d.kind === "resource") return <ResourcePage d={d} ix={ix} />;
  if (d.kind === "path") return <PathPage d={d} ix={ix} />;
  if (d.kind === "habit") return <HabitPage d={d} ix={ix} />;
  if (d.kind === "recipe") return <RecipePage d={d} ix={ix} />;
  if (d.kind === "trip") return <TripPage d={d} ix={ix} />;
  if (d.kind === "chapter") return <ChapterPage d={d} ix={ix} />;
  if (d.kind === "person") return <PersonPage d={d} ix={ix} />;
  return <NotePage d={d} ix={ix} />;
}

function Redirect({ to }: { to: string }) {
  useEffect(() => { location.replace(to); }, [to]);
  return null;
}

function Back({ fallback = "#home", icon = false }: { fallback?: string; icon?: boolean }) {
  return (
    <button type="button" className={`back link-row${icon ? " back-icon" : ""}`} onClick={() => back(fallback)} aria-label={icon ? "Back" : undefined}>
      <IconBack />{!icon && " Back"}
    </button>
  );
}

function Missing({ path }: { path: string }) {
  return (
    <>
      <Back />
      <div className="card empty">
        <h2>Not here</h2>
        <p className="muted">There's no <code>{path}</code> in the vault (it may have been removed or renamed on another device).</p>
        <a className="btn" href="#home">Go home</a>
      </div>
    </>
  );
}

export function LinkedFrom({ ix, path, skip, title = "Linked from" }: { ix: Index; path: string; skip?: (d: Doc) => boolean; title?: string }) {
  const from = (ix.backlinks.get(path) ?? []).map((p) => ix.docs.get(p)).filter((x): x is Doc => !!x && !skip?.(x));
  if (!from.length) return null;
  return (
    <section className="card">
      <h2>{title}</h2>
      <ul className="item-list">{from.map((x) => <DocRow key={x.path} d={x} ix={ix} />)}</ul>
    </section>
  );
}

/** Tags from the note's properties (`tags:`): those written in the text are already pills there, as in Bear. */
function Tags({ d }: { d: Doc }) {
  const inText = new Set(extractTags(d.body, {}));
  const tags = d.tags.filter((t) => !inText.has(t));
  if (!tags.length) return null;
  return <div className="chips">{tags.map((t) => <a key={t} className="hashtag-chip" href={tagHref(t)}>#{t}</a>)}</div>;
}

/** Tags Claude's summary suggested (from the library's own), as chips to tap, and Not these for every suggestion left. */
function Suggestions({ ix, d }: { ix: Index; d: Doc }) {
  const filed = new Set(ix.topicsOf.get(d.path) ?? []);
  const topicsLeft = (d.resource?.suggestedTopics ?? []).some((n) => {
    const t = [...ix.topics.values()].find((x) => x.name.toLowerCase() === n.toLowerCase() || x.id === n);
    return !!t && !filed.has(t.id);
  });
  const tags = (d.resource?.suggestedTags ?? []).filter((t) => !d.tags.includes(t));
  if (!tags.length && !topicsLeft) return null;
  return (
    <div className="chips suggest-tags">
      {tags.map((t) => (
        <button key={t} type="button" className="chip suggest" onClick={() => acceptSuggestedTag(d.path, t)} title="Suggested tag">
          <IconPlus width={13} height={13} /> <span dir="auto">#{t}</span>
        </button>
      ))}
      <button type="button" className="text-btn small" onClick={() => dismissSuggestions(d.path)}>Not these</button>
    </div>
  );
}

function Topics({ ix, d }: { ix: Index; d: Doc }) {
  const named = d.topicRefs.map((r) => {
    for (const id of ix.topicOrder) { const t = ix.topics.get(id)!; if (t.id.toLowerCase() === r.toLowerCase() || t.name.toLowerCase() === r.toLowerCase() || id.toLowerCase().endsWith("/" + r.toLowerCase())) return id; }
    return undefined;
  }).filter((x): x is string => !!x);
  const all = ix.topicsOf.get(d.path) ?? [];
  const fixed = all.filter((id) => !named.includes(id));
  return <TopicPicker value={named} onChange={(ids) => setTopics(d.path, ids)} fixed={fixed} suggested={d.resource?.suggestedTopics.map((n) => [...ix.topics.values()].find((t) => t.name.toLowerCase() === n.toLowerCase() || t.id === n)?.id ?? "") ?? []} />;
}

const attachItem = (note: string) => ({ label: "Attach a file", run: () => attachTo(note) });

/** Lock / unlock (private: true). On a new, empty note (or a journal day not written yet) it's locked before a word is typed. */
function PrivateButton({ path, on }: { path: string; on: boolean }) {
  const toggle = async () => {
    if (on) {
      if (await confirmAsk({ title: "Unlock this note?", body: "Its text and title are readable again on every device signed in to your vault, without the passphrase. The sync service still sees only encrypted text.", ok: "Unlock" })) void setPrivate(path, false);
    } else if (!getPassphrase()) openSheet({ kind: "private", then: path });
    else void setPrivate(path, true);
  };
  const label = on ? "Locked: readable only with your passphrase. Unlock" : "Lock: readable only with your passphrase";
  return (
    <button type="button" className={`icon-btn subtle${on ? " on" : ""}`} aria-pressed={on} aria-label={label} title={label} onClick={() => void toggle()}>
      {on ? <IconLock /> : <IconUnlock />}
    </button>
  );
}

/** Lock or unlock (the ⋯ menu's item; the top bar's padlock while a note is locked). */
export async function togglePrivate(path: string, on: boolean) {
  if (on) {
    if (await confirmAsk({ title: "Unlock this note?", body: "Its text and title are readable again on every device signed in to your vault, without the passphrase. The sync service still sees only encrypted text.", ok: "Unlock" })) void setPrivate(path, false);
  } else if (!getPassphrase()) openSheet({ kind: "private", then: path });
  else void setPrivate(path, true);
}

/** The ⋯ menu's items for a note, a person or a journal day, Bear's way (PLAN.md §33): what used to be a row of icons
    over the page, by group. `extra` goes after the page's own tools. */
function noteMenu({ d, path, sealed, listen, panes, wide, extra = [], end = [] }: {
  d?: Doc; path: string; sealed: boolean; listen: MenuItem | null; panes: Panes | null; wide: boolean; extra?: (MenuItem | false | null)[]; end?: (MenuItem | false | null)[];
}): (MenuItem | "-" | false | null | undefined)[] {
  const icon = (it: MenuItem | null | false, el: ReactNode) => it && { ...it, icon: el };
  return [
    !sealed && icon(findItem, <IconSearch />),
    icon(listen, <IconListen />),
    d && { label: "Show in graph", icon: <IconGraph />, run: () => go(graphHref(path)) },
    "-",
    d && { label: d.pinned ? "Unpin" : "Pin", icon: <IconPin />, run: () => setPinned(path, !d.pinned) },
    !sealed && { label: d?.private ? "Unlock…" : "Lock", icon: d?.private ? <IconUnlock /> : <IconLock />, run: () => void togglePrivate(path, !!d?.private) },
    !sealed && { label: "Add a sketch", icon: <IconSketch />, run: () => openSheet({ kind: "sketch", note: path }) },
    !sealed && icon(attachItem(path), <IconPaperclip />),
    versionsItem(path),
    ...extra,
    "-",
    ...layoutItems(panes, wide),
    "-",
    ...end,
  ];
}

/** Bear's BIU: shows or hides the format bar under the note (with a mouse, from 768 px; lib/formatbar.ts). */
function FormatToggle({ off }: { off?: boolean }) {
  const on = useFormatBar();
  const wide = useMedia("(min-width: 768px) and (pointer: fine)");
  if (off || !wide) return null;
  const label = on ? "Hide the format bar" : "Show the format bar";
  return (
    <button type="button" className={`icon-btn subtle biu${on ? " on" : ""}`} aria-pressed={on} aria-label={label} title={label} onClick={() => setFormatBar(!on)}>
      <span aria-hidden="true"><b>B</b><i>I</i><u>U</u></span>
    </button>
  );
}

/** Bear's bar over a note (PLAN.md §33): Back (hidden when the list is beside the note), the title once the page has
    scrolled past it, and the tools at its end, sticky at the top. */
function NoteTop({ title, left, tools, watch }: { title: string; left: ReactNode; tools: ReactNode; watch: RefObject<HTMLElement | null> }) {
  const [past, setPast] = useState(false);
  useEffect(() => {
    const el = watch.current;
    if (!el) return;
    // under the iPhone's top bar the bar sits lower
    const top = matchMedia("(max-width: 767px)").matches ? 110 : 56;
    const io = new IntersectionObserver(([e]) => setPast(!e.isIntersecting && e.boundingClientRect.top < top), { rootMargin: `-${top}px 0px 0px 0px` });
    io.observe(el);
    return () => io.disconnect();
  }, [watch]);
  return (
    <div className={`note-top${past ? " past" : ""}`} data-tauri-drag-region>
      {left}
      <span className="note-top-title clamp1" dir="auto" aria-hidden={!past}>{title}</span>
      <div className="head-tools">{tools}</div>
    </div>
  );
}

function useEditing(empty: boolean) {
  return useState(empty);
}

/** Edit / Done as an icon (a study path's steps): a pencil while reading, a check while editing; once it's scrolled out
    of sight, the same button floats at the bottom of the screen; ⌘E does it from the keyboard. */
function EditToggle({ editing, set, write }: { editing: boolean; set: (f: (x: boolean) => boolean) => void; write?: boolean }) {
  const label = editing ? "Done" : write ? "Write" : "Edit";
  const btn = useRef<HTMLButtonElement>(null);
  const [away, setAway] = useState(false);
  useEffect(() => {
    const el = btn.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setAway(!e.isIntersecting && e.boundingClientRect.top < 0));
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const toggle = () => {
    if (editing) uploadNow();
    set((x) => !x);
  };
  const latest = useRef(toggle);
  latest.current = toggle;
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== "e" || document.querySelector("dialog[open]")) return;
      e.preventDefault();
      latest.current();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
  return (
    <>
      <button ref={btn} type="button" className={`icon-btn subtle${editing ? " on" : ""}`} aria-pressed={editing} aria-label={label} title={`${label} (⌘E)`} onClick={toggle}>
        {editing ? <IconCheck /> : <IconEdit />}
      </button>
      {(away || editing) && createPortal(<FloatEdit editing={editing} label={label} onClick={toggle} />, document.body)}
    </>
  );
}

/** The floating Edit / Done (an icon): above the tab bar, and while typing beside the keyboard's floating formatting bar,
    so Done is one tap away; it keeps the editor's focus until it's tapped (the keyboard doesn't drop first). */
function FloatEdit({ editing, label, onClick }: { editing: boolean; label: string; onClick: () => void }) {
  const [y, setY] = useState<number | null>(null);
  const press = useRef<{ id: number; x: number; y: number } | null>(null);
  const tapped = useRef(0);
  useEffect(() => {
    const vv = window.visualViewport;
    const place = () => {
      const bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
      const tab = document.querySelector<HTMLElement>(".tabbar");
      const tabShown = !!tab && getComputedStyle(tab).display !== "none";
      // while the editor has focus: beside the keyboard's floating bar (above the keyboard, or the tab bar when it's
      // down), its bottom on the bar's bottom as the bar reports it (lib/kbbar.ts; the bar's last row is 48px too)
      const kbBottom = kbBarBottom();
      if (kbBottom != null) { setY(kbBottom - 48); return; }
      const y = bottom - (tabShown ? tab!.offsetHeight + 12 : 24) - 48;
      // above the reading-aloud dock while it shows (it covered the dock's close button)
      const dock = listenDockTop();
      setY(dock == null ? y : Math.min(y, dock - 12 - 48));
    };
    // the keyboard and its bar move for a moment after focus changes: follow them for a while
    let frame = 0, until = 0;
    const follow = () => { place(); if (performance.now() < until) frame = requestAnimationFrame(follow); };
    const kick = () => { until = performance.now() + 800; cancelAnimationFrame(frame); follow(); };
    kick();
    vv?.addEventListener("resize", kick);
    vv?.addEventListener("scroll", place);
    window.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", kick);
    document.addEventListener("focusin", kick);
    document.addEventListener("focusout", kick);
    const offBar = onKbBar(place);
    const offDock = onListenDock(kick);
    return () => {
      offBar();
      offDock();
      cancelAnimationFrame(frame);
      vv?.removeEventListener("resize", kick);
      vv?.removeEventListener("scroll", place);
      window.removeEventListener("scroll", place);
      window.removeEventListener("resize", kick);
      document.removeEventListener("focusin", kick);
      document.removeEventListener("focusout", kick);
    };
  }, [editing]);
  return (
    <button type="button" className={`edit-float${editing ? " on" : ""}`} aria-label={label} title={`${label} (⌘E)`}
      // `translate`, not `transform`: :active's `scale` would scale a transform's offset too, and the button jumped ~50px up
      // on a mouse press, so the release (and the click) missed it
      style={{ translate: `0 ${y ?? 0}px`, visibility: y == null ? "hidden" : undefined }}
      onPointerDown={(e) => { e.preventDefault(); press.current = e.pointerType === "mouse" ? null : { id: e.pointerId, x: e.clientX, y: e.clientY }; }}
      onPointerCancel={() => { press.current = null; }}
      onPointerUp={(e) => {
        // iOS doesn't follow a press whose pointerdown was cancelled (kept the editor's focus) with a click, so a touch
        // acts on lifting: still on the button and not moved like a swipe; the click that may follow is skipped
        const p = press.current;
        press.current = null;
        if (!p || p.id !== e.pointerId || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 12) return;
        const r = e.currentTarget.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
        e.preventDefault();
        tapped.current = performance.now();
        // the button may be gone when a click does follow: don't let it land on what was under it (a link in the note)
        const swallow = (ev: MouseEvent) => { ev.preventDefault(); ev.stopPropagation(); };
        window.addEventListener("click", swallow, { capture: true, once: true });
        setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 600);
        onClick();
      }}
      onMouseDown={(e) => e.preventDefault()} onClick={() => { if (performance.now() - tapped.current > 800) onClick(); }}>
      {editing ? <IconCheck /> : <IconEdit />}
    </button>
  );
}

// ── resource ──────────────────────────────────────────────────
function ResourcePage({ d, ix }: { d: Doc; ix: Index }) {
  const r = d.resource!;
  const [details, setDetails] = useState(false);
  const articlePath = typeof d.fm.article === "string" ? d.fm.article : undefined;
  const article = articlePath ? readFile(articlePath) : undefined;
  const [reading, setReading] = useState(false);
  const hls = parseHighlights(d.body);
  const toRecipe = () => { const to = makeRecipe(d.path); if (to) { history.replaceState(history.state, "", docHref(to)); window.dispatchEvent(new HashChangeEvent("hashchange")); } };
  const book = bookOf(d.fm);
  const canBook = isRsarchive(r.url);
  const video = videoOf(r.url);
  // Claude never reads rsarchive.org pages (its robots.txt); "Summarise" is for every other link, from this device
  const canSummarise = !!r.url && !canBook && r.enrich !== "pending";
  const sumJob = useJob(summaryJob(d.path));
  // a summary Claude wrote (`summarized:` date), not just the page's own description
  const aiSummary = !!d.fm.summarized;
  const pdf = pdfOf(d.fm);
  const pdfState = usePdfState(pdf);
  const epub = epubOf(d.fm);
  const epubState = usePdfState(epub);
  // Claude reads the link itself when the enricher saved nothing (PLAN.md §40): Ask, Save with Claude, Paste
  const canRead = canReadLink(d.path) && r.enrich !== "pending";
  const hasText = !!(article && savedArticle(d.path));
  const fetchJ = useJob(fetchJob(d.path));
  const canSave = canRead && !pdf && !video;
  const nudgeSave = canSave && !hasText && !fetchJ && (r.type === "article" || r.type === "paper" || r.type === "other");
  const paste = () => openSheet({ kind: "pasteArticle", path: d.path });

  return (
    <>
      <Back fallback="#library" />
      <section className="card res-head">
        <div className={`res-top${d.title.length > 40 ? " res-long" : ""}`}>
          {r.image && !video ? <PageImage className={`res-image${r.type === "book" ? " cover" : ""}`} src={r.image} /> : <span className="res-emoji" aria-hidden="true"><LineIcon name={TYPE_ICON[r.type]} size={30} /></span>}
          <div className="res-title">
            <span className="eyebrow">{TYPE_LABEL[r.type]}{r.site ? ` · ${r.site}` : ""}</span>
            <h1 className="display" dir="auto">{d.title}</h1>
            <AuthorLine ix={ix} d={d} extra={r.year} />
            <AboutLine ix={ix} d={d} />
            <DocDates d={d} />
            <ReminderLine d={d} />
            <PeriodLine d={d} />
          </div>
          <Menu label="More" icon={<IconMore />} items={[
            findItem,
            pinItem(d),
            versionsItem(d.path),
            remindItem(d),
            periodItem(d),
            inboxItem(d),
            { label: "Show in graph", run: () => go(graphHref(d.path)) },
            { label: "Edit details", run: () => setDetails(true) },
            r.url ? { label: "Copy link", run: () => void navigator.clipboard?.writeText(r.url!) } : null,
            r.url ? { label: "Fetch details again", run: () => patchResource(d.path, { enrich: "pending", enrichError: undefined }) } : null,
            canSummarise && !sumJob ? { label: aiSummary ? "Summarise again with Claude" : "Summarise with Claude", run: () => summarise(d.path) } : null,
            canRead ? { label: "Ask Claude about this link", run: () => openSheet({ kind: "askLink", path: d.path }) } : null,
            canSave && !fetchJ ? { label: hasText ? "Fetch the article again with Claude" : "Save the article with Claude", run: () => fetchArticle(d.path) } : null,
            canSave ? { label: hasText ? "Replace the article with pasted text" : "Paste the article", run: paste } : null,
            cardsItem(d),
            r.type === "book" && !epub && !pdf ? { label: "Add the EPUB…", run: () => pickEpubFor(d.path) } : null,
            canBook ? { label: book.state === "ready" || book.state === "failed" ? "Fetch the book again" : "Make it a book", run: () => makeBook(d.path) } : null,
            canBook && hubActive() ? { label: "Download as EPUB", run: () => void makeEpubHere(r.url!, d.title) } : null,
            canBook ? null : { label: "Make it a recipe", run: toRecipe },
            { label: "Delete", danger: true, run: async () => { if (await deleteDocs([d.path])) back("#library"); } },
          ]} />
        </div>
        <div className="btn-row">
          {pdf && !(pdfState.kind === "missing" && d.fm.pdfLocal) && <button type="button" className="btn primary sm" onClick={() => openSheet({ kind: "pdf", path: d.path })}><IconRead /> Read</button>}
          {epub && !(epubState.kind === "missing" && d.fm.epubLocal) && <button type="button" className="btn primary sm" onClick={() => openSheet({ kind: "epub", path: d.path })}><IconRead /> Read</button>}
          {r.url && <a className={`btn ${pdf || epub ? "" : "primary "}sm`} href={r.url} target="_blank" rel="noopener">Open <IconExternal /></a>}
          {article && <button type="button" className="btn sm" aria-pressed={reading} onClick={() => setReading((x) => !x)}><IconRead /> {reading ? "Close reader" : "Read here"}</button>}
          <button type="button" className="btn ghost sm" onClick={() => setDetails(true)}><IconEdit /> Details</button>
          {canSummarise && !aiSummary && !sumJob && <button type="button" className="btn ghost sm" onClick={() => summarise(d.path)}><IconSpark /> Summarise</button>}
          {canRead && <button type="button" className="btn ghost sm" onClick={() => openSheet({ kind: "askLink", path: d.path })}><IconSpark /> Ask</button>}
        </div>
        {pdf && <PdfStatus state={pdfState} fm={d.fm} />}
        {epub && <PdfStatus state={epubState} fm={d.fm} epub />}
        {r.enrich === "pending" && r.url && <p className="muted small">Fetching the details: they arrive after the next sync (a minute or two).</p>}
        {r.enrich === "failed" && !nudgeSave && <p className="muted small">Couldn't read the page{r.enrichError ? ` (${r.enrichError})` : ""}. Add the details by hand.</p>}
        {nudgeSave && (
          <div className="recipe-nudge">
            <span className="grow"><b>Nothing from the page was saved{r.enrich === "failed" && r.enrichError ? ` (${r.enrichError})` : ""}.</b> <span className="muted">Claude can open it and save the text, or paste it yourself, to read, highlight and ask about it here.</span></span>
            <button type="button" className="btn primary sm" onClick={() => fetchArticle(d.path)}><IconSpark /> Save it with Claude</button>
            <button type="button" className="btn ghost sm" onClick={paste}>Paste it</button>
          </div>
        )}
        {fetchJ && !fetchJ.error && <p className="muted small" role="status"><IconSpark className="spin-slow" /> {fetchJ.note ?? "Claude is opening the page…"}</p>}
        {fetchJ?.error && <p className="small" role="alert"><span className="form-error">{fetchJ.error}</span> <button type="button" className="text-btn" onClick={paste}>Paste it</button> <button type="button" className="text-btn" onClick={() => stopJob(fetchJ.key)}>Dismiss</button></p>}
        {sumJob && !sumJob.error && <p className="muted small" role="status"><IconSpark className="spin-slow" /> Claude is summarising it…</p>}
        {sumJob?.error && <p className="small" role="alert"><span className="form-error">Couldn't summarise it: {sumJob.error}</span> <button type="button" className="text-btn" onClick={() => stopJob(sumJob.key)}>Dismiss</button></p>}
        {canBook && !book.state && (
          <div className="recipe-nudge">
            <span className="grow"><b>This is on the Rudolf Steiner Archive.</b> <span className="muted">Make it a book to read and highlight it here, chapter by chapter (the text goes in the vault), or just get the EPUB (nothing is kept).</span></span>
            <button type="button" className="btn primary sm" onClick={() => makeBook(d.path)}><IconBook /> Make it a book</button>
            <EpubButton url={r.url!} title={d.title} />
          </div>
        )}
        {canBook && <EpubStatus url={r.url!} />}
        {book.state === "pending" && <p className="muted small">Fetching the book from rsarchive.org: it arrives after a sync, in a few minutes (a second a page).</p>}
        {book.state === "failed" && <p className="muted small">Couldn't make the book{book.error ? ` (${book.error})` : ""}. A contents page or a chapter of the edition you want works best as the link.</p>}
        {d.fm.recipe === true && !canBook && (
          <div className="recipe-nudge">
            <span className="grow"><b>There's a recipe on this page.</b> <span className="muted">Make it a recipe to scale it and cook from it.</span></span>
            <button type="button" className="btn primary sm" onClick={toRecipe}><IconRecipe /> Make it a recipe</button>
          </div>
        )}

        <div className="field">
          <span className="field-label">Status</span>
          <Seg<Status> className="wrap" label="Status" value={r.status} onChange={(s) => setStatus(d.path, s)} options={STATUSES.map((s) => ({ id: s, label: STATUS_LABEL[s] }))} />
        </div>
        <div className="field">
          <span className="field-label">Topics</span>
          <Topics ix={ix} d={d} />
          <Suggestions ix={ix} d={d} />
        </div>
      </section>

      {video && <VideoCard video={video} image={r.image} title={d.title} />}

      {r.summary && <SummaryCard d={d} summary={r.summary} />}

      {reading && article && <Reader text={article} url={r.url} from={d.path} title={d.title} onHighlight={(q) => addHighlight(d.path, q)} explain={canBook ? undefined : { path: d.path, title: d.title, highlight: true }} claude={!canBook} />}
      {book.state === "ready" && book.folder && <BookChapters ix={ix} folder={book.folder} url={r.url} title={d.title} note={book.error} />}

      <section className="card">
        <div className="card-head">
          <h2>My notes</h2>
        </div>
        <NoteBody path={d.path} body={d.body} hideHighlights placeholder="What I think, what I learned, questions… [[link]] anything." />
      </section>

      <Highlights path={d.path} hls={hls} pdf={!!pdf} epub={!!epub} />
      <LinkedFrom ix={ix} path={d.path} skip={(x) => x.kind === "chapter" && !!book.folder && x.path.startsWith(book.folder + "/")} />
      <UnlinkedMentions ix={ix} path={d.path} />
      <RelatedCard ix={ix} d={d} />
      <Tags d={d} />
      {details && <ResourceSheet path={d.path} onClose={() => setDetails(false)} />}
    </>
  );
}

/** Select a passage, press Highlight: `onHighlight` gets it, with the block id (^p12) of the paragraph it starts in.
    With `explain`, an Explain button beside it (not for rsarchive.org text, which never goes to Claude). */
/** Selecting text in a reading view: Highlight and Claude buttons; with `words`, one word selected opens the word
    drawer instead (PLAN.md §45; Claude in it only when `words.claude`, never on rsarchive.org text). */
function useHighlighter(onHighlight: ((quote: string, block?: string) => void) | null, explain?: Omit<ExplainTarget, "quote" | "around">, words?: { claude: boolean; book?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const { sel, buttonProps } = useHeldSelection(box, (s) => {
    const text = s.toString().trim();
    if (!text) return null;
    const at = s.anchorNode instanceof Element ? s.anchorNode : s.anchorNode?.parentElement;
    return { text, block: at?.closest("[data-block]")?.getAttribute("data-block") ?? undefined, around: explain || words ? aroundOf(s) : "" };
  });
  const clean = (t: string) => t.replace(/^\[\d[\w.]*\]\s*/, "");
  const single = words && sel ? oneWord(clean(sel.text)) : null;
  const [drawer, setDrawer] = useState<(DrawerWord & { block?: string }) | null>(null);
  useEffect(() => {
    if (!sel || !words) return;
    const w = oneWord(clean(sel.text));
    setDrawer(w ? { word: w, around: sel.around, block: sel.block } : null);
  }, [sel]); // eslint-disable-line react-hooks/exhaustive-deps
  // while the editor's keyboard bar shows, just above it (lib/kbbar.ts: the bar's bottom; its last row is 48px)
  const kb = useSyncExternalStore(onKbBar, kbBarBottom);
  const button = sel && !single && (onHighlight || explain) ? (
    <div className="hl-float text-actions" style={kb == null ? undefined : { top: 0, bottom: "auto", transform: `translate(-50%, ${kb - 48 - 12 - 46}px)` }}>
      {explain && (
        <button type="button" className={`btn ${onHighlight ? "" : "primary"}`} {...buttonProps((v) => openSheet({ kind: "explain", target: { ...explain, quote: clean(v.text), around: v.around } }))}>
          <IconSpark /> Claude
        </button>
      )}
      {onHighlight && (
        <button type="button" className="btn primary" {...buttonProps((v) => onHighlight(clean(v.text), v.block))}>
          <IconQuote /> Highlight
        </button>
      )}
    </div>
  ) : null;
  const shown = drawer && words ? (
    <WordDrawer key={drawer.word} w={drawer} book={words.book} claude={words.claude}
      onHighlight={onHighlight ? () => onHighlight(drawer.word, drawer.block) : undefined}
      onClose={() => { setDrawer(null); document.getSelection()?.removeAllRanges(); }} />
  ) : null;
  return { box, button: <>{button}{shown}</> };
}

/** Explain on a selection in a note's reading view (notes have no Highlight). */
function ExplainOnSelect({ target, children, off }: { target: Omit<ExplainTarget, "quote" | "around">; children: React.ReactNode; off?: boolean }) {
  const { box, button } = useHighlighter(null, off ? undefined : target);
  return <div ref={box}>{children}{button}</div>;
}

/** A saved link's summary, which can be read aloud. */
function SummaryCard({ d, summary }: { d: Doc; summary: string }) {
  const box = useRef<HTMLDivElement>(null);
  return (
    <section className="card">
      <div className="card-head">
        <h2>Summary</h2>
        <ListenButton root={box} listenKey={`${d.path}#summary`} title={`Summary: ${d.title}`} href={docHref(d.path)} label="Listen to the summary" />
      </div>
      <div ref={box}><p dir="auto">{summary}</p></div>
    </section>
  );
}

/** The saved article text. Select a passage and press Highlight to keep it. */
function Reader({ text, url, from, title, onHighlight, explain, claude }: { text: string; url?: string; from: string; title: string; onHighlight: (quote: string) => void; explain?: Omit<ExplainTarget, "quote" | "around">; claude: boolean }) {
  const { box, button } = useHighlighter(onHighlight, explain, { claude, book: title });
  return (
    <section className="card reader">
      <div className="card-head">
        <h2>Reader</h2>
        <span className="reader-tools">
          {url && <a className="link small" href={url} target="_blank" rel="noopener">Original <IconExternal /></a>}
          <ListenButton root={box} listenKey={from} title={title} href={docHref(from)} />
          <ReadingButton />
        </span>
      </div>
      <p className="muted small">Select a passage to save it as a highlight{explain ? " or ask Claude to explain it" : ""}; select one word for its meaning.</p>
      <div ref={box}><Markdown body={text} from={from} className="reader-text" /></div>
      {button}
    </section>
  );
}

// ── books ─────────────────────────────────────────────────────
/** A book's chapters on its saved link's page, by part; its EPUB on request. */
function BookChapters({ ix, folder, url, title, note }: { ix: Index; folder: string; url?: string; title: string; note?: string }) {
  const chapters = chaptersIn(ix, folder);
  return (
    <section className="card">
      <div className="card-head">
        <h2>Chapters{chapters.length ? <span className="muted"> · {chapters.length}</span> : null}</h2>
        {url && <EpubButton url={url} title={title} />}
      </div>
      {!chapters.length && <p className="muted small">The chapters are on their way: they come with the next sync.</p>}
      {note && <p className="muted small">{note}.</p>}
      {sectionsOf(chapters).map((s, i) => (
        <div key={s.heading ?? i} className="book-part">
          {s.heading && <h3 className="book-part-head" dir="auto">{s.heading}</h3>}
          <ol className="chapter-list">
            {s.chapters.map((c) => (
              <li key={c.path}>
                <a className="chapter-row" href={docHref(c.path)}>
                  <span className="grow" dir="auto">{c.title}</span>
                  {(c.chapter?.date || c.chapter?.place) && <span className="muted small">{[c.chapter.date ? medDate(c.chapter.date) : "", c.chapter.place].filter(Boolean).join(", ")}</span>}
                </a>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </section>
  );
}

/** A chapter of a book: its text to read and highlight (into the book's highlights), and the chapters either side. */
function ChapterPage({ d, ix }: { d: Doc; ix: Index }) {
  const info = d.chapter!;
  const home = info.book ? resolve(ix, info.book, d.path) : undefined;
  const homeDoc = home ? ix.docs.get(home) : undefined;
  const folder = d.path.slice(0, d.path.lastIndexOf("/"));
  const all = chaptersIn(ix, folder);
  const at = all.findIndex((c) => c.path === d.path);
  const prev = at > 0 ? all[at - 1] : undefined;
  const next = at >= 0 ? all[at + 1] : undefined;
  // Claude never reads rsarchive.org's text (its robots.txt), so a chapter from there has no Explain
  const fromRsarchive = isRsarchive(info.source) || isRsarchive(homeDoc?.resource?.url);
  const { box, button } = useHighlighter((q, block) => addChapterHighlight(d.path, q, block), fromRsarchive || !home ? undefined : { path: home, title: `${homeDoc?.title ?? ""}: ${d.title}`, highlight: false },
    { claude: !fromRsarchive, book: homeDoc?.title });
  useEffect(() => { window.scrollTo(0, 0); }, [d.path]);
  const meta = [info.date ? longDate(info.date) : "", info.place].filter(Boolean).join(", ");
  return (
    <>
      <Back fallback={home ? docHref(home) : "#library"} />
      <section className="card chapter-head">
        <span className="eyebrow">
          {homeDoc ? <a href={docHref(homeDoc.path)} dir="auto">{homeDoc.title}</a> : "Book"}
          {info.ga ? ` · GA ${info.ga}` : ""}{info.section ? ` · ${info.section}` : ""}
        </span>
        <h1 className="display" dir="auto">{d.title}</h1>
        {(meta || info.translator) && <p className="muted" dir="auto">{[meta, info.translator ? `Translated by ${info.translator}` : ""].filter(Boolean).join(" · ")}</p>}
        <ReminderLine d={d} />
        <div className="btn-row">
          {info.source && <a className="btn ghost sm" href={info.source} target="_blank" rel="noopener">rsarchive.org <IconExternal /></a>}
          {info.german && <a className="btn ghost sm" href={info.german} target="_blank" rel="noopener">German original <IconExternal /></a>}
          {!d.remind && <button type="button" className="btn ghost sm" onClick={remindItem(d).run}>Remind me…</button>}
        </div>
      </section>
      <section className="card reader">
        <div className="reader-tip">
          <p className="muted small">Select a passage to keep it with the book's highlights.</p>
          <FindButton />
          <ListenButton root={box} listenKey={d.path} title={d.title} href={docHref(d.path)} />
          <ReadingButton />
        </div>
        <div ref={box}><Markdown body={readingText(d.body)} from={d.path} className="reader-text" /></div>
        {button}
      </section>
      <nav className="chapter-nav" aria-label="Chapters">
        {prev ? <a className="chapter-nav-card" href={docHref(prev.path)}><span className="eyebrow"><IconBack /> Previous</span><span className="chapter-nav-label" dir="auto">{prev.title}</span></a> : <span />}
        {next ? <a className="chapter-nav-card next" href={docHref(next.path)}><span className="eyebrow">Next <IconNext /></span><span className="chapter-nav-label" dir="auto">{next.title}</span></a> : homeDoc ? <a className="chapter-nav-card next" href={docHref(homeDoc.path)}><span className="eyebrow">The end</span><span className="chapter-nav-label" dir="auto">Back to {homeDoc.title}</span></a> : <span />}
      </nav>
    </>
  );
}

function Highlights({ path, hls, pdf, epub }: { path: string; hls: Highlight[]; pdf?: boolean; epub?: boolean }) {
  useVault();
  const cards = readCards();
  const [adding, setAdding] = useState(false);
  const [edit, setEdit] = useState<number | null>(null);
  // opened from #books/highlights at one of them: scroll to it and mark it a moment
  useEffect(() => {
    const k = takeHighlight(path);
    const el = k ? document.getElementById(`hl-${k}`) : null;
    if (!el) return;
    el.scrollIntoView({ block: "center" });
    el.classList.add("hl-flash");
    const t = window.setTimeout(() => el.classList.remove("hl-flash"), 2400);
    return () => clearTimeout(t);
  }, [path]);
  return (
    <section className="card">
      <div className="card-head">
        <h2>Highlights{hls.length ? <span className="muted"> · {hls.length}</span> : null}</h2>
        {!adding && <button type="button" className="btn ghost sm" onClick={() => { setAdding(true); setEdit(null); }}><IconQuote /> Add</button>}
      </div>
      {adding && <HighlightForm onSave={(q, c) => { addHighlight(path, q, c); setAdding(false); }} onCancel={() => setAdding(false)} />}
      {!hls.length && !adding && <p className="muted small">Quotes and passages worth keeping. They come back in the daily review on Home.</p>}
      {hls.length > 0 && !adding && edit == null && <p className="muted small">Make any of them a flashcard with <IconCards width={15} height={15} className="inline-icon" />. Words marked <code>==like this==</code> are hidden on the card.</p>}
      <ul className="hl-list">
        {hls.map((h, i) => (
          <li key={`${h.start}-${h.quote.slice(0, 20)}`} id={`hl-${highlightKey(h.quote)}`}>
            {edit === i ? (
              <HighlightForm quote={h.quote} comment={h.comment} onSave={(q, c) => { editHighlight(path, h, q, c); setEdit(null); }} onCancel={() => setEdit(null)}
                onRemove={async () => { if (!(await confirmAsk({ title: "Delete this highlight?", body: h.quote.length > 140 ? h.quote.slice(0, 140) + "…" : h.quote }))) return; editHighlight(path, h, null); setEdit(null); }} />
            ) : (
              <div className="hl-row">
                <button type="button" className="hl" onClick={() => { setEdit(i); setAdding(false); }}>
                  <blockquote dir="auto"><QuoteText q={h.quote} /></blockquote>
                  {h.comment && !(pdf && /^\[\[[^\]]+\.pdf#page=\d+\|p\. \d+\]\]$/i.test(h.comment.trim())) && !(epub && /^\[\[[^\]]+\.epub#chapter=\d+\|[^\]]*\]\]$/i.test(h.comment.trim())) && <p className="muted small" dir="auto">{plainLinks(h.comment)}</p>}
                </button>
                {epub && chapterOf(h.comment) && <button type="button" className="btn ghost sm hl-page hl-chapter" onClick={() => openSheet({ kind: "epub", path, chapter: chapterOf(h.comment), find: h.quote })} aria-label={`Open the book at ${plainLinks(h.comment!)}`} title={plainLinks(h.comment!)}><span className="clamp1">{plainLinks(h.comment!).replace(/^.*\.epub#chapter=\d+\|?/, "")}</span></button>}
                {pdf && pageOf(h.comment) && <button type="button" className="btn ghost sm hl-page" onClick={() => openSheet({ kind: "pdf", path, page: pageOf(h.comment) })} aria-label={`Open the PDF at page ${pageOf(h.comment)}`}>p. {pageOf(h.comment)}</button>}
                <CardToggle path={path} quote={h.quote} cards={cards} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Where a PDF (or an EPUB) is: on this device, in the vault, or only on the device that added it. */
function PdfStatus({ state, fm, epub }: { state: PdfState; fm: Record<string, unknown>; epub?: boolean }) {
  const PDF = epub ? "EPUB" : "PDF";
  const bytes = epub ? fm.epubSize : fm.pdfSize;
  const size = typeof bytes === "number" ? ` · ${mb(bytes)}` : "";
  const text = state.kind === "loading" ? ""
    : state.kind === "here" ? (state.rec.local ? `${PDF}${size} · only on this device: it's bigger than the vault takes` : state.rec.uploaded ? `${PDF}${size} · on this device and in the vault` : `${PDF}${size} · on this device: it goes to the vault when the app is connected and online`)
    : state.kind === "vault" ? `${PDF}${size} · in the vault: downloaded the first time you read it here`
    : (epub ? fm.epubLocal : fm.pdfLocal) ? `${PDF}${size} · only on the device it was added on (too big for the vault)` : `${PDF}${size} · not in the vault yet: it goes once the device that added it is online and connected`;
  return text ? <p className="muted small">{text}</p> : null;
}

/** Make a highlight a flashcard, or stop it being one. */
function CardToggle({ path, quote, cards }: { path: string; quote: string; cards: CardMap }) {
  const on = isCard(quote, cards);
  const label = on ? "A flashcard: stop" : "Make it a flashcard";
  return (
    <button type="button" className={`icon-btn subtle${on ? " on" : ""}`} aria-pressed={on} aria-label={label} title={label} onClick={() => setCard(path, quote, !on)}>
      <IconCards />
    </button>
  );
}

function HighlightForm({ quote = "", comment = "", onSave, onCancel, onRemove }: { quote?: string; comment?: string; onSave: (q: string, c?: string) => void; onCancel: () => void; onRemove?: () => void }) {
  const [q, setQ] = useState(quote);
  const [c, setC] = useState(comment);
  function save(e: FormEvent) { e.preventDefault(); if (q.trim()) onSave(q.trim(), c.trim() || undefined); }
  return (
    <form className="form-grid sub-form" onSubmit={save}>
      <textarea className="text-input" dir="auto" rows={3} autoFocus placeholder="The quote or passage" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Quote" />
      <textarea className="text-input" dir="auto" rows={2} placeholder="My comment (optional)" value={c} onChange={(e) => setC(e.target.value)} aria-label="Comment" />
      <div className="btn-row">
        <button type="submit" className="btn primary sm" disabled={!q.trim()}>Save</button>
        <button type="button" className="btn ghost sm" onClick={onCancel}>Cancel</button>
        {onRemove && <button type="button" className="btn ghost sm danger" onClick={onRemove}>Delete</button>}
      </div>
    </form>
  );
}

// ── note ──────────────────────────────────────────────────────
export function TitleInput({ d }: { d: Doc }) {
  const [v, setV] = useState(d.title);
  useEffect(() => setV(d.title), [d.title]);
  const commit = () => {
    if (v.trim() && v.trim() !== d.title) { const next = retitle(d.path, v); if (next !== d.path) history.replaceState(history.state, "", docHref(next)); window.dispatchEvent(new HashChangeEvent("hashchange")); }
    else setV(d.title);
  };
  // a textarea, so a long title wraps onto more lines instead of running off the page (an <input> is one line); its height
  // follows its text (again when its width changes: a rotation, the sidebar), and a new line can't be typed or pasted
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    const fit = () => { el.style.height = "auto"; el.style.height = `${el.scrollHeight}px`; };
    fit();
    const ro = new ResizeObserver(fit); ro.observe(el);
    return () => ro.disconnect();
  }, [v]);
  return (
    <textarea ref={ref} rows={1} className={`title-input display${v.length > 48 ? " long" : ""}`} dir="auto" value={v} aria-label="Title" readOnly={d.sealed}
      onChange={(e) => setV(e.target.value.replace(/\s*[\r\n]+\s*/g, " "))} onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } if (e.key === "Escape") { setV(d.title); e.currentTarget.blur(); } }} />
  );
}

function NotePage({ d, ix }: { d: Doc; ix: Index }) {
  const narrow = useNarrow();
  const panes = usePanes();
  const titleRef = useRef<HTMLDivElement>(null);
  const listen = useListenItem({ body: d.body, listenKey: d.path, title: d.title, href: docHref(d.path) }, !d.sealed && !!d.body.trim());
  const tools = (
    <>
      {d.private && !d.sealed && <PrivateButton path={d.path} on />}
      <FormatToggle off={!!d.sealed} />
      <InfoButton path={d.path} body={d.sealed ? "" : d.body} created={d.created} updated={d.updated} links={<>
        <LinkedFrom ix={ix} path={d.path} />
        <UnlinkedMentions ix={ix} path={d.path} />
        {!d.sealed && <RelatedCard ix={ix} d={d} />}
      </>} />
      <Menu label="More" icon={<IconMore />} items={noteMenu({ d, path: d.path, sealed: !!d.sealed, listen, panes, wide: !narrow,
        extra: [remindItem(d), periodItem(d), cardsItem(d), !d.sealed && findLinksItem(d.path)],
        end: [inboxItem(d), { label: "Delete", danger: true, icon: <IconTrash />, run: async () => { if (await deleteDocs([d.path])) back("#notes"); } }] })} />
    </>
  );
  return (
    <>
      <NoteTop title={d.title} left={<Back fallback="#notes" icon />} tools={tools} watch={titleRef} />
      <section className="card note-card-main">
        <div className="note-head">
          <div className="grow">
            <div ref={titleRef}><TitleInput d={d} /></div>
            <ReminderLine d={d} />
            <PeriodLine d={d} />
            <WordsLine d={d} />
            {pieceOf(d.fm) && <WritingPanel d={d} ix={ix} />}
            {typeof d.fm.exercise === "string" && <a className="link" href={`#train/exercises/${encodeURIComponent(d.fm.exercise)}`}>The exercise in Training</a>}
          </div>
        </div>
        <div className="body-wrap">
          {d.sealed ? <LockedBody /> : <ExplainOnSelect target={{ path: d.path, title: d.title }}><NoteBody path={d.path} body={d.body} autoFocus={!d.body.trim() || onlyTags(d.body)} wordCount={false} formatBar placeholder="Write… [[ links a note or topic, # adds a tag." /></ExplainOnSelect>}
        </div>
        {/* Bear's tags at the end of the note: the topics, then the text's #tags */}
        <div className="note-foot">
          <Topics ix={ix} d={d} />
          <Tags d={d} />
        </div>
      </section>
    </>
  );
}

/** More → Find links in this note: the pages it names without linking them. */
const findLinksItem = (path: string) => ({ label: "Find links in this note", run: () => openSheet({ kind: "mentions", path }) });
/** Make flashcards with Claude (not from locked-and-sealed pages or rsarchive.org links). */
const cardsItem = (d: Doc, stage?: number) => (canMakeCards(d) ? { label: "Make flashcards with Claude…", run: () => openSheet({ kind: "makeCards", path: d.path, stage }) } : null);

// ── person ────────────────────────────────────────────────────
function PersonPage({ d, ix }: { d: Doc; ix: Index }) {
  const p = d.person!;
  const life = lifeText(p);
  const age = ageOf(p);
  const works = useMemo(() => byYear(ix, ix.people.works.get(d.path) ?? []), [ix, d.path]);
  const about = useMemo(() => byYear(ix, ix.people.about.get(d.path) ?? []), [ix, d.path]);
  const listed = new Set([...works, ...about].map((x) => x.path));
  const clash = ix.people.clashes.get(d.path);
  const through = workTopics(ix, d.path);
  const sel = useSelection([...works, ...about].map((x) => x.path));
  const details = () => openSheet({ kind: "person", path: d.path });
  const narrow = useNarrow();
  const panes = usePanes();
  const titleRef = useRef<HTMLDivElement>(null);
  const listen = useListenItem({ body: d.body, listenKey: d.path, title: d.title, href: docHref(d.path) }, !d.sealed && !!d.body.trim());
  const tools = (
    <>
      {d.private && !d.sealed && <PrivateButton path={d.path} on />}
      <FormatToggle off={!!d.sealed} />
      <InfoButton path={d.path} body={d.sealed ? "" : d.body} created={d.created} updated={d.updated} links={<>
        <LinkedFrom ix={ix} path={d.path} title="Mentioned in" skip={(x) => listed.has(x.path)} />
        <UnlinkedMentions ix={ix} path={d.path} />
        {!d.sealed && <RelatedCard ix={ix} d={d} />}
      </>} />
      <Menu label="More" icon={<IconMore />} items={noteMenu({ d, path: d.path, sealed: !!d.sealed, listen, panes, wide: !narrow,
        extra: [{ label: "Edit details", icon: <IconEdit />, run: details }, remindItem(d), cardsItem(d), !d.sealed && findLinksItem(d.path)],
        end: [{ label: "Delete", danger: true, icon: <IconTrash />, run: async () => { if (await deleteDocs([d.path])) back("#people"); } }] })} />
    </>
  );
  return (
    <>
      <NoteTop title={d.title} left={<Back fallback="#people" icon />} tools={tools} watch={titleRef} />
      <section className="card note-card-main person-card">
        <div className="note-head">
          <button type="button" className="avatar-btn" onClick={details} aria-label="Edit details" title="Edit details"><PersonAvatar d={d} big /></button>
          <div className="grow">
            <div ref={titleRef}><TitleInput d={d} /></div>
            {(life || p.role) && (
              <p className="person-life" dir="auto">
                {life && <span>{life}</span>}
                {age != null && <span className="muted"> · {p.died ? `died aged ${age}` : `aged ${age}`}</span>}
                {p.role && <span className="muted"> · {p.role}</span>}
              </p>
            )}
            {d.aliases.length > 0 && <p className="muted small" dir="auto">Also known as {d.aliases.join(", ")}</p>}
            {!life && !p.role && <button type="button" className="link-btn small" onClick={details}>Add life dates, role and other names</button>}
            <ReminderLine d={d} />
          </div>
        </div>
        <div className="body-wrap">
          {d.sealed ? <LockedBody /> : <ExplainOnSelect target={{ path: d.path, title: d.title }}><NoteBody path={d.path} body={d.body} wordCount={false} formatBar placeholder="Who they were, their ideas, what to read… [[ links a note, # adds a tag." /></ExplainOnSelect>}
        </div>
        <div className="note-foot">
          <Topics ix={ix} d={d} />
          {through.length > 0 && (
            <p className="muted small through-works">Through their works: {through.map((id) => <a key={id} className="chip quiet" href={topicHref(id)} dir="auto">{ix.topics.get(id)?.name ?? id}</a>)}</p>
          )}
          <Tags d={d} />
        </div>
      </section>
      {!d.sealed && <ProfileCard d={d} />}
      {!d.sealed && <SourcesCard d={d} ix={ix} />}
      {clash && (
        <div className="card notice warn" role="status">
          <p><strong>{clash.length === 1 ? "A name" : "Names"} shared with someone else:</strong> {clash.join(", ")}. Saved links by {clash.length === 1 ? "that name" : "those names"} aren't counted as either person's works. Give one of them a different name in Details.</p>
        </div>
      )}
      {(works.length > 0 || about.length > 0) && (
        <section className="card">
          <div className="card-head"><h2>Works <span className="muted">· {works.length}</span></h2><SelectButton sel={sel} /></div>
          {works.length > 0
            ? <ul className="item-list">{works.map((x) => <DocRow key={x.path} d={x} ix={ix} showTopics sel={sel} />)}</ul>
            : <p className="muted small">No saved links by them yet. Links whose author is {d.title}{d.aliases.length ? ` (or ${d.aliases.join(", ")})` : ""} show up here.</p>}
          {about.length > 0 && (
            <>
              <h3 className="sub-head">About them <span className="muted">· {about.length}</span></h3>
              <ul className="item-list">{about.map((x) => <DocRow key={x.path} d={x} ix={ix} showTopics sel={sel} />)}</ul>
            </>
          )}
        </section>
      )}
      <SelectBar sel={sel} />
    </>
  );
}

/** Claude's profile: offered on an empty page; while it's being written, a note saying so; a failure, with Try again. */
function ProfileCard({ d }: { d: Doc }) {
  const job = useJob(profileJob(d.path));
  if (job?.error) return (
    <div className="card notice warn" role="status">
      <p><strong>Claude couldn't write the profile:</strong> {job.error}</p>
      <div className="btn-row"><button type="button" className="btn sm" onClick={() => void askProfile(d.path)}>Try again</button><button type="button" className="btn ghost sm" onClick={() => stopJob(job.key)}>Dismiss</button></div>
    </div>
  );
  if (job) return (
    <div className="card notice profile-wait" role="status">
      <p><IconSpark className="spin-slow" /> Claude is writing a profile of {d.title}{job.chars ? ` (${wordsSoFar(job.chars)})` : ""}. It goes on this page when it's done; keep the app open.</p>
      <div className="btn-row"><button type="button" className="btn ghost sm" onClick={() => stopJob(job.key)}>Stop</button></div>
    </div>
  );
  if (d.body.trim()) return null;
  return (
    <section className="card profile-offer">
      <h2><IconSpark /> Write a profile with Claude</h2>
      <p className="muted">Who they were, their ideas and works, how they compare, for and against, and sources, linked to what's already in your library. One request from this device, only when you ask.</p>
      <button type="button" className="btn primary sm" onClick={() => void askProfile(d.path)}><IconSpark /> Write a profile</button>
    </section>
  );
}

/** Works the note's Sources list names that aren't in the library yet, each with Save (a saved link by that author). */
function SourcesCard({ d, ix }: { d: Doc; ix: Index }) {
  const items = useMemo(() => {
    const have = new Set([...ix.docs.values()].filter((x) => x.kind === "resource").map((x) => nameKey(x.title)));
    return sourcesOf(d.body).filter((s) => !have.has(nameKey(s.title)) && ![...have].some((h) => h.startsWith(nameKey(s.title) + " ")));
  }, [ix, d.body]);
  if (!items.length) return null;
  const topics = ix.topicsOf.get(d.path) ?? [];
  return (
    <section className="card">
      <div className="card-head"><h2>To read <span className="muted">· {items.length}</span></h2></div>
      <p className="muted small">From the Sources on this page, not in your library yet.</p>
      <ul className="item-list">
        {items.map((s) => (
          <li key={s.line} className="item-row static">
            <span className="thumb glyph" aria-hidden="true"><LineIcon name={s.url ? "link" : "book"} /></span>
            <span className="item-main">
              <span className="item-title" dir="auto">{s.title}</span>
              {(s.author || s.year) && <span className="item-meta" dir="auto">{[s.author, s.year].filter(Boolean).join(" · ")}</span>}
            </span>
            <button type="button" className="btn sm" onClick={() => { createResource({ title: s.title, url: s.url, type: s.url ? "site" : "book", author: s.url ? undefined : s.author, topics, status: "saved" }); showToast(`Saved “${s.title}”`); }}><IconPlus width={14} height={14} /> Save</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Saved links by year (oldest first, no year last), then title. */
function byYear(ix: Index, paths: string[]): Doc[] {
  const year = (x: Doc) => { const m = /-?\d{1,4}/.exec(x.resource?.year ?? ""); return m ? Number(m[0]) : Infinity; };
  return paths.map((p) => ix.docs.get(p)).filter((x): x is Doc => !!x).sort((a, b) => year(a) - year(b) || a.title.localeCompare(b.title));
}

// ── journal ───────────────────────────────────────────────────
function JournalPage({ path, d, ix }: { path: string; d?: Doc; ix: Index }) {
  const date = journalDate(path) ?? todayISO();
  const today = todayISO();
  const body = d?.body ?? "";
  const narrow = useNarrow();
  const panes = usePanes();
  const titleRef = useRef<HTMLDivElement>(null);
  const sealed = !!d?.sealed;
  const listen = useListenItem({ body, listenKey: path, title: longDate(date), href: docHref(path) }, !sealed && !!body.trim());
  const tools = (
    <>
      <div className="day-nav">
        <a className="icon-btn subtle" href={docHref(journalPath(addDays(date, -1)))} aria-label="Day before" title="Day before"><IconBack /></a>
        {date !== today && <a className="btn ghost sm" href={docHref(journalPath(today))}>Today</a>}
        <a className="icon-btn subtle" href={docHref(journalPath(addDays(date, 1)))} aria-label="Day after" title="Day after"><IconNext /></a>
      </div>
      {d?.private && !sealed && <PrivateButton path={path} on />}
      <FormatToggle off={sealed} />
      <InfoButton path={path} body={sealed ? "" : body} created={d?.created} updated={d?.updated} links={d && <LinkedFrom ix={ix} path={path} />} />
      <Menu label="More" icon={<IconMore />} items={noteMenu({ d, path, sealed, listen, panes, wide: !narrow,
        extra: d ? [remindItem(d), cardsItem(d), !sealed && findLinksItem(path), !sealed && !d.private && { label: "Writing coach…", run: () => openSheet({ kind: "coach", path }) }] : [],
        end: d ? [{ label: "Delete this entry", danger: true, icon: <IconTrash />, run: () => void deleteDocs([path], `the entry for ${longDate(date)}`) }] : [] })} />
    </>
  );
  return (
    <>
      <NoteTop title={longDate(date)} left={<a className="back link-row" href="#notes/journal"><IconBack /> Journal</a>} tools={tools} watch={titleRef} />
      <section className="card note-card-main">
        <div className="note-head">
          <div className="grow">
            <span className="eyebrow">{date === today ? "Today" : date === addDays(today, -1) ? "Yesterday" : "Journal"}</span>
            <div ref={titleRef}><h1 className="display">{longDate(date)}</h1></div>
            {d && <ReminderLine d={d} />}
          </div>
        </div>
        <HabitsThatDay ix={ix} date={date} />
        {!sealed && <ReflectCard path={path} date={date} />}
        <div className="body-wrap">
          {sealed ? <LockedBody /> : <ExplainOnSelect off={!d} target={{ path, title: longDate(date) }}><NoteBody key={path} path={path} body={body} autoFocus={!body.trim()} wordCount={false} formatBar
            placeholder="How was today? What did you read, think, notice? [[Stoicism]] puts this entry under that topic." /></ExplainOnSelect>}
        </div>
        {d && (
          <div className="note-foot">
            <Topics ix={ix} d={d} />
            <Tags d={d} />
          </div>
        )}
      </section>
    </>
  );
}

/** What I logged that day, read-only (logging happens on Home and the habit's page). */
function HabitsThatDay({ ix, date }: { ix: Index; date: string }) {
  const done = [...ix.docs.values()].filter((h) => h.kind === "habit").flatMap((h) => {
    const e = h.log?.find((x) => x.date === date);
    return e ? [{ h, e }] : [];
  }).sort((a, b) => a.h.title.localeCompare(b.h.title));
  if (!done.length) return null;
  return (
    <div className="chips habits-day" aria-label="Habits logged this day">
      {done.map(({ h, e }) => (
        <a key={h.path} className="chip" href={docHref(h.path)}>
          <LineIcon name={habitIcon(h)} size={16} className="inline-glyph" /> <span dir="auto">{h.title}</span>{e.amount != null && <span className="muted">{amountText(h, e.amount)}</span>}
        </a>
      ))}
    </div>
  );
}

// ── study path ────────────────────────────────────────────────
function PathPage({ d, ix }: { d: Doc; ix: Index }) {
  const steps = parseSteps(d.body);
  const done = steps.filter((s) => s.done).length;
  const [editing, setEditing] = useEditing(steps.length <= 1 && !steps[0]?.text);
  const pct = steps.length ? Math.round((done / steps.length) * 100) : 0;
  const desc = typeof d.fm.description === "string" ? d.fm.description : undefined;
  const { intro, stages } = parseStages(d.body);
  const cur = stages.length ? currentStage(stages) : -1;
  return (
    <>
      <Back fallback="#paths" />
      <section className="card">
        <div className="note-head">
          <div className="grow">
            <span className="eyebrow">{stages.length ? "Roadmap" : "Study path"}</span>
            <TitleInput d={d} />
            {desc && <p className="muted" dir="auto">{desc}</p>}
            <ReminderLine d={d} />
          </div>
          <Menu label="More" icon={<IconMore />} items={[
            findItem,
            pinItem(d),
            versionsItem(d.path),
            remindItem(d),
            { label: editing ? "Show steps" : "Edit steps", run: () => setEditing((x) => !x) },
            cardsItem(d, cur >= 0 ? cur : undefined),
            { label: "Delete", danger: true, run: async () => { if (await deleteDocs([d.path])) back("#topics"); } },
          ]} />
        </div>
        <Topics ix={ix} d={d} />
        {steps.length > 0 && (
          <div className="path-progress">
            <Progress value={pct} />
            <span className="muted small">
              {stages.length > 0 && done < steps.length && <><a href={`#stage-${cur}`} onClick={(e) => { e.preventDefault(); document.getElementById(`stage-${cur}`)?.scrollIntoView({ behavior: "smooth", block: "start" }); }} dir="auto">Now: {stages[cur].title}</a> · </>}
              {done} of {steps.length} done
            </span>
          </div>
        )}
      </section>
      <section className="card">
        <div className="card-head">
          <h2>{stages.length ? "Stages" : "Steps"}</h2>
          <EditToggle editing={editing} set={setEditing} />
        </div>
        {editing ? (
          <>
            <p className="muted small">One step per line: <code>- [ ] [[Meditations]]: books 2–4</code>. Type <code>[[</code> to pick a resource or note. A <code>## Heading</code> starts a stage.</p>
            <NoteBody path={d.path} body={d.body} autoFocus />
          </>
        ) : (
          <>
            {intro && <Markdown body={intro} from={d.path} />}
            {stages.length ? (
              <div className="stages">
                {stages.map((st, i) => {
                  const n = st.steps.filter((s) => s.done).length;
                  const all = st.steps.length > 0 && n === st.steps.length;
                  return (
                    <section key={i} id={`stage-${i}`} className={`stage${i === cur && !all ? " current" : ""}${all ? " done" : ""}`}>
                      <div className="stage-head">
                        {st.title ? <h3 dir="auto">{st.title}</h3> : <span />}
                        {st.steps.length > 0 && <span className="muted small stage-count">{all ? <><IconCheck width={12} height={12} /> Done</> : `${n} of ${st.steps.length}`}</span>}
                      </div>
                      {st.text && <Markdown body={st.text} from={d.path} />}
                      {st.steps.length > 0 && <StepList d={d} ix={ix} steps={st.steps} />}
                    </section>
                  );
                })}
              </div>
            ) : <StepList d={d} ix={ix} steps={steps} />}
          </>
        )}
      </section>
      <LinkedFrom ix={ix} path={d.path} />
      <UnlinkedMentions ix={ix} path={d.path} />
    </>
  );
}

function StepList({ d, ix, steps }: { d: Doc; ix: Index; steps: Step[] }) {
  return (
    <ol className="steps-list">
      {steps.map((s) => {
        const target = s.link ? resolve(ix, s.link, d.path) : undefined;
        const td = target ? ix.docs.get(target) : undefined;
        const rest = s.text.replace(/\[\[[^\]]+\]\]:?\s*/, "").trim();
        return (
          <li key={s.line} className={s.done ? "done" : undefined}>
            <label className="step-check"><input type="checkbox" className="task-box" checked={s.done} onChange={() => tickPathStep(d.path, s.line)} aria-label={`Done: ${td?.title ?? s.text}`} /></label>
            <div className="step-main">
              {td ? (
                <a href={docHref(td.path)} className="step-link" dir="auto">
                  {td.resource && <LineIcon name={TYPE_ICON[td.resource.type]} size={15} className="inline-glyph" />}{td.title}
                  {td.resource && td.resource.status !== "saved" && <span className="muted small"> · {STATUS_LABEL[td.resource.status]}</span>}
                </a>
              ) : s.link ? <span dir="auto">{s.link}</span> : null}
              {(rest || !s.link) && <span className={s.link ? "muted small" : undefined} dir="auto">{s.link ? rest : s.text}</span>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export { Topics as DocTopics, Tags as DocTags };
