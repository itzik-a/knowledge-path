/* #home: what I pinned, the notes I changed last, today's journal entry, what I'm in the middle of, what's next, and a highlight to revisit. */
import { Glyph, LineIcon } from "../components/LineIcons";
import { Fragment, Suspense, useMemo, useState, type ReactNode } from "react";
import { byRecentlyUpdated, pinnedDocs, type Doc } from "../../shared/index.ts";
import { isTemplatePath } from "../../shared/templates.ts";
import { journalPath, parseHighlights, todayISO } from "../../shared/vault.ts";
import { DocRow, PinnedTagChips, QuoteText, ResourceRow } from "../components/bits";
import { HabitCheck, HabitRow, AmountForm, TimerPanel, WeekStrip, habitIcon, habitMeta, statsOf, useNow } from "../components/habits";
import { habitsOf } from "./Habits";
import { recipesOf } from "./Recipes";
import { shoppingLeft } from "./Shopping";
import { SHOPPING_PATH } from "../../shared/shopping.ts";
import { RecipeRow } from "../components/recipes";
import { addDays } from "../lib/dates";
import { IconBell, IconCards, IconCart, IconChevronDown, IconHabit, IconPin, IconRecipe, IconJournal, IconNutrition, IconQuote, IconTv } from "../components/Icons";
import { RemindList, useHomeReminders } from "./NoteReminders";
import { ANIME_PATH, showsIn } from "../../shared/anime.ts";
import { behindOf, WatchingCard } from "../components/anime";
import { useAnime, useAnimeTotals } from "../state/anime";
import { useAnimeInfo } from "../lib/anilist";
import { Markdown } from "../components/Markdown";
import { useLocalState } from "../components/ui";
import { greeting, longDate } from "../lib/dates";
import { docHref } from "../lib/route";
import { usePinnedTags } from "../state/tagpins";
import { openSheet } from "../lib/sheets";
import { homeCards, useHomeLayout } from "../state/settings";
import { useIndex } from "../state/store";
import { useCards } from "../state/cards";
import { useDueCount } from "./Review";
import { useWaiting } from "../state/feed";
import { lazyPart } from "../lib/lazy";
import { Boundary } from "../components/Boundary";
import { trainHref } from "../workout/nav";
import { finHref } from "../finance/nav";
import { IconWallet } from "../finance/components/Icons";
import { IconWorkouts } from "../workout/components/Icons";
import { RoadmapNextRow, roadmapsUnderWay } from "../components/Roadmap";
import { dayDate, parseTrip, placeKind, tripPhase } from "../../shared/trips.ts";
import { NextBooking, TripRow } from "../components/trips";
import { tripsOf } from "../state/trips";
import { IconTrip, IconBook } from "../components/Icons";
import { isBook, isSyncedBook, ReadingRow } from "./Books";
import { useBookPrefs } from "../state/books";
import { WritingHomeCard, writingHomeTitle } from "./Writing";
import { useWritingPrefs } from "../state/writing";

// Training's card is loaded with Training's code (src/workout/HomeCard.tsx)
const TrainHomeCard = lazyPart(() => import("../workout/HomeCard"));
// Finance's card too (src/finance/HomeCard.tsx): its amounts stay hidden until tapped
const FinanceHomeCard = lazyPart(() => import("../finance/HomeCard"));
const NutritionHomeCard = lazyPart(() => import("../components/nutrition/cards").then((m) => ({ default: m.NutritionHomeCard })));

/** The same highlight all day, a different one tomorrow. */
function dailyPick<T>(list: T[], day: string): T | undefined {
  if (!list.length) return undefined;
  let h = 0;
  for (const c of day) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return list[h % list.length];
}

type Fold = { closed: string[]; toggle: (id: string) => void };

