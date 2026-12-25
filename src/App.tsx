import { FileViewer } from "./components/Attachments";
import { ImageViewer } from "./components/Images";
import { Fragment, Suspense, useEffect, useMemo, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { lazyPart, reopenSheet } from "./lib/lazy";
import { Boundary } from "./components/Boundary";
import { inbox, pinnedDocs } from "../shared/index.ts";
import { kindOf } from "../shared/vault.ts";
import { docIcon, docLabel } from "./components/bits";
import { LineIcon } from "./components/LineIcons";
import { CaptureSheet } from "./components/CaptureSheet";
import { ConfirmDialog } from "./components/Confirm";
import { useLocalState, useMedia } from "./components/ui";
import { DataPill, DataSheet } from "./components/DataSheet";
import { PanesContext } from "./lib/panes";
import { HabitSheet } from "./components/HabitSheet";
import { TimerStartSheet } from "./components/TimerStartSheet";
import { AskSheet } from "./components/AskSheet";
import { AskLinkSheet, PasteArticleSheet } from "./components/LinkRead";
import { PersonSheet } from "./components/PersonSheet";
import { PeriodSheet } from "./components/PeriodSheet";
import { RemindSheet } from "./components/NoteRemind";
import { IconChevronDown, IconMore, IconPlus, IconSearch, IconSidebar, IconSpark } from "./components/Icons";
import { DEST, DESTS, destOf } from "./lib/nav";
import { useTabs } from "./state/tabs";
import { ATTENTION, More, type NavCounts } from "./views/More";
import { SearchDialog } from "./components/SearchDialog";
import type { WordStart } from "./components/WordView";
import { Toast } from "./components/Toast";
import { ListenDock } from "./components/Listen";
import { MentionsSheet } from "./components/Mentions";
import { ClaudeKeySheet } from "./components/ClaudeKey";
import { ExplainSheet } from "./components/Explain";
import { RecipeAskSheet } from "./components/RecipeAskSheet";
import { CardDraftSheet } from "./components/CardDraft";
import { CoachSheet } from "./components/writing/CoachSheet";
import { PassageSheet, RebuildSheet } from "./components/writing/WritingSheets";
import { RoadmapSheet } from "./components/Roadmap";
import { BookingSheet, PlaceSheet, TripDaySheet, TripSheet } from "./components/TripSheets";
import { LegsSheet } from "./components/LegsSheet";

// loaded on first use (main.tsx fetches the small ones once the app is idle); lazyPart reloads onto a new
// version when an app left open since an older one asks for a file the deploy removed (src/lib/lazy.ts)
// the Shortcuts sheet lists the editor's own keys and slash commands, so it brings the editor's code (CodeMirror) with it
const ShortcutsSheet = lazyPart(() => import("./components/ShortcutsSheet").then((m) => ({ default: m.ShortcutsSheet })));
const SketchSheet = lazyPart(() => import("./components/SketchSheet").then((m) => ({ default: m.SketchSheet })));
const VersionsSheet = lazyPart(() => import("./components/Versions").then((m) => ({ default: m.VersionsSheet })));
const CookMode = lazyPart(() => import("./components/CookMode").then((m) => ({ default: m.CookMode })));
const SitMode = lazyPart(() => import("./components/SitMode").then((m) => ({ default: m.SitMode })));
const Training = lazyPart(() => import("./workout/Training"));
const Finance = lazyPart(() => import("./finance/Finance"));
const PdfReader = lazyPart(() => import("./components/PdfReader").then((m) => ({ default: m.PdfReader })));
const EpubReader = lazyPart(() => import("./components/EpubReader").then((m) => ({ default: m.EpubReader })));
const SitDock = lazyPart(() => import("./components/SitMode").then((m) => ({ default: m.SitDock })));
const Nutrition = lazyPart(() => import("./views/Nutrition"));
const NutritionSheets = lazyPart(() => import("./components/nutrition/sheets").then((m) => ({ default: m.NutritionSheets })));
const NUTRITION_SHEETS = new Set(["foodAdd", "foodLine", "foodPick", "foodMe", "myFood"]);
import { TopicSheet } from "./components/TopicSheet";
import { docHref, readHash, tagHref, type Route } from "./lib/route";
import { NoteLockSheet, NotesGate } from "./components/NoteLock";
import { PrivateSheet } from "./components/PrivateNotes";
import { closeSheetReq, currentSheet, openSheet, useSheet } from "./lib/sheets";
import { readDraft, sharedKey } from "./lib/draft";
import { showToast } from "./lib/toast";
import { goSheet } from "./lib/unsaved";
import { useSit } from "./state/sit";
import { useVault } from "./state/store";
import { ReadingButton } from "./components/ReadingPanel";
import { iconOf, logoOf, useAccent } from "./state/appearance";
import { usePinnedTags } from "./state/tagpins";
import { syncNow } from "./state/sync";
import { DocPage } from "./views/DocPage";
import { Habits } from "./views/Habits";
import { Home } from "./views/Home";
import { Inbox } from "./views/Inbox";
import { Library } from "./views/Library";
import { Recipes } from "./views/Recipes";
import { Trips } from "./views/Trips";
import { Paths } from "./views/Paths";
import { People } from "./views/People";
import { Shopping, shoppingLeft } from "./views/Shopping";
import { ShoppingSheet } from "./components/ShoppingSheet";
import { SHOPPING_PATH } from "../shared/shopping.ts";
import { Notes, TagPage } from "./views/Notes";
import { NotesView, setNotesPrefs, SideNotes, useNotesLayout, useNotesPrefs } from "./views/NotesView";
import { Books } from "./views/Books";
import { Review, useDueCount } from "./views/Review";
import { Writing } from "./views/Writing";
import { Topics } from "./views/Topics";
import { Ask } from "./views/Ask";
import { RemindersPage, remindRows } from "./views/NoteReminders";
import { useWaiting } from "./state/feed";
import { TRAIN_SECTIONS, TrainSettingsIcon, trainHref, trainRoute } from "./workout/nav";
import { useRun } from "./workout/state/run";
import { FIN_SECTIONS, FinSettingsIcon, finHref, finRoute } from "./finance/nav";

const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

export function App() {
  // nothing of the app without the notes kept on this device: a page made now could go over one that's there
  return useVault().failed ? <NotRead /> : <Shell />;
}

/** The notes kept on this device couldn't be read (state/store.ts init): nothing was changed; try again. */
function NotRead() {
  return (
    <div className="card boundary" role="alert">
      <p><b>Your notes on this device couldn't be opened.</b> <span className="muted">Nothing was changed. This usually passes: try again, or close the app fully and open it.</span></p>
      <button type="button" className="btn primary sm" onClick={() => location.reload()}>Try again</button>
    </div>
  );
}

function Shell() {
  const [route, setRoute] = useState<Route>(readHash);
  const { ready, index: ix } = useVault();
  const accent = useAccent();
  const sheet = useSheet();
  // a session timer (its clock runs from src/state/sit.ts, loaded here, even with its screen closed)
  const hasSit = !!useSit();

  useEffect(() => {
    const on = () => setRoute((prev) => {
      const next = readHash();
      if (next.view !== prev.view || next.sub !== prev.sub) window.scrollTo(0, 0);
      return next;
    });
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  // after a reload onto a new version (src/lib/lazy.ts): open what was being opened. Else say when something typed in the
  // + sheet waits (the phone closed the app before it was saved, src/lib/draft.ts)
  useEffect(() => {
    if (!ready) return;
    reopenSheet();
    if (!currentSheet() && readDraft()) showToast("You typed something that isn't saved yet", { label: "Open", run: () => openSheet({ kind: "capture", init: {} }) });
  }, [ready]);

  // #capture?url=…&title=…&text=… from the bookmarklet or a shared link
  useEffect(() => {
    if (route.view !== "capture" || !ready) return;
    const p = route.params;
    void goSheet({ kind: "capture", init: { url: p.get("url") ?? undefined, title: p.get("title") ?? undefined, text: p.get("text") ?? undefined } });
    history.replaceState(history.state, "", "#inbox");
    setRoute(readHash());
  }, [route, ready]);

  // from 768 px: the sidebar narrowed to a rail of icons, or not (per device)
  const [sideSlim, setSideSlim] = useLocalState<boolean>("knowledgePath.sideSlim", false);
  const notesCols = useNotesLayout(sideSlim);
  // wide enough, a note opens beside the Notes list (PLAN.md §31); one key for the list and its notes keeps the list as it was
  const notePane = notesCols.pane && route.view === "doc" && !!route.sub && kindOf(route.sub) === "note";
  const notesKeep = notePane || (notesCols.pane && route.view === "notes" && (!route.sub || route.sub === "tags"));
  const toggleSide = () => setSideSlim((c) => !c);
  const panes = useMemo(() => ({ slim: sideSlim, setSlim: setSideSlim }), [sideSlim, setSideSlim]);
  // in Notes, the sections and tags sit in the sidebar under its Notes link (PLAN.md §33)
  const notesList = notePane || (route.view === "notes" && route.sub !== "journal" && route.sub !== "graph");
  const sideNotes = useMedia("(min-width: 768px)") && !sideSlim && (notesList || (route.view === "notes" && route.sub === "journal"));
  const [{ section: notesSection }] = useNotesPrefs();

  // ⌘K search, ⌘\ the sidebar, N new, ? shortcuts
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); void goSheet({ kind: "search" }); return; }
      if ((e.metaKey || e.ctrlKey) && e.key === "\\" && matchMedia("(min-width: 768px)").matches) { e.preventDefault(); setSideSlim((c) => !c); return; }
      if (typing(e.target) || e.metaKey || e.ctrlKey || e.altKey || document.querySelector("dialog[open]")) return;
      if (location.hash.startsWith("#train/play")) return; // the player's own keys (Space, ← →)
      if (e.key === "n") { e.preventDefault(); openSheet({ kind: "capture", init: {} }); }
      else if (e.key === "?") { e.preventDefault(); openSheet({ kind: "shortcuts" }); }
      else if (e.key === "/" && !location.hash.startsWith("#train/exercises")) { e.preventDefault(); openSheet({ kind: "search" }); }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  // the place the page belongs to (src/lib/nav.ts): marks the sidebar's link and the iPhone's tab
  const here = destOf(route);
  const tabs = useTabs();
  const train = route.view === "train" ? trainRoute(route.sub) : null;
  const fin = route.view === "finance" ? finRoute(route.sub) : null;
  const run = useRun();
  const toBuy = ready ? shoppingLeft(ix.docs.get(SHOPPING_PATH)?.body) : 0;
  const feedWaiting = useWaiting().length;
  const waiting = (ready ? inbox(ix).length : 0) + feedWaiting;
  const dueCards = useDueCount();
  // one-time reminders that rang and wait to be cleared (PLAN.md §20)
  const toClear = ready ? remindRows(ix).rung.length : 0;
  const counts: NavCounts = { inbox: waiting, review: dueCards, reminders: toClear, shopping: toBuy };
  const behindMore = ATTENTION.some((id) => !tabs.includes(id) && (counts[id] ?? 0) > 0);
  const pinned = ready ? pinnedDocs(ix) : [];
  const pinnedTags = usePinnedTags();
  // the sections the user folded or unfolded, away from how each starts (More starts folded, the rest open)
  const [sideFlipped, setSideFlipped] = useLocalState<string[]>("knowledgePath.sideFolded", []);
  const sideFold: SideFold = { flipped: sideFlipped, toggle: (id) => setSideFlipped((c) => c.includes(id) ? c.filter((x) => x !== id) : [...c, id]) };
  const onCaptureClose = () => {
    closeSheetReq();
    // opened by the bookmarklet in its own little window: send it and close
    if (window.name === "kp" && window.opener) void syncNow().finally(() => window.close());
  };

  if (train?.view === "play") {
    return (
      <>
        <Boundary><Suspense fallback={null}><Training sub={route.sub} /></Suspense></Boundary>
        <Toast />
        <ConfirmDialog />
      </>
    );
  }

  return (
    <PanesContext.Provider value={panes}>
    <div className={`shell${sideSlim ? " side-slim" : ""}`}>
      <aside className="sidebar" data-tauri-drag-region>
        <div className="side-top">
          <a className="brand" href="#home" aria-label="Knowledge Hub, home" title={sideSlim ? "Home" : undefined}>
            <img src={logoOf(accent)} alt="" width={30} height={30} />
            <span>Knowledge Hub</span>
          </a>
          <button type="button" className="icon-btn subtle side-toggle" onClick={toggleSide} aria-expanded={!sideSlim}
            aria-label={sideSlim ? "Show the sidebar (⌘\\)" : "Hide the sidebar (⌘\\)"} title={sideSlim ? "Show the sidebar (⌘\\)" : "Hide the sidebar (⌘\\)"}><IconSidebar /></button>
        </div>
        {/* Bear's quiet row of icons: add, search, Aa, and the sync cloud at its end */}
        <div className="side-actions">
          <button type="button" className="icon-btn subtle" onClick={() => openSheet({ kind: "capture", init: {} })} aria-label="Add (N)" title="Add (N)"><IconPlus width={20} height={20} /></button>
          <button type="button" className="icon-btn subtle" onClick={() => openSheet({ kind: "search" })} aria-label="Search (⌘K)" title="Search (⌘K)"><IconSearch width={19} height={19} /></button>
          <ReadingButton className="icon-btn subtle" />
          <span className="grow" />
          <DataPill onOpen={() => openSheet({ kind: "data" })} />
        </div>
        <div className="side-scroll">
          <nav className="side-nav side-main" aria-label="Sections">
            {DESTS.filter((d) => d.group === "main").map(({ id, label, href, Icon }) => {
              const n = counts[id] ?? 0;
              return (
                <Fragment key={id}>
                  <a href={href} title={sideSlim ? label + (n ? ` (${n})` : "") : undefined}
                    onClick={id === "notes" && sideNotes ? () => setNotesPrefs({ section: "notes" }) : undefined}
                    aria-current={here === id && !(id === "notes" && sideNotes && notesList && notesSection !== "notes") ? "page" : undefined}><Icon /><span>{label}</span>{n > 0 && <span className="badge">{n}</span>}</a>
                  {id === "notes" && sideNotes && <SideNotes onList={notesList} />}
                </Fragment>
              );
            })}
          </nav>
          <SideSection id="more" title="More" className="side-nav" fold={sideFold} closedFirst
            items={DESTS.filter((d) => d.group === "more").map(({ id, label, href, Icon }) => {
              const n = counts[id] ?? 0;
              return { key: id, on: here === id, count: n, link: <a href={href} aria-current={here === id ? "page" : undefined}><Icon /><span>{label}</span>{n > 0 && <span className="badge">{n}</span>}</a> };
            })} />
          {(pinned.length > 0 || pinnedTags.length > 0) && (
            <SideSection id="pinned" title="Pinned" count={pinned.length + pinnedTags.length} fold={sideFold}>
              {pinned.map((d) => (
                <a key={d.path} href={docHref(d.path)} aria-current={route.view === "doc" && route.sub === d.path ? "page" : undefined}>
                  <span className="side-emoji" aria-hidden="true"><LineIcon name={docIcon(d)} size={17} /></span><span className="clamp1" dir="auto">{docLabel(d)}</span>
                </a>
              ))}
              {pinnedTags.map((tag) => (
                <a key={"#" + tag} href={tagHref(tag)} aria-current={route.view === "tag" && route.sub === tag ? "page" : undefined}>
                  <span className="side-emoji muted" aria-hidden="true">#</span><span className="clamp1 grow" dir="auto">{tag}</span>
                  <span className="side-count">{ix.tags.get(tag)?.length ?? 0}</span>
                </a>
              ))}
            </SideSection>
          )}
          <SideSection id="training" title="Training" className="side-nav" fold={sideFold}
            items={[
              ...TRAIN_SECTIONS.map(({ id, label, Icon }) => {
                const on = !!train && train.view === id;
                return { key: id || "today", on, link: <a href={trainHref(id)} aria-current={on ? "page" : undefined}><Icon /><span>{label}</span></a> };
              }),
              { key: "settings", on: train?.view === "settings", link: <a href={trainHref("settings")} aria-current={train?.view === "settings" ? "page" : undefined}><TrainSettingsIcon /><span>Training settings</span></a> },
            ]} />
          <SideSection id="finance" title="Finance" className="side-nav" fold={sideFold}
            items={[
              ...FIN_SECTIONS.map(({ id, label, Icon }) => {
                const on = !!fin && fin.view === id;
                return { key: id || "overview", on, link: <a href={finHref(id)} aria-current={on ? "page" : undefined}><Icon /><span>{label}</span></a> };
              }),
              { key: "settings", on: fin?.view === "settings", link: <a href={finHref("settings")} aria-current={fin?.view === "settings" ? "page" : undefined}><FinSettingsIcon /><span>Finance settings</span></a> },
            ]} />
        </div>
      </aside>

      <header className="topbar" data-tauri-drag-region>
        <a className="brand" href="#home" aria-label="Knowledge Hub, home">
          <img src={iconOf(accent)} alt="" width={28} height={28} />
          <span>Knowledge Hub</span>
        </a>
        <div className="top-actions">
          <DataPill onOpen={() => openSheet({ kind: "data" })} />
          <ReadingButton />
          <a className="icon-btn subtle" href="#ask" aria-label="Ask the vault"><IconSpark width={20} height={20} /></a>
          <button type="button" className="icon-btn subtle" onClick={() => openSheet({ kind: "search" })} aria-label="Search"><IconSearch width={20} height={20} /></button>
        </div>
      </header>

      <main className={`main view-${route.view} flat${train ? ` tv-${train.view === "exercises" ? "catalog" : train.view || "today"}${train.rest ? " t-sub" : ""}` : ""}`}
        key={train ? `train/${train.view}` : notesKeep ? "notes-view" : `${route.view}/${route.sub ?? ""}`}>
        {run && (
          <a className="resume-bar" href={trainHref("play", run.workoutId)}>
            <span className="resume-dot" />
            <span><b>{run.workoutName || "Workout"}</b> {run.done ? "is waiting to be saved" : "in progress"}</span>
            <span className="resume-go">{run.done ? "Review" : "Resume"}</span>
          </a>
        )}
        {!ready ? null
          : train ? <Boundary><Suspense fallback={null}><Training sub={route.sub} /></Suspense></Boundary>
          : fin ? <Boundary><Suspense fallback={null}><Finance sub={route.sub} /></Suspense></Boundary>
          : route.view === "topics" ? <Topics sub={route.sub} />
          : route.view === "library" ? <Library />
          : route.view === "notes" ? <Notes sub={route.sub} nav={notesCols.nav} pane={notesCols.pane} />
          : route.view === "inbox" ? <Inbox sub={route.sub} />
          : route.view === "habits" ? <Habits />
          : route.view === "recipes" ? <Recipes />
          : route.view === "trips" ? <Trips />
          : route.view === "paths" ? <Paths />
          : route.view === "people" ? <People />
          : route.view === "shopping" ? <Shopping />
          : route.view === "books" ? <Books sub={route.sub} />
          : route.view === "nutrition" ? <Boundary><Suspense fallback={null}><Nutrition sub={route.sub} /></Suspense></Boundary>
          : route.view === "writing" ? <Writing sub={route.sub} />
          : route.view === "review" ? <Review of={route.params.get("of") ?? undefined} />
          : route.view === "reminders" ? <RemindersPage />
          : route.view === "more" ? <More counts={counts} />
          : route.view === "ask" ? <Ask params={route.params} />
          : route.view === "tag" && route.sub ? <TagPage tag={route.sub} />
          : notePane ? <NotesView nav={notesCols.nav} pane open={route.sub} />
          : route.view === "doc" && route.sub ? <DocPage path={route.sub} />
          : <Home />}
      </main>

      <button type="button" className="fab" onClick={() => openSheet({ kind: "capture", init: {} })} aria-label="Add a link or note"><IconPlus width={22} height={22} /></button>

      <Toast />
      <ConfirmDialog />
      <NotesGate />
      {sheet?.kind === "capture" && <CaptureSheet key={sharedKey(sheet.init)} init={sheet.init} onClose={onCaptureClose} />}
      {sheet?.kind === "topic" && <TopicSheet id={sheet.id} parent={sheet.parent} onClose={closeSheetReq} />}
      {sheet?.kind === "habit" && <HabitSheet key={sheet.path ?? "new"} path={sheet.path} topics={sheet.topics} title={sheet.title} onClose={closeSheetReq} />}
      {/* a row may open another sheet as the dialog closes: close only the search */}
      {sheet?.kind === "search" && <SearchDialog key={sheet.word ? JSON.stringify(sheet.word) : "search"} word={sheet.word as WordStart | undefined} onClose={() => { if (currentSheet()?.kind === "search") closeSheetReq(); }} />}
      {sheet?.kind === "data" && <DataSheet onClose={closeSheetReq} section={sheet.section} />}
      {sheet?.kind === "private" && <PrivateSheet then={sheet.then} onClose={closeSheetReq} />}
      {sheet?.kind === "noteLock" && <NoteLockSheet pass={sheet.pass} then={sheet.then} onClose={closeSheetReq} />}
      {sheet?.kind === "shortcuts" && <Boundary quiet onClose={closeSheetReq}><Suspense fallback={null}><ShortcutsSheet onClose={closeSheetReq} section={sheet.section} /></Suspense></Boundary>}
      {sheet?.kind === "ask" && <AskSheet key={sheet.path} path={sheet.path} onClose={closeSheetReq} />}
      {sheet?.kind === "askLink" && <AskLinkSheet key={sheet.path} path={sheet.path} onClose={closeSheetReq} />}
      {sheet?.kind === "pasteArticle" && <PasteArticleSheet key={sheet.path} path={sheet.path} onClose={closeSheetReq} />}
      {sheet?.kind === "mentions" && <MentionsSheet key={sheet.path} path={sheet.path} onClose={closeSheetReq} />}
      {sheet?.kind === "versions" && <Boundary><Suspense fallback={null}><VersionsSheet key={sheet.path} path={sheet.path} onClose={closeSheetReq} /></Suspense></Boundary>}
      {sheet?.kind === "claudeKey" && <ClaudeKeySheet onClose={closeSheetReq} />}
      {sheet?.kind === "explain" && <ExplainSheet key={sheet.target.quote} target={sheet.target} onClose={closeSheetReq} />}
      {sheet?.kind === "recipeAsk" && <RecipeAskSheet text={sheet.text} topics={sheet.topics} onClose={closeSheetReq} />}
      {sheet?.kind === "coach" && <CoachSheet key={sheet.path} path={sheet.path} onClose={closeSheetReq} />}
      {sheet?.kind === "rebuild" && <RebuildSheet key={sheet.path} path={sheet.path} onClose={closeSheetReq} />}
      {sheet?.kind === "passage" && <PassageSheet key={sheet.path} path={sheet.path} onClose={closeSheetReq} />}
      {sheet?.kind === "makeCards" && <CardDraftSheet key={sheet.path} path={sheet.path} stage={sheet.stage} onClose={closeSheetReq} />}
      {sheet?.kind === "roadmap" && <RoadmapSheet key={sheet.topic} topic={sheet.topic} onClose={closeSheetReq} />}
      {sheet?.kind === "timer" && <TimerStartSheet key={sheet.path} path={sheet.path} onClose={closeSheetReq} />}
      {sheet?.kind === "shop" && <ShoppingSheet key={sheet.path} path={sheet.path} onClose={closeSheetReq} />}
      {sheet?.kind === "person" && <PersonSheet key={sheet.path} path={sheet.path} onClose={closeSheetReq} />}
      {sheet?.kind === "period" && <PeriodSheet key={sheet.path} path={sheet.path} onClose={closeSheetReq} />}
      {sheet?.kind === "remind" && <RemindSheet key={sheet.path} path={sheet.path} onClose={closeSheetReq} />}
      {sheet?.kind === "trip" && <TripSheet key={sheet.path ?? "new"} path={sheet.path} title={sheet.title} onClose={closeSheetReq} />}
      {sheet?.kind === "place" && <PlaceSheet key={`${sheet.path}:${sheet.line ?? "new"}:${sheet.key ?? ""}`} path={sheet.path} line={sheet.line} keyOf={sheet.key} day={sheet.day} at={sheet.at} onClose={closeSheetReq} />}
      {sheet?.kind === "tripDay" && <TripDaySheet key={`${sheet.path}:${sheet.day}`} path={sheet.path} day={sheet.day} onClose={closeSheetReq} />}
      {sheet?.kind === "legs" && <LegsSheet key={`${sheet.path}:${sheet.day}:${sheet.from ?? ""}`} path={sheet.path} day={sheet.day} from={sheet.from} onClose={closeSheetReq} />}
      {sheet?.kind === "booking" && <BookingSheet key={`${sheet.path}:${sheet.line ?? "new"}`} path={sheet.path} line={sheet.line} onClose={closeSheetReq} />}
      <Boundary quiet onClose={closeSheetReq} key={sheet ? `${sheet.kind}:${"path" in sheet ? sheet.path ?? "" : ""}` : "none"}>
        <Suspense fallback={null}>
          {sheet?.kind === "cook" && <CookMode key={sheet.path} path={sheet.path} onClose={closeSheetReq} />}
          {sheet?.kind === "sit" && <SitMode key={sheet.path} path={sheet.path} onClose={closeSheetReq} />}
          {sheet?.kind === "pdf" && <PdfReader key={sheet.file ?? sheet.path} path={sheet.path} page={sheet.page} file={sheet.file} onClose={closeSheetReq} />}
          {sheet?.kind === "epub" && <EpubReader key={`${sheet.path}#${sheet.chapter ?? ""}#${sheet.find ?? ""}`} path={sheet.path} chapter={sheet.chapter} find={sheet.find} onClose={closeSheetReq} />}
          {sheet?.kind === "file" && <FileViewer key={sheet.path} path={sheet.path} note={sheet.note} onClose={closeSheetReq} />}
          {sheet?.kind === "image" && <ImageViewer key={sheet.target} target={sheet.target} note={sheet.note} alt={sheet.alt} onClose={closeSheetReq} />}
          {sheet?.kind === "sketch" && <SketchSheet key={sheet.path ?? "new"} path={sheet.path} note={sheet.note} onClose={closeSheetReq} />}
          {sheet && NUTRITION_SHEETS.has(sheet.kind) && <NutritionSheets sheet={sheet} onClose={closeSheetReq} />}
        </Suspense>
      </Boundary>
      <Boundary quiet><ListenDock /></Boundary>
      <Boundary quiet>
        <Suspense fallback={null}>
          {sheet?.kind !== "sit" && hasSit && <SitDock onOpen={(path) => openSheet({ kind: "sit", path })} />}
        </Suspense>
      </Boundary>

      <nav className="tabbar" aria-label="Sections" style={{ "--tabs": tabs.length + 1 } as CSSProperties}>
        {tabs.map((id) => {
          const { label, short, href, Icon } = DEST[id];
          const n = ATTENTION.includes(id) ? counts[id] ?? 0 : 0;
          return (
            <a key={id} href={href} aria-current={here === id ? "page" : undefined} onClick={(e) => tabTap(e, href)} aria-label={n ? `${label} (${n})` : label}>
              <span className="tab-icon"><Icon />{n > 0 && <span className="tab-badge">{n > 99 ? "99+" : n}</span>}</span><span>{short ?? label}</span>
            </a>
          );
        })}
        <a href="#more" aria-current={here === "more" || !tabs.includes(here as never) ? "page" : undefined} onClick={(e) => tabTap(e, "#more")}
          aria-label={behindMore ? "More, something waiting" : "More"}>
          <span className="tab-icon"><IconMore width={22} height={22} />{behindMore && <span className="tab-dot" />}</span><span>More</span>
        </a>
      </nav>
    </div>
    </PanesContext.Provider>
  );
}

/** A tab tapped (the iPhone's tab bar), like Instagram's: the page it opens starts at the top (the route change does
    that), and tapping the tab I'm already on scrolls back up to the top. */
function tabTap(e: MouseEvent<HTMLAnchorElement>, href: string) {
  const here = location.hash || "#home";
  if (here !== href) return;
  e.preventDefault();
  window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

interface SideFold { flipped: string[]; toggle: (id: string) => void }
interface SideItem { key: string; link: ReactNode; on?: boolean; count?: number }

/** A sidebar section (More, Pinned, Training, Finance) that folds away from its heading; which ones are folded is per device.
   Folded, it shows its count, or with `items` the ones that matter now: the page you're on and any with a count. */
function SideSection({ id, title, count, fold, closedFirst, className = "side-topics", items, children }: {
  id: string; title: string; count?: number; fold: SideFold; closedFirst?: boolean; className?: string; items?: SideItem[]; children?: ReactNode;
}) {
  const open = fold.flipped.includes(id) === !!closedFirst;
  const peek = items?.filter((i) => i.on || (i.count ?? 0) > 0) ?? [];
  return (
    <nav className={`${className}${open ? "" : " folded"}`} aria-label={title}>
      <button type="button" className="side-head eyebrow" aria-expanded={open} onClick={() => fold.toggle(id)}>
        <IconChevronDown className="fold-chev" width={14} height={14} /> {title}{!open && count != null && <span className="side-count">{count}</span>}
      </button>
      {open ? <>{items?.map((i) => <Fragment key={i.key}>{i.link}</Fragment>)}{children}</> : peek.map((i) => <Fragment key={i.key}>{i.link}</Fragment>)}
    </nav>
  );
}
