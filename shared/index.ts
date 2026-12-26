/* Everything the app knows about the vault, worked out from the files: topics and their tree,
   which items are in which topic, links, backlinks and tags. Rebuilt after every change; each
   file is only parsed again when its text changed (parseDoc is cached by the caller). */
import { periodOf, type Period } from "./periods.ts";
import {
  basename, dirname, excerpt, extractLinks, extractTags, firstLine, FOLDER, journalDate, kindOf, mapLinks, refTarget, resourceOf,
  slug, splitFrontmatter, strList, type Kind, type Link, type Resource,
} from "./vault.ts";
import { habitOf, parseLog, parseStamp, type Habit, type LogEntry } from "./habits.ts";
import { parseRecipe, recipeOf, summarize, type Recipe, type RecipeSummary } from "./recipes.ts";
import { parseTrip, summarizeTrip, tripOf, type TripInfo, type TripSummary } from "./trips.ts";
import { isLockedName, privateIn, sealedPayload } from "./private.ts";
import { chapterOf, type ChapterInfo } from "./books.ts";
import { remindOf, type NoteRemind } from "./reminders.ts";
import { SHOPPING_PATH } from "./shopping.ts";
import { isTemplatePath } from "./templates.ts";
import { aliasesOf, emptyPeople, linkPeople, personOf, type PeopleIndex, type Person } from "./people.ts";

export interface Doc {
  path: string;
  kind: Kind;
  name: string;
  title: string;
  fm: Record<string, unknown>;
  body: string;
  links: Link[];
  tags: string[];
  topicRefs: string[];
  resource?: Resource;
  habit?: Habit;
  /** a habit's log, newest first */
  log?: LogEntry[];
  recipe?: Recipe;
  /** a recipe's ingredient names, the days it was cooked (newest first) and its total time */
  cooking?: RecipeSummary;
  /** a trip's dates, cities and who with (Trips/…) */
  trip?: TripInfo;
  /** what a trip's note adds up to: places, days planned, bookings (the next from today), packing */
  tripSum?: TripSummary;
  /** a person's life dates, other names and role (People/…) */
  person?: Person;
  /** `aliases:` (Obsidian's other names for a note): a [[link]] to one opens this file */
  aliases: string[];
  /** a book chapter's place in its book (Books/…) */
  chapter?: ChapterInfo;
  date?: string;
  excerpt: string;
  mtime: number;
  /** `private: true`: encrypted in the vault (shared/private.ts) */
  private?: boolean;
  /** still encrypted on this device (no passphrase yet): the body is empty here */
  sealed?: boolean;
  /** `pinned: 2026-11-25T16:30` (when it was pinned, local time) or `pinned: true`: kept at hand on Home and in the sidebar */
  pinned?: boolean;
  /** when it was pinned ("" for `pinned: true`), for the order */
  pinnedAt?: string;
  /** the day it was made: `created:` (notes), else `added:` (saved links, recipes), "YYYY-MM-DD" */
  created?: string;
  /** `updated:`, the last change made in the app, local time "YYYY-MM-DDTHH:MM" */
  updated?: string;
  /** `remind:` (+ `repeat:`): a reminder set on the page (PLAN.md §20); never on a habit */
  remind?: NoteRemind;
  /** `period:` the years a page is about (a saved link, a note, a topic), for a topic's timeline (shared/periods.ts) */
  period?: Period;
}