/** A Home card whose heading folds it away; which ones are folded is kept per device. `count` shows beside a folded title. */
function HomeCard({ id, title, count, link, className, fold, children }: {
  id: string; title: ReactNode; count?: ReactNode; link?: ReactNode; className?: string; fold: Fold; children: ReactNode;
}) {
  const open = !fold.closed.includes(id);
  return (
    <section className={`card home-card${open ? "" : " folded"}${className ? " " + className : ""}`}>
      <div className="card-head">
        <h2>
          <button type="button" className="fold-btn" aria-expanded={open} onClick={() => fold.toggle(id)}>
            <IconChevronDown className="fold-chev" />
            <span className="fold-title">{title}</span>
            {count != null && <span className="muted"> · {count}</span>}
          </button>
        </h2>
        {link}
      </div>
      {open && children}
    </section>
  );
}

/** A habit with its own card (`card: true`): a timed one (a fast) shows its timer with the progress toward the length
   chosen; any other its check, how it's going and the last 7 days. The card's id is `habit:<path>`. */
function HabitCard({ d, fold }: { d: Doc; fold: Fold }) {
  const today = todayISO();
  const h = d.habit!;
  const now = useNow(h.started ? 30000 : 0);
  const [asking, setAsking] = useState(false);
  const title = <span className="habit-card-title"><LineIcon name={habitIcon(d)} size={18} className="inline-glyph" /> <span dir="auto">{d.title}</span></span>;
  const meta = habitMeta(d, statsOf(d, today), today, now);
  return (
    <HomeCard id={`habit:${d.path}`} fold={fold} title={title} count={h.timer && h.started && fold.closed.includes(`habit:${d.path}`) ? meta.split(" · ")[0] : undefined}
      className={h.timer ? `timer-card${h.started ? " running" : ""}` : undefined} link={<a className="link" href={docHref(d.path)}>Open</a>}>
      {h.timer ? <TimerPanel d={d} /> : (
        <>
          <div className="habit-row">
            <span className="item-meta grow">{meta}</span>
            <HabitCheck d={d} date={today} onAsk={() => setAsking(true)} />
          </div>
          {asking && <AmountForm d={d} date={today} onDone={() => setAsking(false)} />}
          <WeekStrip d={d} />
        </>
      )}
    </HomeCard>
  );
}

/** The shows I'm watching: new episodes first, then the next to air, then the rest in my order; +1 on each. */
function AnimeCard({ fold }: { fold: Fold }) {
  const { list } = useAnime();
  const info = useAnimeInfo(list.shows.map((s) => s.id));
  useAnimeTotals(list, info);
  const watching = showsIn(list, "watching");
  const want = showsIn(list, "want");
  if (!list.shows.length) {
    return (
      <a className="card journal-card" href="#anime">
        <span className="journal-icon"><IconTv /></span>
        <span className="grow"><b>Track anime</b><span className="muted small">What you want to watch, what you're on, what you thought of it.</span></span>
        <span className="chev">›</span>
      </a>
    );
  }
  const rank = (i: number) => {
    const s = watching[i], x = info(s.id);
    const behind = x?.status === "RELEASING" ? behindOf(s, x) : 0;
    return behind ? 0 : x?.next ? 1 : 2;
  };
  const order = watching.map((_, i) => i).sort((a, b) => rank(a) - rank(b)
    || (info(watching[a].id)?.next?.at ?? Infinity) - (info(watching[b].id)?.next?.at ?? Infinity) || a - b);
  const fresh = watching.reduce((n, s) => n + (info(s.id)?.status === "RELEASING" ? behindOf(s, info(s.id)) : 0), 0);
  return (
    <HomeCard id="anime" fold={fold} title={<span className="habit-card-title"><IconTv width={18} height={18} /> Watching</span>}
      count={fresh ? `${fresh} new` : watching.length || undefined} link={<a className="link" href="#anime">All</a>}>
      {watching.length ? (
        <ul className="anime-home">{order.slice(0, 5).map((i) => <WatchingCard key={watching[i].key} s={watching[i]} info={info(watching[i].id)} compact />)}</ul>
      ) : (
        <p className="muted small">Nothing on the go.{want.length ? <> Next on your list: <a className="link" href="#anime/want" dir="auto">{want[0].title}</a>.</> : null}</p>
      )}
      {watching.length > 5 && <a className="link small" href="#anime">and {watching.length - 5} more</a>}
    </HomeCard>
  );
}

