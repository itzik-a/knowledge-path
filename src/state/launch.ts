/* The launcher's rows and what they do (PLAN.md §26). Built where the vault is: ⌘K in the app (SearchDialog), and
   the Mac app's main window for the launcher window, which holds no vault (src/state/mac.ts passes the messages).
   The pure parts (matching, web keywords, recents, text) are shared/launch.ts. */
import { collectCards, reviewQueue } from "../../shared/cards.ts";
import { ANIME_PATH, nextEpisode, parseAnime } from "../../shared/anime.ts";
import { fmtHours, hoursSince, timerAim } from "../../shared/habits.ts";
import type { Doc, Index } from "../../shared/index.ts";
import {
  appendParagraph, byFrecency, countUse, matchScore, parseWeb, shoppingItems, titleAndBody, verbOf, webUrl,
  type LaunchCtx, type LaunchItem, type LaunchResult, type Recent, type Verb,
} from "../../shared/launch.ts";
import { linkNameOf } from "../../shared/mentions.ts";
import { lifeText } from "../../shared/people.ts";
import { isSealed } from "../../shared/private.ts";
import { guessType, isHttpUrl, journalPath, setBody, splitFrontmatter, titleFromUrl, todayISO } from "../../shared/vault.ts";
import { TYPE_EMOJI } from "../components/bits";
import { shortDate } from "../lib/dates";
import { inMacApp, openOutside } from "../lib/native";
import { askHref, docHref, go, topicHref } from "../lib/route";
import { search, snippet } from "../lib/search";
import { openSheet, type SheetReq } from "../lib/sheets";
import { currentToast, hideToast, showToast } from "../lib/toast";
import { addToShopping, createNote, createPerson, createResource, endTimer, logHabit, setPinned, unlogHabit } from "./actions";
import { plusOne } from "./anime";
import { readCards } from "./cards";
import { webSearchOf } from "./settings";
import { langName, lookupWorthy, wordQuery, type WordReq } from "../../shared/words.ts";
import { saveWordCard, wordLangsOf } from "./words";
import { looksMistyped, swapLayout } from "../../shared/layout.ts";
import { expenseQuery, type ExpenseQuery } from "../../shared/expense.ts";
import { CLIP_CMDS, clipLabel, clipQuery, translateTo, type ClipReq } from "../../shared/clip.ts";
import { saveClipNote } from "./clip";
import { ensureScratch } from "./scratch";
import { getIndex, readFile, removeFiles, writeFile } from "./store";

// ── pages to go to ───────────────────────────────────────────────────────────

const PAGES: { id: string; title: string; icon: string; href?: string; keys?: string }[] = [
  { id: "home", title: "Home", icon: "🏠", href: "#home" },
  { id: "inbox", title: "Inbox", icon: "📥", href: "#inbox", keys: "to file unfiled" },
  { id: "feed", title: "Feed", icon: "📰", href: "#inbox/feed", keys: "news rss" },
  { id: "library", title: "Library", icon: "📚", href: "#library", keys: "saved links resources reading" },
  { id: "notes", title: "Notes", icon: "📝", href: "#notes" },
  { id: "journal", title: "Today's journal", icon: "📓", keys: "diary day" },
  { id: "journals", title: "Journal", icon: "🗓️", href: "#notes/journal", keys: "calendar days diary" },
  { id: "tags", title: "Tags", icon: "#️⃣", href: "#notes/tags" },
  { id: "graph", title: "Graph", icon: "🕸️", href: "#notes/graph", keys: "links map" },
  { id: "topics", title: "Topics", icon: "🗂️", href: "#topics" },
  { id: "paths", title: "Study paths", icon: "🧭", href: "#paths", keys: "roadmaps learning" },
  { id: "people", title: "People", icon: "👤", href: "#people", keys: "authors timeline" },
  { id: "habits", title: "Habits", icon: "🔁", href: "#habits" },
  { id: "recipes", title: "Recipes", icon: "🍲", href: "#recipes", keys: "cook cooking" },
  { id: "trips", title: "Trips", icon: "🧳", href: "#trips", keys: "travel holiday vacation plan" },
  { id: "shopping", title: "Shopping list", icon: "🛒", href: "#shopping", keys: "groceries buy" },
  { id: "anime", title: "Anime", icon: "📺", href: "#anime", keys: "shows watching" },
  { id: "books", title: "Books", icon: "📚", href: "#books", keys: "reading kindle apple books shelf" },
  { id: "nutrition", title: "Nutrition", icon: "🥗", href: "#nutrition", keys: "food log protein calories" },
  { id: "review", title: "Flashcards", icon: "🃏", href: "#review", keys: "cards review study" },
  { id: "reminders", title: "Reminders", icon: "⏰", href: "#reminders" },
  { id: "ask", title: "Ask the vault", icon: "✦", href: "#ask", keys: "claude question" },
  { id: "train", title: "Training", icon: "🏋️", href: "#train", keys: "workout exercise" },
  { id: "finance", title: "Finance", icon: "💰", href: "#finance", keys: "money net worth" },
  { id: "settings", title: "Settings", icon: "⚙️", keys: "vault preferences options" },
  { id: "scratch", title: "Scratchpad", icon: "🗒️", keys: "scratch notes jot floating" },
];