const dayOf = (v: unknown): string | undefined => {
  if (v instanceof Date && !isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : undefined;
};

/** Newest change first: `updated:`, else the day it was made, else when it changed on this device. */
export const byRecentlyUpdated = (a: Doc, b: Doc) =>
  (b.updated ?? b.created ?? "").localeCompare(a.updated ?? a.created ?? "") || b.mtime - a.mtime || a.title.localeCompare(b.title);

export interface Topic {
  id: string;
  name: string;
  path: string;
  parent?: string;
  children: string[];
  icon?: string;
  color?: number;
  description?: string;
  depth: number;
}

export interface Index {
  docs: Map<string, Doc>;
  topics: Map<string, Topic>;
  /** top-level topics, then each one's children, depth first, sorted by name */
  topicOrder: string[];
  /** item path → topic ids it belongs to directly */
  topicsOf: Map<string, string[]>;
  /** topic id → item paths directly in it */
  itemsOf: Map<string, string[]>;
  backlinks: Map<string, string[]>;
  tags: Map<string, string[]>;
  /** file name (or an alias no file has as its name) → paths, lower case */
  byName: Map<string, string[]>;
  /** people, their works and who wrote what (shared/people.ts) */
  people: PeopleIndex;
}

export function parseDoc(path: string, content: string, mtime = 0): Doc {
  const kind = kindOf(path);
  const split = splitFrontmatter(content);
  const { fm } = split;
  const sealed = sealedPayload(split.body) != null;
  const body = sealed ? "" : split.body;
  const name = basename(path);
  const date = kind === "journal" ? journalDate(path) : undefined;
  const fmTitle = typeof fm.title === "string" && fm.title.trim() ? fm.title.trim() : undefined;
  return {
    path, kind, name, fm, body, mtime, date,
    private: privateIn(split) || undefined, sealed: sealed || undefined,
    ...pinOf(kind, fm.pinned),
    created: dayOf(fm.created) ?? dayOf(fm.added), updated: parseStamp(fm.updated) ?? dayOf(fm.updated),
    remind: remindOf(kind, fm),
    period: kind === "hub" || kind === "journal" || kind === "person" ? undefined : periodOf(fm.period),
    // a locked note's file name is neutral: its title is in its frontmatter (or its first line, or just "Locked note")
    title: fmTitle ?? (isLockedName(name) ? firstLine(body) || "Locked note" : name === "Untitled" ? firstLine(body) || name : name),
    links: kind === "hub" ? [] : extractLinks(body),
    tags: kind === "hub" ? [] : extractTags(body, fm),
    topicRefs: strList(fm.topics).map(refTarget).filter(Boolean),
    resource: kind === "resource" ? resourceOf(fm) : undefined,
    habit: kind === "habit" ? habitOf(fm) : undefined,
    log: kind === "habit" ? parseLog(body) : undefined,
    recipe: kind === "recipe" ? recipeOf(fm) : undefined,
    cooking: kind === "recipe" ? summarize(recipeOf(fm), body) : undefined,
    trip: kind === "trip" ? tripOf(fm) : undefined,
    tripSum: kind === "trip" ? summarizeTrip(body) : undefined,
    chapter: kind === "chapter" ? chapterOf(fm) : undefined,
    person: kind === "person" ? personOf(fm) : undefined,
    aliases: kind === "hub" ? [] : aliasesOf(fm),
    excerpt: kind === "hub" ? "" : excerpt(kind === "habit" ? body.replace(/^##\s+log\s*$[\s\S]*/im, "") : kind === "recipe" ? parseRecipe(body).intro : kind === "trip" ? parseTrip(body).intro : body),
  };
}

export const topicIdOf = (path: string) => path.slice(FOLDER.topics.length + 1).replace(/\.md$/i, "");

/** A link's target as a vault path without ".md": `./` and `../` (Obsidian's relative links) worked out from the
    linking file's folder (without one, dropped), empty and `.` parts dropped, so it's never a path the vault can't
    hold. */
export function linkTarget(target: string, from?: string): string {
  const t = target.replace(/\.md$/i, "").trim();
  const segs = t.split("/");
  if (!segs.some((x) => x === "" || x === "." || x === "..")) return t;
  const relative = segs[0] === "." || segs[0] === "..";
  const out = relative && from ? dirname(from).split("/").filter(Boolean) : [];
  for (const x of segs) {
    const s = x.trim();
    if (!s || s === ".") continue;
    if (s === "..") out.pop(); else out.push(s);
  }
  return out.join("/");
}

/** Resolve a [[link]] target to a path, the way Obsidian does: by file name, or by path when it has a folder. */
export function resolve(ix: Pick<Index, "byName" | "docs">, target: string, from?: string): string | undefined {
  const t = linkTarget(target, from);
  if (!t) return undefined;
  const key = t.toLowerCase();
  if (key.includes("/")) {
    const exact = ix.docs.has(t + ".md") ? t + ".md" : undefined;
    if (exact) return exact;
    for (const p of ix.docs.keys()) {
      const lp = p.toLowerCase().replace(/\.md$/, "");
      if (lp === key || lp.endsWith("/" + key)) return p;
    }
    return undefined;
  }
  const c = ix.byName.get(key);
  if (!c?.length) return undefined;
  if (c.length === 1 || !from) return c[0];
  const dir = dirname(from);
  return c.find((p) => dirname(p) === dir) ?? c[0];
}

/** Topics by id and by name, lower case. */
function topicKeys(topics: Map<string, Topic>, order: string[]): Map<string, string> {
  const keys = new Map<string, string>();
  for (const id of order) {
    const t = topics.get(id)!;
    keys.set(id.toLowerCase(), id);
    if (!keys.has(t.name.toLowerCase())) keys.set(t.name.toLowerCase(), id);
  }
  return keys;
}
/** The topic a reference names: its id, its name, its file's path as Obsidian writes it (`Topics/…`), or the name at the end
    of a path that isn't there any more (its parent was renamed elsewhere) when only one topic has it. */
function topicIn(keys: Map<string, string>, ref: string): string | undefined {
  const r = ref.toLowerCase();
  const exact = keys.get(r) ?? keys.get(r.replace(/^topics\//, ""));
  if (exact || !r.includes("/")) return exact;
  const last = basename(r);
  const same = new Set([...keys.values()].filter((id) => basename(id).toLowerCase() === last));
  return same.size > 1 ? undefined : keys.get(last) ?? [...same][0];
}

/** The file a [[link]] written in `from` opens. In a `topics:` property (`inTopics`) that's the topic of that name, even
    when a note has the name too. */
export function linkOpens(ix: Index, target: string, from: string, inTopics = false): string | undefined {
  const id = inTopics ? topicIn(topicKeys(ix.topics, ix.topicOrder), target) : undefined;
  return id ? ix.topics.get(id)!.path : resolve(ix, target, from);
}

/** What a [[link]] to `path` says: its name, or its path when another file has the name too. In a `topics:` property that's
    the topic's name or its id. */
function linkTo(ix: Index, path: string, inTopics: boolean): string {
  const name = basename(path);
  if (inTopics) { const id = topicIdOf(path); return topicKeys(ix.topics, ix.topicOrder).get(name.toLowerCase()) === id && [...ix.topics.values()].filter((t) => t.name.toLowerCase() === name.toLowerCase()).length < 2 ? name : id; }
  return (ix.byName.get(name.toLowerCase()) ?? []).some((p) => p !== path && basename(p).toLowerCase() === name.toLowerCase()) ? path.replace(/\.md$/i, "") : name;
}

/** A file's text after files were renamed, moved or made: every [[link]] opens what it opened before (`was`: the index and
    the file's own path then; `now`: the same today; `moved`: old path → new). Only links named as one of `names` (lower
    case) are looked at. */
export function keepLinks(text: string, was: { ix: Index; path: string }, now: { ix: Index; path: string }, moved: Map<string, string>, names: Set<string>): string {
  return mapLinks(text, (target, inTopics, alias) => {
    const last = basename(linkTarget(target, was.path)).toLowerCase();
    if (!names.has(last)) return null;
    const topical = inTopics();
    const opened = linkOpens(was.ix, target, was.path, topical);
    if (!opened) return null;
    const to = moved.get(opened) ?? opened;
    // it still says the file's name and not the folder it left, and still opens it
    if (last === basename(to).toLowerCase() && !(to !== opened && target.includes("/")) && linkOpens(now.ix, target, now.path, topical) === to) return null;
    const next = linkTo(now.ix, to, topical);
    return topical && !alias && next.includes("/") ? `${next}|${basename(to)}` : next;
  });
}

export function buildIndex(docs: Map<string, Doc>): Index {
  const byName = new Map<string, string[]>();
  for (const p of docs.keys()) {
    const k = basename(p).toLowerCase();
    const arr = byName.get(k);
    if (arr) arr.push(p); else byName.set(k, [p]);
  }
  for (const arr of byName.values()) arr.sort((a, b) => a.length - b.length || a.localeCompare(b));
  // aliases, as Obsidian has them: a [[link]] to an alias opens the file, unless a file has that name or two claim it
  const aliasOwners = new Map<string, string[]>();
  for (const d of docs.values()) for (const a of d.aliases) {
    const k = a.toLowerCase();
    if (byName.has(k)) continue;
    const o = aliasOwners.get(k);
    if (o) { if (!o.includes(d.path)) o.push(d.path); } else aliasOwners.set(k, [d.path]);
  }
  for (const [k, o] of aliasOwners) if (o.length === 1) byName.set(k, o);

  // topics
  const topics = new Map<string, Topic>();
  for (const d of docs.values()) {
    if (d.kind !== "topic") continue;
    const id = topicIdOf(d.path);
    const color = typeof d.fm.color === "number" ? d.fm.color : undefined;
    topics.set(id, {
      id, name: d.title, path: d.path, children: [], depth: 0,
      icon: typeof d.fm.icon === "string" ? d.fm.icon : undefined,
      color: color && color >= 1 && color <= 8 ? Math.round(color) : undefined,
      description: typeof d.fm.description === "string" ? d.fm.description : undefined,
    });
  }
  for (const t of topics.values()) {
    // parent: the nearest folder above that is itself a topic
    const parts = t.id.split("/");
    for (let n = parts.length - 1; n > 0; n--) {
      const pid = parts.slice(0, n).join("/");
      if (topics.has(pid)) { t.parent = pid; break; }
    }
    if (t.parent) topics.get(t.parent)!.children.push(t.id);
  }
  const byTopicName = (a: string, b: string) => topics.get(a)!.name.localeCompare(topics.get(b)!.name);
  const topicOrder: string[] = [];
  const walk = (id: string, depth: number) => {
    const t = topics.get(id)!;
    t.depth = depth;
    t.children.sort(byTopicName);
    topicOrder.push(id);
    for (const c of t.children) walk(c, depth + 1);
  };
  [...topics.values()].filter((t) => !t.parent).map((t) => t.id).sort(byTopicName).forEach((id) => walk(id, 0));
  // inherit icon and colour from the parent
  for (const id of topicOrder) {
    const t = topics.get(id)!;
    if (t.parent) {
      const p = topics.get(t.parent)!;
      t.icon ??= p.icon;
      t.color ??= p.color;
    }
  }

  // topic lookup by id, name and tag
  const topicKey = topicKeys(topics, topicOrder);
  const topicTag = new Map<string, string>();
  for (const id of topicOrder) {
    const t = topics.get(id)!;
    topicTag.set(slug(id), id);
    if (!topicTag.has(slug(t.name))) topicTag.set(slug(t.name), id);
  }
  const findTopic = (ref: string) => topicIn(topicKey, ref);

  const ix: Index = { docs, topics, topicOrder, topicsOf: new Map(), itemsOf: new Map(), backlinks: new Map(), tags: new Map(), byName, people: emptyPeople() };
  const push = <K, V>(m: Map<K, V[]>, k: K, v: V) => { const a = m.get(k); if (a) { if (!a.includes(v)) a.push(v); } else m.set(k, [v]); };

  for (const d of docs.values()) {
    // what's left of the food log (PLAN.md §59) is private: its links and tags don't show it anywhere
    if (d.kind === "hub" || d.kind === "food") continue;
    for (const l of d.links) {
      const p = resolve(ix, l.target, d.path);
      if (p && p !== d.path) push(ix.backlinks, p, d.path);
    }
    for (const t of d.tags) push(ix.tags, t, d.path);
    if (d.kind === "topic") continue;
    const mine = new Set<string>();
    for (const r of d.topicRefs) { const id = findTopic(r); if (id) mine.add(id); }
    for (const l of d.links) {
      const p = resolve(ix, l.target, d.path);
      if (p && docs.get(p)?.kind === "topic") mine.add(topicIdOf(p));
    }
    for (const tag of d.tags) { const id = topicTag.get(tag); if (id) mine.add(id); }
    if (mine.size) {
      ix.topicsOf.set(d.path, [...mine]);
      for (const id of mine) push(ix.itemsOf, id, d.path);
    }
  }
  ix.people = linkPeople(ix, (target, from) => resolve(ix, target, from));
  return ix;
}

/** A topic and all the topics under it. */
export function subtree(ix: Index, id: string): string[] {
  const out: string[] = [];
  const go = (x: string) => { out.push(x); for (const c of ix.topics.get(x)?.children ?? []) go(c); };
  if (ix.topics.has(id)) go(id);
  return out;
}

/** Items in a topic, with or without its subtopics. */
export function itemsIn(ix: Index, id: string, deep = true): Doc[] {
  const ids = deep ? subtree(ix, id) : [id];
  const seen = new Set<string>();
  const out: Doc[] = [];
  for (const t of ids) for (const p of ix.itemsOf.get(t) ?? []) {
    if (seen.has(p)) continue;
    seen.add(p);
    const d = ix.docs.get(p);
    if (d) out.push(d);
  }
  return out;
}

/** The chain of topics from the top down to this one. */
export function ancestry(ix: Index, id: string): Topic[] {
  const out: Topic[] = [];
  for (let t = ix.topics.get(id); t; t = t.parent ? ix.topics.get(t.parent) : undefined) out.unshift(t);
  return out;
}

/** A file's pin: `pinned: true`, or the time it was pinned (any date or date-time Obsidian writes). Not for topics or app data. */
function pinOf(kind: Kind, v: unknown): { pinned?: boolean; pinnedAt?: string } {
  if (kind === "hub" || kind === "topic" || v == null || v === false) return {};
  if (v === true) return { pinned: true, pinnedAt: "" };
  const at = parseStamp(v) ?? (v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : undefined);
  return at === undefined ? {} : { pinned: true, pinnedAt: at };
}

/** Pinned items, the most recently pinned first (then by title). */
export function pinnedDocs(ix: Index): Doc[] {
  return [...ix.docs.values()].filter((d) => d.pinned)
    .sort((a, b) => (b.pinnedAt ?? "").localeCompare(a.pinnedAt ?? "") || a.title.localeCompare(b.title));
}

/** Items waiting to be sorted: resources and notes in no topic yet, except ones kept without a topic
   (`inbox: false`, "Keep without a topic"), the shopping list and templates. */
export function inbox(ix: Index): Doc[] {
  return [...ix.docs.values()]
    .filter((d) => (d.kind === "resource" || d.kind === "note") && !ix.topicsOf.has(d.path) && !keptOutOfInbox(d) && d.path !== SHOPPING_PATH && !isTemplatePath(d.path))
    .sort((a, b) => b.mtime - a.mtime);
}

/** Taken out of the Inbox without a topic (`inbox: false`). */
export const keptOutOfInbox = (d: Pick<Doc, "fm">) => d.fm.inbox === false;