/** The trip under way or coming up next (PLAN.md §34): how far off, what's planned, the next booking; during the
    trip, today's stops. No trips at all: a link to plan one. */
function TripsCard({ fold }: { fold: Fold }) {
  const ix = useIndex();
  const today = todayISO();
  const all = tripsOf(ix);
  if (!all.length) {
    return (
      <a className="card journal-card" href="#trips">
        <span className="journal-icon"><IconTrip /></span>
        <span className="grow"><b>Plan a trip</b><span className="muted small">The places you want to see, a day for each, your bookings and what to pack.</span></span>
        <span className="chev">›</span>
      </a>
    );
  }
  const live = all.filter((d) => ["now", "upcoming"].includes(tripPhase(d.trip!, today)))
    .sort((a, b) => (a.trip!.start ?? "").localeCompare(b.trip!.start ?? ""));
  const d = live[0];
  const ideas = all.filter((x) => tripPhase(x.trip!, today) === "idea").length;
  const todayStops = d && tripPhase(d.trip!, today) === "now"
    ? parseTrip(d.body).days.find((x) => dayDate(d.trip!.start, x.n) === today)?.places ?? [] : [];
  return (
    <HomeCard id="trips" fold={fold} title={<span className="habit-card-title"><IconTrip width={18} height={18} /> Trips</span>}
      count={live.length > 1 ? `${live.length} coming up` : undefined} link={<a className="link" href="#trips">All</a>}>
      {d ? (
        <>
          <ul className="item-list trip-list"><TripRow d={d} /></ul>
          <NextBooking s={d.tripSum} today={today} />
          {todayStops.length > 0 && (
            <ul className="trip-today">
              {todayStops.slice(0, 5).map((p) => <li key={p.line} className={p.done ? "done" : undefined}><Glyph value={placeKind(p.kind).icon} size={15} className="inline-glyph" />{p.time && <span className="muted tabnum">{p.time} </span>}<bdi>{p.name}</bdi></li>)}
            </ul>
          )}
        </>
      ) : (
        <p className="muted small">No trip coming up.{ideas ? <> <a className="link" href="#trips">{ideas} {ideas === 1 ? "idea" : "ideas"}</a> waiting for dates.</> : null}</p>
      )}
    </HomeCard>
  );
}

/** Flashcards to review today (only once there are cards). */
function CardsCard({ fold }: { fold: Fold }) {
  const all = useCards().length;
  const due = useDueCount();
  if (!all) return null;
  return (
    <HomeCard id="cards" fold={fold} title={<span className="habit-card-title"><IconCards width={18} height={18} /> Flashcards</span>} count={due || undefined}
      link={<a className="link" href="#review">All</a>}>
      <div className="habit-row">
        <span className="item-meta grow">{due ? `${due} to review` : "All reviewed for now"} · {all} {all === 1 ? "card" : "cards"}</span>
        {due > 0 && <a className="btn sm" href="#review">Review</a>}
      </div>
    </HomeCard>
  );
}