/** Things to make, and the word before the text that picks them ("buy milk"). */
const MAKE: Record<Verb, { title: (arg: string) => string; icon: string; sub?: (arg: string) => string }> = {
  note: { title: (a) => `New note “${titleAndBody(a).title}”`, icon: "📝" },
  journal: { title: () => "Add to today's journal", icon: "📓", sub: (a) => a },
  shop: { title: () => "Add to the shopping list", icon: "🛒", sub: (a) => shoppingItems(a).join(" · ") },
  person: { title: (a) => `New person “${a}”`, icon: "👤" },
  recipe: { title: (a) => `New recipe “${a}”`, icon: "🍲" },
  reminder: { title: (a) => `Set a reminder: ${a}`, icon: "⏰" },
  food: { title: () => "Log food", icon: "🥗", sub: (a) => a },
  link: { title: (a) => `Save link: ${titleFromUrl(a)}`, icon: "🔗", sub: (a) => a },
};

// ── recents (per device) ─────────────────────────────────────────────────────

const RECENT_KEY = "knowledgePath.launchRecent";
function readRecent(): Recent[] {
  try { const j = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as unknown; return Array.isArray(j) ? j as Recent[] : []; } catch { return []; }
}
function noteUse(id: string) {
  if (!/^(doc|topic|go|habit|fast|anime):/.test(id)) return; // what's made from text isn't worth repeating
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(countUse(readRecent(), id, Date.now()))); } catch { /* full or private */ }
}

// ── rows ─────────────────────────────────────────────────────────────────────

const docIcon = (d: Doc) => d.resource ? TYPE_EMOJI[d.resource.type] : d.kind === "journal" ? "📓" : d.kind === "path" ? "🧭"
  : d.kind === "habit" ? d.habit?.icon ?? "🔁" : d.kind === "recipe" ? "🍲" : d.kind === "trip" ? "🧳" : d.kind === "person" ? "👤" : d.kind === "chapter" ? "📖" : "📝";

