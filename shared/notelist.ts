/* The Notes tab, organised like Bear (PLAN.md §31; DOM- and Node-free, tests in tests/notelist.test.ts): which notes
   are listed, the sections (Notes, Today, Todo, Untagged, Locked, Other), tags as a tree (`#a/b` under `#a`), folders,
   the sort, and the date a row shows. */
import { ANIME_PATH } from "./anime.ts";
import { byRecentlyUpdated, type Doc } from "./index.ts";
import { SHOPPING_PATH } from "./shopping.ts";
import { todayISO, withoutCode } from "./vault.ts";

export type FixedSection = "notes" | "today" | "todo" | "untagged" | "locked" | "other";
/** A fixed section, a tag's (`tag:philosophy/stoics`) or a folder's (`folder:Notes/Asked`, `folder:` the top). */
export type Section = FixedSection | `tag:${string}` | `folder:${string}`;
export type NoteSort = "updated" | "created" | "title";

export const SECTIONS: { id: FixedSection; label: string }[] = [
  { id: "notes", label: "Notes" },
  { id: "today", label: "Today" },
  { id: "todo", label: "Todo" },
  { id: "untagged", label: "Untagged" },
  { id: "locked", label: "Locked" },
  { id: "other", label: "Other" },
];

/** The app's own notes at the vault's top: each has a page of its own (the Scratchpad: src/state/scratch.ts). */
export const APP_NOTES = [SHOPPING_PATH, ANIME_PATH, "Scratchpad.md"];

/** What the Notes tab lists: notes and study paths. */
export const isListed = (d: Doc) => d.kind === "note" || d.kind === "path";

/** Listed, but not with what I write: study paths, templates, the app's own notes and the writing course's lessons. */
export const isOther = (d: Doc) => d.kind === "path" || d.path.startsWith("Templates/") || APP_NOTES.includes(d.path) || (d.fm.writing === "lesson" || d.fm.writing === "drill");

/** An unticked task anywhere outside code. */
export const hasTodo = (d: Doc) => !d.sealed && /^[ \t]*(?:[-*+]|\d+[.)])[ \t]+\[ \]/m.test(withoutCode(d.body));

/** Made or changed on `today`. */
export const isToday = (d: Doc, today: string) => (d.updated ?? "").startsWith(today) || d.created === today;

/** A tag and its sub-tags: `philosophy` holds `philosophy` and `philosophy/stoics`. */
export const hasTag = (d: Doc, tag: string) => d.tags.some((t) => t === tag || t.startsWith(tag + "/"));

export const folderOf = (path: string) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");

export function inSection(d: Doc, s: Section, today = todayISO()): boolean {
  if (s.startsWith("folder:")) return folderOf(d.path) === s.slice(7);
  if (s === "other") return isOther(d);
  if (isOther(d)) return false;
  if (s.startsWith("tag:")) return hasTag(d, s.slice(4));
  switch (s) {
    case "today": return isToday(d, today);
    case "todo": return hasTodo(d);
    case "untagged": return !d.tags.length;
    case "locked": return !!d.private;
    default: return true;
  }
}

/** How many notes each fixed section has. */
export function sectionCounts(docs: Doc[], today = todayISO()): Record<FixedSection, number> {
  const n: Record<FixedSection, number> = { notes: 0, today: 0, todo: 0, untagged: 0, locked: 0, other: 0 };
  for (const d of docs) for (const { id } of SECTIONS) if (inSection(d, id, today)) n[id]++;
  return n;
}

export interface TagNode {
  /** the whole tag, "philosophy/stoics" */
  tag: string;
  /** its last part, "stoics" */
  name: string;
  /** notes with it or a sub-tag */
  count: number;
  children: TagNode[];
}

/** The tags of what I write (not Other) as a tree, by name. `pinned`: those pinned (in pin order, with their
    sub-tags) to show first; a pinned top-level tag isn't in `rest` again, a pinned sub-tag stays under its parent. */