export function Home() {
  const reminders = useHomeReminders();
  const ix = useIndex();
  const today = todayISO();
  const entry = ix.docs.get(journalPath(today));
  const [introDone, setIntroDone] = useLocalState("knowledgePath.introDone", false);
  const [closed, setClosed] = useLocalState<string[]>("knowledgePath.homeFolded", []);
  const layout = useHomeLayout(useMemo(() => homeCards(ix), [ix]));
  const bookPrefs = useBookPrefs();
  const writing = useWritingPrefs();
  const fold: Fold = { closed, toggle: (id) => setClosed((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id])) };

  const resources = useMemo(() => [...ix.docs.values()].filter((d) => d.kind === "resource"), [ix]);
  const inProgress = resources.filter((d) => d.resource!.status === "in-progress").sort((a, b) => b.mtime - a.mtime);
  // books I'm reading have their own card (PLAN.md §38); In progress keeps them only while that card is hidden
  // with the shelf set to Kindle & Apple Books only, the card is too; other books stay in In progress
  const onShelf = (d: Doc) => isBook(d) && (!bookPrefs.only || isSyncedBook(d));
  const reading = inProgress.filter(onShelf).sort(byRecentlyUpdated);
  const readingCard = reading.length > 0 && !layout.hidden.includes("reading");
  const now = readingCard ? inProgress.filter((d) => !onShelf(d)) : inProgress;
  // roadmaps under way, with their next step
  const underWay = useMemo(() => roadmapsUnderWay(ix), [ix]);
  const next = resources.filter((d) => d.resource!.status === "next").sort((a, b) => b.mtime - a.mtime);
  const recent = [...resources].filter((d) => d.resource!.status === "saved").sort((a, b) => (b.resource!.added ?? "").localeCompare(a.resource!.added ?? "") || b.mtime - a.mtime).slice(0, 4);
  const pinned = useMemo(() => pinnedDocs(ix), [ix]);
  // notes and study paths (locked ones too, with their lock), the last changed first as on the Notes page; not the shopping list, the anime list or templates
  const recentNotes = useMemo(() => [...ix.docs.values()]
    .filter((d) => (d.kind === "note" || d.kind === "path") && d.path !== SHOPPING_PATH && d.path !== ANIME_PATH && !isTemplatePath(d.path))
    .sort(byRecentlyUpdated).slice(0, 5), [ix]);
  const pinnedTags = usePinnedTags();
  const hl = useMemo(() => {
    const all: { d: Doc; quote: string; comment?: string }[] = [];
    for (const d of resources) for (const h of parseHighlights(d.body)) all.push({ d, quote: h.quote, comment: h.comment });
    return dailyPick(all, today);
  }, [resources, today]);
  const allHabits = useMemo(() => habitsOf(ix), [ix]);
  // a habit with its own card isn't in the Habits card (nor in its count)
  const habits = allHabits.filter((d) => !d.habit!.archived && !d.habit!.card);
  const ownCards = allHabits.filter((d) => !d.habit!.archived && d.habit!.card);
  // a habit with no schedule ("whenever") is never due, so it isn't counted in "N of M today"
  const due = habits.filter((d) => d.habit!.goal.per !== "any");
  const habitsDone = due.filter((d) => d.log?.some((e) => e.date === today)).length;
  const recipes = useMemo(() => recipesOf(ix), [ix]);
  // made before, not in the last three weeks: the favourites first
  const again = useMemo(() => {
    const before = addDays(today, -21);
    const old = recipes.filter((d) => d.cooking?.cooked.length && d.cooking.cooked[0] < before)
      .sort((a, b) => b.cooking!.cooked.length - a.cooking!.cooked.length || (b.recipe!.rating ?? 0) - (a.recipe!.rating ?? 0));
    return (old.length ? old : [...recipes].sort((a, b) => String(b.fm.added ?? "").localeCompare(String(a.fm.added ?? "")) || b.mtime - a.mtime)).slice(0, 3);
  }, [recipes, today]);
  const againOld = again.some((d) => d.cooking?.cooked.length);
  const toBuy = shoppingLeft(ix.docs.get(SHOPPING_PATH)?.body);
  const feedWaiting = useWaiting();

  const cards: Record<string, ReactNode> = {
    reminders: reminders.rows.length > 0 && (
      <HomeCard id="reminders" fold={fold} count={reminders.rows.length} title={<span className="habit-card-title"><IconBell width={18} height={18} /> Reminders</span>}
        link={<a className="link" href="#reminders">All</a>}>
        <RemindList rows={reminders.rows.slice(0, 6)} />
        {reminders.rows.length > 6 && <a className="link small" href="#reminders">and {reminders.rows.length - 6} more</a>}
      </HomeCard>
    ),
    pinned: (pinned.length > 0 || pinnedTags.length > 0) && (
      <HomeCard id="pinned" fold={fold} count={pinned.length + pinnedTags.length} title={<span className="pin-head"><IconPin width={18} height={18} /> Pinned</span>}>
        {pinned.length > 0 && <ul className="item-list pinned-list">{pinned.map((d) => <DocRow key={d.path} d={d} ix={ix} showTopics={false} />)}</ul>}
        {pinnedTags.length > 0 && <PinnedTagChips tags={pinnedTags} counts={ix.tags} />}
      </HomeCard>
    ),
    recentNotes: recentNotes.length > 0 && (
      <HomeCard id="recentNotes" fold={fold} title="Recent notes" link={<a className="link" href="#notes">All</a>}>
        <ul className="item-list">{recentNotes.map((d) => <DocRow key={d.path} d={d} ix={ix} showTopics={false} />)}</ul>
      </HomeCard>
    ),
    nutrition: (
      <HomeCard id="nutrition" fold={fold} title={<span className="habit-card-title"><IconNutrition width={18} height={18} /> Nutrition</span>}
        link={<a className="link" href="#nutrition">Open</a>}>
        <Boundary quiet><Suspense fallback={null}><NutritionHomeCard /></Suspense></Boundary>
      </HomeCard>
    ),
    train: (
      <HomeCard id="train" fold={fold} title={<span className="habit-card-title"><IconWorkouts width={18} height={18} /> Training</span>}
        link={<a className="link" href={trainHref("")}>All</a>}>
        <Boundary quiet><Suspense fallback={null}><TrainHomeCard /></Suspense></Boundary>
      </HomeCard>
    ),
    finance: (
      <HomeCard id="finance" fold={fold} title={<span className="habit-card-title"><IconWallet width={18} height={18} /> Finance</span>}
        link={<a className="link" href={finHref("")}>Open</a>}>
        <Boundary quiet><Suspense fallback={null}><FinanceHomeCard /></Suspense></Boundary>
      </HomeCard>
    ),
    habits: habits.length > 0 ? (
      <HomeCard id="habits" fold={fold} title="Habits" count={due.length > 0 ? `${habitsDone} of ${due.length} today` : undefined} link={<a className="link" href="#habits">All</a>}>
        <ul className="item-list habit-list">{habits.map((d) => <HabitRow key={d.path} d={d} />)}</ul>
      </HomeCard>
    ) : allHabits.length === 0 && (
      <a className="card journal-card" href="#habits">
        <span className="journal-icon"><IconHabit /></span>
        <span className="grow"><b>Track a habit</b><span className="muted small">Something to do every day, or a few times a week.</span></span>
        <span className="chev">›</span>
      </a>
    ),
    recipes: recipes.length > 0 ? (
      <HomeCard id="recipes" fold={fold} title="Recipes" count={againOld ? "cook again" : undefined} link={<a className="link" href="#recipes">All {recipes.length}</a>}>
        <ul className="item-list">{again.map((d) => <RecipeRow key={d.path} d={d} ix={ix} showTopics={false} />)}</ul>
        {toBuy > 0 && <a className="link small shop-link" href="#shopping"><IconCart width={16} height={16} /> Shopping list · {toBuy} to buy</a>}
      </HomeCard>
    ) : (
      <a className="card journal-card" href="#recipes">
        <span className="journal-icon"><IconRecipe /></span>
        <span className="grow"><b>Save a recipe</b><span className="muted small">Paste a link or write it down; scale it and cook from it step by step.</span></span>
        <span className="chev">›</span>
      </a>
    ),
    journal: (
      <a className="card journal-card" href={docHref(journalPath(today))}>
        <span className="journal-icon"><IconJournal /></span>
        <span className="grow">
          <b>{entry ? "Today's entry" : "Write today's entry"}</b>
          <span className="muted small clamp" dir="auto">{entry?.excerpt || "What are you reading, thinking, noticing?"}</span>
        </span>
        <span className="chev">›</span>
      </a>
    ),
    reading: readingCard && (
      <HomeCard id="reading" fold={fold} count={reading.length} title={<span className="habit-card-title"><IconBook width={18} height={18} /> Reading</span>}
        link={<a className="link" href="#books">Books</a>}>
        <ul className="anime-home">{reading.slice(0, 4).map((d) => <ReadingRow key={d.path} d={d} compact />)}</ul>
        {reading.length > 4 && <a className="link small" href="#books">and {reading.length - 4} more</a>}
      </HomeCard>
    ),
    now: (now.length > 0 || underWay.length > 0) && (
      <HomeCard id="now" fold={fold} title="In progress" count={now.length + underWay.length} link={<a className="link" href="#library">Library</a>}>
        <ul className="item-list">
          {underWay.slice(0, 3).map(({ d }) => <RoadmapNextRow key={d.path} d={d} ix={ix} />)}
          {now.slice(0, 5).map((d) => <ResourceRow key={d.path} d={d} ix={ix} />)}
        </ul>
      </HomeCard>
    ),
    next: next.length > 0 && (
      <HomeCard id="next" fold={fold} title="Up next" count={next.length}>
        <ul className="item-list">{next.slice(0, 4).map((d) => <ResourceRow key={d.path} d={d} ix={ix} />)}</ul>
      </HomeCard>
    ),
    cards: <CardsCard key="cards" fold={fold} />,
    anime: <AnimeCard key="anime" fold={fold} />,
    writing: writing.started ? (
      <HomeCard id="writing" fold={fold} title={writingHomeTitle(writing.started)} link={<a className="link" href="#writing">Open</a>}>
        <WritingHomeCard />
      </HomeCard>
    ) : <WritingHomeCard />,
    trips: <TripsCard key="trips" fold={fold} />,
    feed: feedWaiting.length > 0 && (
      <HomeCard id="feed" fold={fold} count={feedWaiting.length} title="Feed to review" link={<a className="link" href="#inbox/feed">Review</a>}>
        <ul className="item-list">
          {feedWaiting.slice(0, 3).map((e) => <li key={e.id}><a className="item-row" href="#inbox/feed"><span className="item-main"><span className="item-title" dir="auto">{e.title}</span></span></a></li>)}
        </ul>
        {feedWaiting.length > 3 && <a className="link small" href="#inbox/feed">and {feedWaiting.length - 3} more</a>}
      </HomeCard>
    ),
    highlight: hl && (
      <HomeCard id="highlight" fold={fold} className="hl-card" title={<span className="eyebrow"><IconQuote width={14} height={14} /> From your highlights</span>}>
        <blockquote dir="auto"><QuoteText q={hl.quote} /></blockquote>
        {hl.comment && <Markdown body={hl.comment} from={hl.d.path} className="muted small" />}
        <a className="link small" href={docHref(hl.d.path)} dir="auto">{hl.d.title}{hl.d.resource?.author ? `, ${hl.d.resource.author}` : ""}</a>
      </HomeCard>
    ),
    ...Object.fromEntries(ownCards.map((d) => [`habit:${d.path}`, <HabitCard key={d.path} d={d} fold={fold} />])),
    recent: recent.length > 0 && (
      <HomeCard id="recent" fold={fold} title="Recently saved" link={<a className="link" href="#library">All</a>}>
        <ul className="item-list">{recent.map((d) => <ResourceRow key={d.path} d={d} ix={ix} />)}</ul>
      </HomeCard>
    ),
  };

  return (
    <>
      <div className="page-head">
        <span className="eyebrow">{longDate(today)}</span>
        <h1 className="display">{greeting()}</h1>
      </div>

      {!introDone && (
        <section className="card note-card intro">
          <p>
            <b>Your knowledge hub.</b> Topics hold everything: saved links, books and videos, your notes, journal entries that mention them, and study paths.
            Add anything with <b>+</b>. Anything without a topic waits in the Inbox. It's all Markdown, and opens in Obsidian too.
          </p>
          <button type="button" className="btn sm" onClick={() => setIntroDone(true)}>Got it</button>
        </section>
      )}

      {layout.order.filter((id) => !layout.hidden.includes(id)).map((id) => <Fragment key={id}>{cards[id]}</Fragment>)}

      <button type="button" className="text-btn small home-edit" onClick={() => openSheet({ kind: "data", section: "home" })}>Choose what Home shows</button>
    </>
  );
}