function docItem(ix: Index, d: Doc, q: string, ctx: LaunchCtx): LaunchItem {
  const url = d.resource?.url;
  const canAppend = ctx.mac && !!ctx.clip?.trim() && (d.kind === "note" || d.kind === "journal") && !d.sealed;
  return {
    id: "doc:" + d.path,
    icon: docIcon(d),
    title: d.kind === "journal" && d.date ? `Journal · ${shortDate(d.date)}` : d.title,
    sub: d.resource ? [d.resource.author, q ? snippet(d.body, q, 90) || d.resource.summary : d.resource.summary].filter(Boolean).join(" · ")
      : d.person ? [lifeText(d.person), d.person.role, d.aliases.length ? `also ${d.aliases.join(", ")}` : undefined].filter(Boolean).join(" · ") || "Person"
      : q ? snippet(d.body, q) : undefined,
    // the page opens at the first match
    href: q.trim() ? `${docHref(d.path)}?find=${encodeURIComponent(q.trim())}` : docHref(d.path),
    url,
    verb: "Open",
    actions: [
      { id: "open", label: "Open" },
      ...(url ? [{ id: "web", label: "Open the web page" }] : []),
      { id: "copyLink", label: `Copy as [[${linkNameOf(ix, d.path)}]]`, copy: `[[${linkNameOf(ix, d.path)}]]` },
      ...(url ? [{ id: "copyUrl", label: "Copy the web address", copy: url }] : []),
      ...(canAppend ? [{ id: "append", label: "Add the clipboard to the end" }] : []),
      ...(d.kind !== "topic" ? [{ id: "pin", label: d.pinned ? "Unpin" : "Pin" }] : []),
      ...((d.kind === "note" || d.kind === "journal") && !d.sealed && !d.private ? [{ id: "ask", label: "Ask Claude about it" }] : []),
    ],
  };
}

function pageItem(id: string, ix: Index): LaunchItem | undefined {
  const p = PAGES.find((x) => x.id === id);
  if (!p) return;
  let sub: string | undefined;
  if (id === "review") { const n = cardsDue(ix); sub = n ? `${n} due` : undefined; }
  return { id: "go:" + p.id, icon: p.icon, title: p.title, sub, href: p.href, verb: "Open" };
}

const cardsDue = (ix: Index) => reviewQueue(collectCards(ix, readCards()).cards, Date.now()).length;

/** Habits to log, fasts to start or end, shows to +1: rows that do something. */
function doItems(ix: Index): (LaunchItem & { keys: string; due?: boolean })[] {
  const out: (LaunchItem & { keys: string; due?: boolean })[] = [];
  const today = todayISO();
  for (const d of ix.docs.values()) {
    const h = d.habit;
    if (d.kind !== "habit" || !h || h.archived) continue;
    const icon = h.icon ?? (h.timer ? "⏱️" : "🔁");
    if (h.timer) {
      const so = h.started ? hoursSince(h.started, new Date()) : 0;
      const aim = timerAim(h);
      out.push(h.started
        ? { id: "fast:" + d.path, icon, title: `End ${d.title}`, sub: `${fmtHours(so)}${aim ? ` of ${fmtHours(aim)}` : ""} so far`, verb: "End", keys: `${d.title} fast timer stop end`, due: true }
        : { id: "fast:" + d.path, icon, title: `Start ${d.title}`, sub: "Choose how long", verb: "Start", keys: `${d.title} fast timer begin`, href: docHref(d.path) });
      continue;
    }
    const done = !!d.log?.some((e) => e.date === today);
    out.push({
      id: "habit:" + d.path, icon, title: d.title,
      sub: done ? "Habit · done today (↩ removes it)" : h.unit ? "Habit · log today's amount" : "Habit · log today",
      verb: done ? "Remove" : "Log", keys: "habit log tick done today", href: docHref(d.path), due: !done && h.goal.per === "day",
      actions: [{ id: "do", label: done ? "Remove today's" : "Log today" }, { id: "open", label: "Open" }],
    });
  }
  const anime = readFile(ANIME_PATH);
  if (anime != null) {
    for (const s of parseAnime(splitFrontmatter(anime).body).shows) {
      if (s.status !== "watching") continue;
      const n = nextEpisode(s);
      out.push({ id: "anime:" + s.key, icon: "📺", title: `+1 ${s.title}`, sub: `Episode ${n}${s.total ? ` of ${s.total}` : ""}`, verb: "+1", keys: `${s.title} anime episode watched`, href: "#anime" });
    }
  }
  return out;
}

