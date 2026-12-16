import { FileViewer } from "./components/Attachments";
import { Fragment, Suspense, useEffect, useMemo, useState, type ComponentType, type MouseEvent, type ReactNode, type SVGProps } from "react";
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
import { ShortcutsSheet } from "./components/ShortcutsSheet";
import { PersonSheet } from "./components/PersonSheet";
import { PeriodSheet } from "./components/PeriodSheet";
import { RemindSheet } from "./components/NoteRemind";
import { AnimeAddSheet, AnimeSheet } from "./components/AnimeSheet";
import { AnimeImportSheet } from "./components/AnimeImport";
import { IconBell, IconCards, IconCart, IconChevronDown, IconGraph, IconHabit, IconPath, IconPeople, IconRecipe, IconHome, IconInbox, IconLibrary, IconNotes, IconPlus, IconSearch, IconSidebar, IconSpark, IconTopics, IconNutrition, IconTrip, IconTv, IconBook, IconWriting } from "./components/Icons";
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
import { RoadmapSheet } from "./components/Roadmap";
import { BookingSheet, PlaceSheet, TripDaySheet, TripSheet } from "./components/TripSheets";
import { LegsSheet } from "./components/LegsSheet";

// loaded on first use (main.tsx fetches the small ones once the app is idle); lazyPart reloads onto a new
// version when an app left open since an older one asks for a file the deploy removed (src/lib/lazy.ts)
const SketchSheet = lazyPart(() => import("./components/SketchSheet").then((m) => ({ default: m.SketchSheet })));
const CookMode = lazyPart(() => import("./components/CookMode").then((m) => ({ default: m.CookMode })));
const TimerDock = lazyPart(() => import("./components/CookMode").then((m) => ({ default: m.TimerDock })));
const SitMode = lazyPart(() => import("./components/SitMode").then((m) => ({ default: m.SitMode })));
const Training = lazyPart(() => import("./workout/Training"));
const Finance = lazyPart(() => import("./finance/Finance"));
const PdfReader = lazyPart(() => import("./components/PdfReader").then((m) => ({ default: m.PdfReader })));
const SitDock = lazyPart(() => import("./components/SitMode").then((m) => ({ default: m.SitDock })));
const Nutrition = lazyPart(() => import("./views/Nutrition"));
const NutritionSheets = lazyPart(() => import("./components/nutrition/sheets").then((m) => ({ default: m.NutritionSheets })));
const NUTRITION_SHEETS = new Set(["foodAdd", "foodLine", "foodPick", "foodMe", "myFood"]);
import { TopicSheet } from "./components/TopicSheet";
import { docHref, readHash, tagHref, type Route } from "./lib/route";
import { PrivateSheet } from "./components/PrivateNotes";
import { closeSheetReq, currentSheet, openSheet, useSheet } from "./lib/sheets";
import { useTimers } from "./lib/timers";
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
import { Anime } from "./views/Anime";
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

type Tab = "home" | "topics" | "library" | "notes";
const TABS: { id: Tab; label: string; Icon: ComponentType<SVGProps<SVGSVGElement>> }[] = [
  { id: "home", label: "Home", Icon: IconHome },
  { id: "topics", label: "Topics", Icon: IconTopics },
  { id: "library", label: "Library", Icon: IconLibrary },
  { id: "notes", label: "Notes", Icon: IconNotes },
];

/** Which tab a route belongs to. */
function tabOf(r: Route): Tab {
  if (r.view === "doc" && r.sub) {
    const k = kindOf(r.sub);
    return k === "resource" || k === "chapter" ? "library" : k === "path" || k === "person" ? "topics" : k === "habit" || k === "recipe" || k === "trip" ? "home" : "notes";
  }
  if (r.view === "tag") return "notes";
  if (r.view === "inbox" || r.view === "books") return "library";
  if (r.view === "paths" || r.view === "people") return "topics";
  return r.view === "capture" || r.view === "train" || r.view === "finance" || r.view === "habits" || r.view === "recipes" || r.view === "trips" || r.view === "shopping" || r.view === "anime" || r.view === "nutrition" || r.view === "review" || r.view === "reminders" || r.view === "ask" || r.view === "writing" ? "home" : (r.view as Tab);
}

const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