export function tagTree(docs: Doc[], pinned: string[] = []): { pinned: TagNode[]; rest: TagNode[] } {
  const holders = new Map<string, Set<string>>();
  for (const d of docs) {
    if (!isListed(d) || isOther(d)) continue;
    for (const t of d.tags) {
      const parts = t.split("/").filter(Boolean);
      for (let i = 1; i <= parts.length; i++) {
        const k = parts.slice(0, i).join("/");
        const s = holders.get(k) ?? new Set<string>();
        s.add(d.path);
        holders.set(k, s);
      }
    }
  }
  const node = (tag: string): TagNode => ({
    tag,
    name: tag.slice(tag.lastIndexOf("/") + 1),
    count: holders.get(tag)!.size,
    children: childrenOf(tag),
  });
  const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
  const childrenOf = (tag: string) => [...holders.keys()].filter((k) => k.startsWith(tag + "/") && !k.slice(tag.length + 1).includes("/")).sort(byName).map(node);
  const pins = pinned.map((t) => t.toLowerCase()).filter((t) => holders.has(t));
  const roots = [...holders.keys()].filter((k) => !k.includes("/") && !pins.includes(k)).sort(byName);
  return { pinned: pins.map(node), rest: roots.map(node) };
}

/** Every folder that holds a listed note, with how many ("" is the vault's top). */
export function foldersOf(docs: Doc[]): { folder: string; count: number }[] {
  const m = new Map<string, number>();
  for (const d of docs) if (isListed(d)) m.set(folderOf(d.path), (m.get(folderOf(d.path)) ?? 0) + 1);
  return [...m].map(([folder, count]) => ({ folder, count })).sort((a, b) => a.folder.localeCompare(b.folder));
}

const made = (d: Doc) => d.created ?? d.updated?.slice(0, 10) ?? "";

/** Pinned first (the latest pin first), then by the sort. */
export function sortNotes(docs: Doc[], sort: NoteSort): Doc[] {
  const by = sort === "title" ? (a: Doc, b: Doc) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: "base" })
    : sort === "created" ? (a: Doc, b: Doc) => made(b).localeCompare(made(a)) || byRecentlyUpdated(a, b)
    : byRecentlyUpdated;
  return [...docs].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned)
    || (a.pinned && b.pinned ? (b.pinnedAt ?? "").localeCompare(a.pinnedAt ?? "") : 0)
    || by(a, b));
}

/** Titles and text containing what's typed (case ignored). */
export function filterNotes(docs: Doc[], q: string): Doc[] {
  const s = q.trim().toLowerCase();
  return s ? docs.filter((d) => d.title.toLowerCase().includes(s) || d.body.toLowerCase().includes(s)) : docs;
}

const DAY = 86_400_000;
const atNoon = (iso: string) => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)), 12);

/** A row's date, as Bear shows it: "11:40" today, "Yesterday", "Tue" this past week, "3 Dec", "3 Dec 2025".
    By when it was made for the Created sort, else when it changed. */
export function listDate(d: Doc, sort: NoteSort = "updated", now = new Date()): string {
  const v = sort === "created" ? made(d) : d.updated ?? d.created ?? "";
  if (!/^\d{4}-\d{2}-\d{2}/.test(v)) return "";
  const day = v.slice(0, 10), time = v.length >= 16 ? v.slice(11, 16) : "";
  const today = todayISO(now);
  if (day === today) return time || "Today";
  const ago = Math.round((atNoon(today).getTime() - atNoon(day).getTime()) / DAY);
  if (ago === 1) return "Yesterday";
  const t = atNoon(day);
  if (ago > 1 && ago < 7) return t.toLocaleDateString("en-GB", { weekday: "short" });
  const date = `${t.getDate()} ${t.toLocaleDateString("en-GB", { month: "short" })}`;
  return day.slice(0, 4) === today.slice(0, 4) ? date : `${date} ${day.slice(0, 4)}`;
}

/** A section's name: "Notes", "#stoics", "Notes/Asked", "Vault" for the top. */
export function sectionLabel(s: Section): string {
  if (s.startsWith("tag:")) return "#" + s.slice(4);
  if (s.startsWith("folder:")) return s.slice(7) || "Vault";
  return SECTIONS.find((x) => x.id === s)?.label ?? "Notes";
}

/** A saved choice that still makes sense: a known section, a tag or a folder. */
export const toSection = (v: unknown): Section =>
  typeof v === "string" && (SECTIONS.some((x) => x.id === v) || /^tag:./.test(v) || v.startsWith("folder:")) ? (v as Section) : "notes";

/** Which columns the Notes tab has, from the main area's width (the window less the sidebar): the note beside the
    list from 900 px (`pane`), the sections as a column (`nav`) from 700 px, but with a note beside only from 1180 px,
    so the note keeps about 580 px or more. */
export function notesLayout(main: number): { nav: boolean; pane: boolean } {
  const pane = main >= 900;
  return { pane, nav: pane ? main >= 1180 : main >= 700 };
}