/** The rows for what's typed. `limit`: how many files at most. */
export function launchItems(ix: Index, q: string, ctx: LaunchCtx, limit = 30): LaunchItem[] {
  const s = q.trim();
  const dos = doItems(ix);
  if (!s) return zeroItems(ix, ctx, dos);

  const out: LaunchItem[] = [];
  const seen = new Set<string>();
  const add = (it?: LaunchItem) => { if (it && !seen.has(it.id)) { seen.add(it.id); out.push(it); } };

  // a word first picks what to make: "buy milk, eggs"
  const v = verbOf(s);
  if (v && (v.verb !== "link" || isHttpUrl(v.arg))) add(makeItem(v.verb, v.arg));
  // a site's keyword first: "yt lofi"
  const w = parseWeb(s);
  if (w) add({ id: "web:" + w.engine.id, icon: "🌐", title: `Search ${w.engine.name} for “${w.terms}”`, url: webUrl(w.engine, w.terms), verb: "Search" });
  if (isHttpUrl(s)) add(makeItem("link", s));
  // "spent 45 coffee": an expense for Finance (PLAN.md §28)
  const ex = expenseQuery(s);
  if (ex) add(expenseItem(ex));
  // a word to look up: "def kot", "tr cat to greek"
  const wq = wordQuery(s);
  if (wq) add(wordItem(wq));

  // commands named by what's typed: pages, habits, fasts, shows
  const named = [
    ...PAGES.map((p) => ({ it: pageItem(p.id, ix)!, score: matchScore(s, p.title, p.keys) })),
    ...dos.map((d) => ({ it: d as LaunchItem, score: matchScore(s, d.title, d.keys) })),
  ].filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
  for (const x of named) if (x.score >= 2) add(x.it);
  // Claude on the clipboard (PLAN.md §28): "clip", "clip <question>", or a command's name; the launcher has the
  // clipboard's text already, ⌘K reads it on ↩
  const clip = ctx.mac ? (ctx.clip ?? "").trim() : undefined;
  if (!ctx.mac || clip) {
    const cq = clipQuery(s);
    if (cq && "all" in cq) for (const c of CLIP_CMDS) add(clipItem({ cmd: c.cmd }, clip));
    else if (cq) add(clipItem(cq, clip));
    else for (const c of CLIP_CMDS) { const sc = matchScore(s, c.title, c.keys); if (sc >= 2 || (sc === 1 && s.length >= 4)) add(clipItem({ cmd: c.cmd }, clip)); }
  }

  // after a site's keyword, the vault is searched for the words alone
  let words = w ? w.terms : s;
  let found = search(ix, words, limit);
  // typed with the other keyboard layout (PLAN.md §28): "akuo" for "שלום"; its results when it finds better ones
  const alt = !w && !v ? swapLayout(s) : null;
  if (alt) {
    const odd = looksMistyped(s);
    const altFound = search(ix, alt, limit);
    const inTitle = (d: Doc | undefined, t: string) => !!d && d.title.toLowerCase().includes(t.toLowerCase());
    if (altFound.length && (!found.length || odd || (inTitle(altFound[0], alt) && !inTitle(found[0], s)))) {
      add(layoutItem(alt, true));
      words = alt;
      found = altFound;
    } else if (odd) add(layoutItem(alt, false));
  }
  const lower = words.toLowerCase();
  for (const t of ix.topicOrder.map((id) => ix.topics.get(id)!).filter((t) => t.name.toLowerCase().includes(lower)).slice(0, 5)) {
    add({ id: "topic:" + t.id, icon: { color: t.color ? `var(--s${t.color})` : "var(--s-other)" }, title: t.name, sub: t.parent ? ix.topics.get(t.parent)?.name : "Topic", href: topicHref(t.id), verb: "Open" });
  }
  for (const d of found) {
    if (d.kind === "topic") continue;
    // a habit's row logs it (Open is in ⌘K)
    if (d.kind === "habit") { add(dos.find((x) => x.id === "habit:" + d.path || x.id === "fast:" + d.path)); continue; }
    add(docItem(ix, d, words, ctx));
  }
  for (const x of named) if (x.score === 1) add(x.it);

  if (!v && !w) {
    add(makeItem("note", s));
    add(makeItem("journal", s));
    add(makeItem("shop", s));
  }
  if (!v && !w && !wq && lookupWorthy(s)) add(wordItem({ word: s }));
  add({ id: "ask", icon: "✦", title: `Ask Claude: ${words}`, sub: "An answer from your vault, with sources", href: askHref(words), verb: "Ask" });
  const e = webSearchOf();
  if (!w) add({ id: "web:" + e.id, icon: "🌐", title: `Search ${e.name} for “${s}”`, url: webUrl(e, s), verb: "Search" });
  return out;
}