export function App() {
  const [route, setRoute] = useState<Route>(readHash);
  const { ready, index: ix } = useVault();
  const accent = useAccent();
  const sheet = useSheet();
  const hasTimers = useTimers().length > 0;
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

  // after a reload onto a new version (src/lib/lazy.ts): open what was being opened
  useEffect(() => { if (ready) reopenSheet(); }, [ready]);

  // #capture?url=…&title=…&text=… from the bookmarklet or a shared link
  useEffect(() => {
    if (route.view !== "capture" || !ready) return;
    const p = route.params;
    openSheet({ kind: "capture", init: { url: p.get("url") ?? undefined, title: p.get("title") ?? undefined, text: p.get("text") ?? undefined } });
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
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openSheet({ kind: "search" }); return; }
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

  const tab = tabOf(route);
  /** the sidebar marks Habits, Recipes and the Inbox on their own, not the tab they belong to */
  const habitsOpen = route.view === "habits" || (route.view === "doc" && !!route.sub && kindOf(route.sub) === "habit");
  const graphOpen = route.view === "notes" && route.sub === "graph";
  const recipesOpen = route.view === "recipes" || (route.view === "doc" && !!route.sub && kindOf(route.sub) === "recipe");
  const tripsOpen = route.view === "trips" || (route.view === "doc" && !!route.sub && kindOf(route.sub) === "trip");
  const pathsOpen = route.view === "paths" || (route.view === "doc" && !!route.sub && kindOf(route.sub) === "path");
  const train = route.view === "train" ? trainRoute(route.sub) : null;
  const fin = route.view === "finance" ? finRoute(route.sub) : null;
  const run = useRun();
  const writingOpen = route.view === "writing" || (route.view === "doc" && !!route.sub && route.sub.startsWith("Writing/"));
  const peopleOpen = route.view === "people" || (route.view === "doc" && !!route.sub && kindOf(route.sub) === "person");
  const toBuy = ready ? shoppingLeft(ix.docs.get(SHOPPING_PATH)?.body) : 0;
  const feedWaiting = useWaiting().length;
  const waiting = (ready ? inbox(ix).length : 0) + feedWaiting;
  const dueCards = useDueCount();
  // one-time reminders that rang and wait to be cleared (PLAN.md §20)
  const toClear = ready ? remindRows(ix).rung.length : 0;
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
            {TABS.map(({ id, label, Icon }) => (
              <Fragment key={id}>
                <a href={`#${id}`} title={sideSlim ? label : undefined}
                  onClick={id === "notes" && sideNotes ? () => setNotesPrefs({ section: "notes" }) : undefined}
                  aria-current={tab === id && route.view !== "inbox" && route.view !== "shopping" && route.view !== "anime" && route.view !== "books" && !habitsOpen && !recipesOpen && !tripsOpen && !pathsOpen && !peopleOpen && !writingOpen && !graphOpen && route.view !== "review" && route.view !== "reminders" && route.view !== "ask" && !train && !fin
                    && !(id === "notes" && sideNotes && notesList && notesSection !== "notes") ? "page" : undefined}><Icon /><span>{label}</span></a>
                {id === "notes" && sideNotes && <SideNotes onList={notesList} />}
              </Fragment>
            ))}
            <a href="#paths" title={sideSlim ? "Study paths" : undefined} aria-current={pathsOpen ? "page" : undefined}><IconPath /><span>Study paths</span></a>
            <a href="#people" title={sideSlim ? "People" : undefined} aria-current={peopleOpen ? "page" : undefined}><IconPeople /><span>People</span></a>
            <a href="#writing" title={sideSlim ? "Writing" : undefined} aria-current={writingOpen ? "page" : undefined}><IconWriting /><span>Writing</span></a>
            <a href="#ask" title={sideSlim ? "Ask the vault" : undefined} aria-current={route.view === "ask" ? "page" : undefined}><IconSpark /><span>Ask the vault</span></a>
            <a href="#inbox" title={sideSlim ? `Inbox${waiting ? ` (${waiting})` : ""}` : undefined} aria-current={route.view === "inbox" ? "page" : undefined}><IconInbox /><span>Inbox</span>{waiting > 0 && <span className="badge">{waiting}</span>}</a>
          </nav>
          <SideSection id="more" title="More" className="side-nav" fold={sideFold} closedFirst
            items={[
              { key: "graph", on: graphOpen, link: <a href="#notes/graph" aria-current={graphOpen ? "page" : undefined}><IconGraph /><span>Graph</span></a> },
              { key: "review", on: route.view === "review", count: dueCards, link: <a href="#review" aria-current={route.view === "review" ? "page" : undefined}><IconCards /><span>Flashcards</span>{dueCards > 0 && <span className="badge">{dueCards}</span>}</a> },
              { key: "reminders", on: route.view === "reminders", count: toClear, link: <a href="#reminders" aria-current={route.view === "reminders" ? "page" : undefined}><IconBell /><span>Reminders</span>{toClear > 0 && <span className="badge">{toClear}</span>}</a> },
              { key: "habits", on: habitsOpen, link: <a href="#habits" aria-current={habitsOpen ? "page" : undefined}><IconHabit /><span>Habits</span></a> },
              { key: "recipes", on: recipesOpen, link: <a href="#recipes" aria-current={recipesOpen ? "page" : undefined}><IconRecipe /><span>Recipes</span></a> },
              { key: "trips", on: tripsOpen, link: <a href="#trips" aria-current={tripsOpen ? "page" : undefined}><IconTrip /><span>Trips</span></a> },
              { key: "shopping", on: route.view === "shopping", link: <a href="#shopping" aria-current={route.view === "shopping" ? "page" : undefined}><IconCart /><span>Shopping list</span>{toBuy > 0 && <span className="badge">{toBuy}</span>}</a> },
              { key: "nutrition", on: route.view === "nutrition", link: <a href="#nutrition" aria-current={route.view === "nutrition" ? "page" : undefined}><IconNutrition /><span>Nutrition</span></a> },
              { key: "books", on: route.view === "books", link: <a href="#books" aria-current={route.view === "books" ? "page" : undefined}><IconBook /><span>Books</span></a> },
              { key: "anime", on: route.view === "anime", link: <a href="#anime" aria-current={route.view === "anime" ? "page" : undefined}><IconTv /><span>Anime</span></a> },
            ]} />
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
          : route.view === "anime" ? <Anime sub={route.sub} />
          : route.view === "books" ? <Books sub={route.sub} />
          : route.view === "nutrition" ? <Boundary><Suspense fallback={null}><Nutrition sub={route.sub} /></Suspense></Boundary>
          : route.view === "writing" ? <Writing sub={route.sub} />
          : route.view === "review" ? <Review of={route.params.get("of") ?? undefined} />
          : route.view === "reminders" ? <RemindersPage />
          : route.view === "ask" ? <Ask params={route.params} />
          : route.view === "tag" && route.sub ? <TagPage tag={route.sub} />
          : notePane ? <NotesView nav={notesCols.nav} pane open={route.sub} />
          : route.view === "doc" && route.sub ? <DocPage path={route.sub} />
          : <Home />}
      </main>

      <button type="button" className="fab" onClick={() => openSheet({ kind: "capture", init: {} })} aria-label="Add a link or note"><IconPlus width={22} height={22} /></button>

      <Toast />
      <ConfirmDialog />
      {sheet?.kind === "capture" && <CaptureSheet init={sheet.init} onClose={onCaptureClose} />}
      {sheet?.kind === "topic" && <TopicSheet id={sheet.id} parent={sheet.parent} onClose={closeSheetReq} />}
      {sheet?.kind === "habit" && <HabitSheet key={sheet.path ?? "new"} path={sheet.path} topics={sheet.topics} onClose={closeSheetReq} />}
      {/* a row may open another sheet as the dialog closes: close only the search */}
      {sheet?.kind === "search" && <SearchDialog key={sheet.word ? JSON.stringify(sheet.word) : "search"} word={sheet.word as WordStart | undefined} onClose={() => { if (currentSheet()?.kind === "search") closeSheetReq(); }} />}
      {sheet?.kind === "data" && <DataSheet onClose={closeSheetReq} section={sheet.section} />}
      {sheet?.kind === "private" && <PrivateSheet then={sheet.then} onClose={closeSheetReq} />}
      {sheet?.kind === "shortcuts" && <ShortcutsSheet onClose={closeSheetReq} section={sheet.section} />}
      {sheet?.kind === "ask" && <AskSheet key={sheet.path} path={sheet.path} onClose={closeSheetReq} />}
      {sheet?.kind === "askLink" && <AskLinkSheet key={sheet.path} path={sheet.path} onClose={closeSheetReq} />}
      {sheet?.kind === "pasteArticle" && <PasteArticleSheet key={sheet.path} path={sheet.path} onClose={closeSheetReq} />}
      {sheet?.kind === "mentions" && <MentionsSheet key={sheet.path} path={sheet.path} onClose={closeSheetReq} />}
      {sheet?.kind === "claudeKey" && <ClaudeKeySheet onClose={closeSheetReq} />}
      {sheet?.kind === "explain" && <ExplainSheet key={sheet.target.quote} target={sheet.target} onClose={closeSheetReq} />}
      {sheet?.kind === "recipeAsk" && <RecipeAskSheet text={sheet.text} topics={sheet.topics} onClose={closeSheetReq} />}
      {sheet?.kind === "coach" && <CoachSheet key={sheet.path} path={sheet.path} onClose={closeSheetReq} />}
      {sheet?.kind === "makeCards" && <CardDraftSheet key={sheet.path} path={sheet.path} stage={sheet.stage} onClose={closeSheetReq} />}
      {sheet?.kind === "roadmap" && <RoadmapSheet key={sheet.topic} topic={sheet.topic} onClose={closeSheetReq} />}
      {sheet?.kind === "timer" && <TimerStartSheet key={sheet.path} path={sheet.path} onClose={closeSheetReq} />}
      {sheet?.kind === "shop" && <ShoppingSheet key={sheet.path} path={sheet.path} onClose={closeSheetReq} />}
      {sheet?.kind === "person" && <PersonSheet key={sheet.path} path={sheet.path} onClose={closeSheetReq} />}
      {sheet?.kind === "period" && <PeriodSheet key={sheet.path} path={sheet.path} onClose={closeSheetReq} />}
      {sheet?.kind === "remind" && <RemindSheet key={sheet.path} path={sheet.path} onClose={closeSheetReq} />}
      {sheet?.kind === "anime" && <AnimeSheet key={sheet.key + (sheet.finish ? ":finish" : "")} showKey={sheet.key} finish={sheet.finish} onClose={closeSheetReq} />}
      {sheet?.kind === "animeAdd" && <AnimeAddSheet status={sheet.status} onClose={closeSheetReq} />}
      {sheet?.kind === "animeImport" && <AnimeImportSheet onClose={closeSheetReq} />}
      {sheet?.kind === "trip" && <TripSheet key={sheet.path ?? "new"} path={sheet.path} onClose={closeSheetReq} />}
      {sheet?.kind === "place" && <PlaceSheet key={`${sheet.path}:${sheet.line ?? "new"}:${sheet.key ?? ""}`} path={sheet.path} line={sheet.line} keyOf={sheet.key} day={sheet.day} at={sheet.at} onClose={closeSheetReq} />}
      {sheet?.kind === "tripDay" && <TripDaySheet key={`${sheet.path}:${sheet.day}`} path={sheet.path} day={sheet.day} onClose={closeSheetReq} />}
      {sheet?.kind === "legs" && <LegsSheet key={`${sheet.path}:${sheet.day}:${sheet.from ?? ""}`} path={sheet.path} day={sheet.day} from={sheet.from} onClose={closeSheetReq} />}
      {sheet?.kind === "booking" && <BookingSheet key={`${sheet.path}:${sheet.line ?? "new"}`} path={sheet.path} line={sheet.line} onClose={closeSheetReq} />}
      <Boundary quiet onClose={closeSheetReq} key={sheet ? `${sheet.kind}:${"path" in sheet ? sheet.path ?? "" : ""}` : "none"}>
        <Suspense fallback={null}>
          {sheet?.kind === "cook" && <CookMode key={sheet.path} path={sheet.path} onClose={closeSheetReq} />}
          {sheet?.kind === "sit" && <SitMode key={sheet.path} path={sheet.path} onClose={closeSheetReq} />}
          {sheet?.kind === "pdf" && <PdfReader key={sheet.file ?? sheet.path} path={sheet.path} page={sheet.page} file={sheet.file} onClose={closeSheetReq} />}
          {sheet?.kind === "file" && <FileViewer key={sheet.path} path={sheet.path} note={sheet.note} onClose={closeSheetReq} />}
          {sheet?.kind === "sketch" && <SketchSheet key={sheet.path ?? "new"} path={sheet.path} note={sheet.note} onClose={closeSheetReq} />}
          {sheet && NUTRITION_SHEETS.has(sheet.kind) && <NutritionSheets sheet={sheet} onClose={closeSheetReq} />}
        </Suspense>
      </Boundary>
      <Boundary quiet><ListenDock /></Boundary>
      <Boundary quiet>
        <Suspense fallback={null}>
          {sheet?.kind !== "sit" && hasSit && <SitDock onOpen={(path) => openSheet({ kind: "sit", path })} />}
          {sheet?.kind !== "cook" && !hasSit && hasTimers && <TimerDock onOpen={(path) => openSheet({ kind: "cook", path })} />}
        </Suspense>
      </Boundary>

      <nav className="tabbar" aria-label="Sections">
        {TABS.map(({ id, label, Icon }) => (
          <a key={id} href={`#${id}`} aria-current={tab === id ? "page" : undefined} onClick={(e) => tabTap(e, id)}><Icon /><span>{label}</span></a>
        ))}
      </nav>
    </div>
    </PanesContext.Provider>
  );
}

/** A tab tapped (the iPhone's tab bar), like Instagram's: the page it opens starts at the top (the route change does
    that), and tapping the tab I'm already on scrolls back up to the top. */
function tabTap(e: MouseEvent<HTMLAnchorElement>, id: string) {
  const here = location.hash.slice(1) || "home";
  if (here !== id) return;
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