/** The row that opens the expense view (⌘K and the launcher open it themselves). */
function expenseItem(e: ExpenseQuery): LaunchItem {
  const amount = `${e.currency === "USD" ? "$" : "₪"}${e.amount.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  const setUp = (() => { try { return !!localStorage.getItem("knowledgePath.finance.lock"); } catch { return false; } })();
  return {
    id: "fin:expense", icon: "💸", title: `Add an expense: ${amount}${e.note ? ` · ${e.note}` : ""}`,
    sub: setUp ? "Finance · choose the category, then ↩" : "Finance isn't set up on this device yet",
    arg: JSON.stringify(e), verb: "Add",
  };
}

/** A Claude command on the clipboard; ⌘K and the launcher open the clip view themselves. */
function clipItem(r: ClipReq, text: string | undefined): LaunchItem {
  const icon = r.cmd === "ask" ? "✦" : CLIP_CMDS.find((c) => c.cmd === r.cmd)!.icon;
  const title = r.cmd === "translate" && text ? `Translate the clipboard into ${translateTo(text)}` : clipLabel(r);
  const shown = text ? text.replace(/\s+/g, " ").slice(0, 90) : "";
  return {
    id: `clip:${r.cmd}`, icon, title, arg: JSON.stringify(r), verb: "Ask Claude",
    sub: text ? `“${shown}${text.length > 90 ? "…" : ""}” · Claude` : "Claude reads the clipboard when you press ↩",
  };
}

/** "Did you mean “שלום”?": ↩ puts it in the search field (the launcher and ⌘K do that themselves). */
function layoutItem(alt: string, swapped: boolean): LaunchItem {
  const he = /[\u05d0-\u05ea]/.test(alt);
  return {
    id: "layout:" + alt, icon: "⌨️", title: `Did you mean “${alt}”?`, arg: alt, verb: "Use it",
    sub: `Typed with the ${he ? "English" : "Hebrew"} keyboard${swapped ? "; below, what “" + alt + "” finds" : ""}`,
  };
}

/** The row that opens the word view (PLAN.md §27): ⌘K and the launcher open it themselves, with my languages. */
function wordItem(r: WordReq): LaunchItem {
  return {
    id: "word:look", icon: "📖",
    title: r.to ? `Translate “${r.word}” into ${langName(r.to)}` : `Look up “${r.word}”${r.lang ? ` (${langName(r.lang)})` : ""}`,
    sub: r.to ? "Wiktionary's meanings; More with Claude translates" : "Wiktionary's meanings, to keep as flashcards",
    arg: JSON.stringify({ ...r, langs: wordLangsOf() }), verb: "Look up",
  };
}

function makeItem(verb: Verb, arg: string): LaunchItem {
  const m = MAKE[verb];
  return { id: "new:" + verb, icon: m.icon, title: m.title(arg), sub: m.sub?.(arg), arg, verb: verb === "food" || verb === "reminder" || verb === "recipe" ? "Open" : "Save" };
}

/** Nothing typed: the link to save, what's going on, then what I use most. */
function zeroItems(ix: Index, ctx: LaunchCtx, dos: (LaunchItem & { due?: boolean })[]): LaunchItem[] {
  const out: LaunchItem[] = [];
  const link = ctx.mac ? ctx.pageUrl ?? firstUrl(ctx.clip ?? "") : undefined;
  if (link) {
    const title = ctx.pageUrl ? ctx.pageTitle || titleFromUrl(link) : titleFromUrl(link);
    out.push({
      id: "cap:link", icon: "🔗", title: `Save link: ${title}`, sub: `${link} · from ${ctx.pageUrl ? "the tab in front" : "the clipboard"}`, url: link, arg: link, verb: "Save",
      actions: [{ id: "save", label: "Save to the Inbox" }, { id: "form", label: "Choose a topic…" }],
    });
  }
  // a safe row first (↩ on nothing typed opens today's journal), then what's going on
  out.push(pageItem("journal", ix)!);
  if (cardsDue(ix)) out.push(pageItem("review", ix)!);
  for (const d of dos) if (d.id.startsWith("fast:") && d.due) out.push(d);
  for (const d of dos) if (d.id.startsWith("habit:") && d.due && out.length < 7) out.push(d);
  const shown = new Set(out.map((x) => x.id));
  for (const r of byFrecency(readRecent(), Date.now())) {
    if (out.length >= 14) break;
    if (shown.has(r.id)) continue;
    const it = fromId(ix, r.id, ctx, dos);
    if (it) { out.push(it); shown.add(it.id); }
  }
  return out;
}

const firstUrl = (s: string) => s.match(/https?:\/\/[^\s<>"]+/)?.[0];

/** A recent row again, as it is now (gone: nothing). */
function fromId(ix: Index, id: string, ctx: LaunchCtx, dos: LaunchItem[]): LaunchItem | undefined {
  const [kind, rest] = [id.slice(0, id.indexOf(":")), id.slice(id.indexOf(":") + 1)];
  if (kind === "doc") { const d = ix.docs.get(rest); return d ? docItem(ix, d, "", ctx) : undefined; }
  if (kind === "topic") { const t = ix.topics.get(rest); return t ? { id, icon: { color: t.color ? `var(--s${t.color})` : "var(--s-other)" }, title: t.name, sub: "Topic", href: topicHref(t.id), verb: "Open" } : undefined; }
  if (kind === "go") return pageItem(rest, ix);
  return dos.find((d) => d.id === id);
}

// ── running a row ────────────────────────────────────────────────────────────

let undoNext: (() => void) | null = null;

/** What ⌘Z in the launcher undoes, for a change made outside a row (a quick expense). */
export function setLaunchUndo(f: (() => void) | null) { undoNext = f; }

/** Run the last row's Undo (⌘Z in the launcher). */
export function undoLaunch(): boolean {
  const u = undoNext;
  undoNext = null;
  if (!u) return false;
  hideToast();
  u();
  return true;
}

/** Open a web page in the browser: the default one from the Mac app, a new tab elsewhere (the iPhone's goes to Chrome
    through externalLinks, which listens for clicks on links). */
export function openWeb(url: string) {
  // window.open is the old Mac app's way out: its scope for the opener has no URLs, but its new-window handler
  // sends other sites to the default browser
  if (inMacApp()) { void openOutside(url).catch(() => window.open(url, "_blank", "noopener")); return; }
  const a = document.createElement("a");
  a.href = url; a.target = "_blank"; a.rel = "noopener";
  document.body.append(a);
  a.click();
  a.remove();
}

/** Run a row (`action`: one of its ⌘K actions; none = ↩). In the launcher, what opens a page or a sheet says so
    (`open`), and the change's Undo toast becomes the launcher's ⌘Z. */
export function runLaunch(item: LaunchItem, action: string | undefined, ctx: LaunchCtx): LaunchResult {
  const before = currentToast()?.id;
  let open = false;
  const nav = (href: string) => { open = true; go(href); };
  const sheet = (r: SheetReq) => { open = true; openSheet(r); };
  let r: LaunchResult;
  try {
    r = run(item, action, ctx, nav, sheet);
    noteUse(item.id);
  } catch (e) {
    return { ok: false, text: e instanceof Error ? e.message : "That didn't work" };
  }
  const t = currentToast();
  undoNext = null;
  if (t && t.id !== before) {
    if (t.action?.label === "Undo") { undoNext = t.action.run; r = { ...r, text: r.text ?? t.text, undo: true }; }
    else r = { ...r, text: r.text ?? t.text };
  }
  return { ...r, open: r.open || open };
}

function run(item: LaunchItem, action: string | undefined, ctx: LaunchCtx, nav: (h: string) => void, sheet: (r: SheetReq) => void): LaunchResult {
  const ix = getIndex();
  const id = item.id;
  const kind = id.slice(0, id.indexOf(":") >= 0 ? id.indexOf(":") : id.length);
  const rest = id.slice(kind.length + 1);
  const ok = (text?: string): LaunchResult => ({ ok: true, text });

  switch (kind) {
    case "doc": {
      const d = ix.docs.get(rest);
      if (!d) throw new Error("It isn't in the vault any more");
      if (action === "web" && d.resource?.url) { openWeb(d.resource.url); return ok(); }
      if (action === "copyLink") return { ok: true, copy: `[[${linkNameOf(ix, d.path)}]]`, text: "Copied the link" };
      if (action === "copyUrl" && d.resource?.url) return { ok: true, copy: d.resource.url, text: "Copied the web address" };
      if (action === "append") { appendTo(d, ctx.clip ?? ""); return ok(); }
      if (action === "pin") { setPinned(d.path, !d.pinned); return ok(d.pinned ? "Unpinned" : "Pinned"); }
      if (action === "ask") { nav(docHref(d.path)); sheet({ kind: "ask", path: d.path }); return ok(); }
      nav(item.href ?? docHref(d.path));
      return ok();
    }
    case "topic": nav(item.href ?? topicHref(rest)); return ok();
    case "go":
      if (rest === "settings") sheet({ kind: "data" });
      // the scratch note's page (the Mac launcher shows its floating window instead)
      else if (rest === "scratch") nav(docHref(ensureScratch()));
      else if (rest === "journal") nav(docHref(journalPath(todayISO())));
      else nav(item.href ?? "#home");
      return ok();
    case "habit": {
      const d = ix.docs.get(rest);
      if (!d?.habit) throw new Error("That habit isn't in the vault any more");
      if (action === "open") { nav(docHref(d.path)); return ok(); }
      const today = todayISO();
      if (d.log?.some((e) => e.date === today)) { unlogHabit(d.path, today, `${d.title}, today`); return ok(); }
      // an amount is asked on its page
      if (d.habit.unit) { nav(docHref(d.path)); return ok(); }
      const was = readFile(d.path)!;
      logHabit(d.path, today);
      showToast(`${d.title}: logged today`, { label: "Undo", run: () => writeFile(d.path, was) });
      return ok();
    }
    case "fast": {
      const d = ix.docs.get(rest);
      if (!d?.habit) throw new Error("That timer isn't in the vault any more");
      if (d.habit.started) { endTimer(d.path, d.title); return ok(); }
      nav(docHref(d.path));
      sheet({ kind: "timer", path: d.path });
      return ok();
    }
    case "anime": {
      if (plusOne(rest)) { nav("#anime"); sheet({ kind: "anime", key: rest, finish: true }); }
      return ok();
    }
    case "cap": {
      // the link on the clipboard or in the tab in front, to the Inbox
      const u = item.arg ?? "";
      const title = ctx.pageUrl === u && ctx.pageTitle ? ctx.pageTitle : undefined;
      const path = createResource({ title: title ?? titleFromUrl(u), url: u, type: guessType(u) ?? "article", topics: [], status: "saved", provisional: !title });
      showToast("Saved to the Inbox", { label: "Undo", run: () => removeFiles([path]) });
      return ok();
    }
    case "new": return make(rest as Verb, item.arg ?? "", ctx, nav, sheet);
    case "ask": nav(item.href ?? askHref()); return ok();
    case "web": if (item.url) openWeb(item.url); return ok();
    case "clip": {
      // keeping an answer (the clip view runs Claude itself)
      if (rest !== "save") return { ok: false, text: "Nothing to do" };
      const a = JSON.parse(item.arg ?? "{}") as { req: ClipReq; text: string; answer: string; model: string };
      saveClipNote(a.req, a.text, a.answer, a.model);
      return ok();
    }
    case "word": {
      // a word's card, from the word view (the view itself opens in ⌘K and the launcher, never here)
      // a launcher from before the word view (the Mac app's launcher window keeps the code it started with) hands the
      // look-up over: open it here, in ⌘K
      if (rest === "look") { sheet({ kind: "search", word: JSON.parse(item.arg ?? "{}") as unknown }); return ok(); }
      if (rest !== "save") return { ok: false, text: "Nothing to do" };
      const a = JSON.parse(item.arg ?? "{}") as { code?: string; front?: string; back?: string };
      const r = saveWordCard(a.code ?? "", a.front ?? "", a.back ?? "");
      return r.ok ? ok(r.text) : { ok: false, text: r.text };
    }
  }
  return { ok: false, text: "Nothing to do" };
}

function make(verb: Verb, arg: string, ctx: LaunchCtx, nav: (h: string) => void, sheet: (r: SheetReq) => void): LaunchResult {
  const text = arg.trim();
  if (!text) throw new Error("Type something first");
  switch (verb) {
    case "note": {
      const { title, body } = titleAndBody(text);
      const path = createNote({ title, body: body ? body + "\n" : "" });
      showToast("Note saved to the Inbox", { label: "Undo", run: () => removeFiles([path]) });
      // in the app, open it to go on writing; from the launcher, stay where I was
      if (!ctx.mac) nav(docHref(path));
      return { ok: true };
    }
    case "journal": appendTo(undefined, text); return { ok: true };
    case "shop": {
      const items = shoppingItems(text);
      addToShopping(items.map((t) => ({ text: t })), items.length === 1 ? `Added ${items[0]} to the shopping list` : undefined);
      return { ok: true };
    }
    case "person": { nav(docHref(createPerson(text))); return { ok: true }; }
    case "recipe": sheet({ kind: "capture", init: { mode: "recipe", title: text } }); return { ok: true };
    case "reminder": sheet({ kind: "capture", init: { mode: "reminder", title: text } }); return { ok: true };
    case "food": nav(`#nutrition/${todayISO()}`); sheet({ kind: "foodAdd", date: todayISO(), text }); return { ok: true };
    case "link": {
      if (!isHttpUrl(text)) throw new Error("That doesn't look like a web address (it should start with https://).");
      const path = createResource({ title: titleFromUrl(text), url: text, type: guessType(text) ?? "article", topics: [], status: "saved", provisional: true });
      showToast("Saved to the Inbox", { label: "Undo", run: () => removeFiles([path]) });
      return { ok: true };
    }
  }
}

/** Add text as a paragraph at the end of a note (none: today's journal, made if it isn't there), with Undo. */
function appendTo(d: Doc | undefined, text: string) {
  const t = text.trim();
  if (!t) throw new Error("The clipboard has no text");
  const path = d?.path ?? journalPath(todayISO());
  const before = readFile(path);
  if (before != null && isSealed(before)) throw new Error("That's a locked note this device can't open yet");
  const next = before == null ? appendParagraph("", t) : setBody(before, appendParagraph(splitFrontmatter(before).body, t));
  writeFile(path, next);
  showToast(d ? `Added to ${d.title}` : "Added to today's journal", { label: "Undo", run: () => { if (before == null) removeFiles([path]); else writeFile(path, before); } });
}
