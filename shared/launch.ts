/* The launcher's pure parts (PLAN.md §26; DOM- and Node-free, tests in tests/launch.test.ts): matching a command's
   name to what's typed, web search keywords and engines, splitting typed text into shopping items, adding a line to
   a journal day, and the recents list. The rows themselves are built in src/lib/launch.ts. */
import { cutAt } from "./vault.ts";

// ── matching ─────────────────────────────────────────────────────────────────

const words = (s: string) => s.toLowerCase().replace(/[֑-ׇ]/g, "").split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** How well `q` names a command: 0 not at all; 3 its title starts with it; 2 every word typed starts a word of its
    title; 1 every word typed starts a word of its title or keywords. */
export function matchScore(q: string, title: string, keywords = ""): number {
  const qs = words(q);
  if (!qs.length) return 0;
  const t = words(title);
  const all = [...t, ...words(keywords)];
  const joined = q.trim().toLowerCase();
  if (title.toLowerCase().startsWith(joined) || t.join(" ").startsWith(qs.join(" "))) return 3;
  if (qs.every((w) => t.some((x) => x.startsWith(w)))) return 2;
  if (qs.every((w) => all.some((x) => x.startsWith(w)))) return 1;
  return 0;
}

// ── web search ───────────────────────────────────────────────────────────────

export interface Engine { id: string; name: string; key: string; url: string }

/** `%s` is the words, encoded. The first is the default unless the settings choose another. */
export const ENGINES: Engine[] = [
  { id: "google", name: "Google", key: "g", url: "https://www.google.com/search?q=%s" },
  { id: "ddg", name: "DuckDuckGo", key: "ddg", url: "https://duckduckgo.com/?q=%s" },
  { id: "kagi", name: "Kagi", key: "k", url: "https://kagi.com/search?q=%s" },
  { id: "bing", name: "Bing", key: "b", url: "https://www.bing.com/search?q=%s" },
  { id: "youtube", name: "YouTube", key: "yt", url: "https://www.youtube.com/results?search_query=%s" },
  { id: "wikipedia", name: "Wikipedia", key: "w", url: "https://en.wikipedia.org/w/index.php?search=%s" },
  { id: "wikipedia-he", name: "Hebrew Wikipedia", key: "wh", url: "https://he.wikipedia.org/w/index.php?search=%s" },
  { id: "maps", name: "Google Maps", key: "m", url: "https://www.google.com/maps/search/%s" },
  { id: "github", name: "GitHub", key: "gh", url: "https://github.com/search?q=%s" },
  { id: "translate", name: "Google Translate", key: "t", url: "https://translate.google.com/?sl=auto&op=translate&text=%s" },
];

/** Engines that can be the default (sites for one kind of thing can't). */
export const DEFAULT_ENGINES = ["google", "ddg", "kagi", "bing"];

export const engineById = (id?: string): Engine => ENGINES.find((e) => e.id === id && DEFAULT_ENGINES.includes(e.id)) ?? ENGINES[0];

export const webUrl = (e: Engine, terms: string) => e.url.replace("%s", encodeURIComponent(terms.trim()));

/** "yt lofi beats" → YouTube and "lofi beats"; a keyword alone or with nothing after it is no search. */
export function parseWeb(q: string): { engine: Engine; terms: string } | null {
  const m = /^\s*(\S+)\s+(\S[\s\S]*)$/.exec(q);
  if (!m) return null;
  const engine = ENGINES.find((e) => e.key === m[1].toLowerCase());
  return engine ? { engine, terms: m[2].trim() } : null;
}

// ── text ────────────────────────────────────────────────────────────────────

/** "milk, eggs and 2 onions" → ["milk", "eggs", "2 onions"]: commas, new lines and a last "and" split. */
export function shoppingItems(text: string): string[] {
  return text.split(/\s*(?:,|\n|;|\band\b)\s*/i).map((s) => s.trim()).filter(Boolean);
}

/** A journal day's body with `text` added as its own paragraph at the end. */
export function appendParagraph(body: string, text: string): string {
  const t = text.trim();
  if (!t) return body;
  const b = body.replace(/\s+$/, "");
  return b ? `${b}\n\n${t}\n` : `${t}\n`;
}

/** The first line as a title and the rest as the body ("Untitled" for none). */
export function titleAndBody(text: string): { title: string; body: string } {
  const lines = text.trim().split("\n");
  const first = lines[0].replace(/^#+\s*/, "").trim();
  if (first.length <= 80) return { title: first || "Untitled", body: lines.slice(1).join("\n").trim() };
  // one long line: a title from its start, the whole text kept as the body
  const start = cutAt(first, 60);
  return { title: `${start.replace(/\s+\S*$/, "") || start}…`, body: text.trim() };
}

/** What a note typed in a form is saved as: the title typed with the text under it, or with none its first line as the
    title (a long one only names it: the whole text stays). */
export function noteParts(title: string, text: string): { title: string; body: string } {
  const t = title.trim();
  return t ? { title: t, body: text.trim() } : titleAndBody(text);
}

// ── recents ──────────────────────────────────────────────────────────────────

export interface Recent { id: string; n: number; at: number }

export const RECENT_MAX = 40;

/** Count a use of `id` now. */
export function countUse(list: Recent[], id: string, now: number): Recent[] {
  const old = list.find((r) => r.id === id);
  const next = [{ id, n: (old?.n ?? 0) + 1, at: now }, ...list.filter((r) => r.id !== id)];
  return next.slice(0, RECENT_MAX);
}

/** Uses, worth half as much for each week since the last: often and lately both count. */
export const frecency = (r: Recent, now: number) => r.n * Math.pow(0.5, Math.max(0, now - r.at) / (7 * 864e5)) + (now - r.at < 3600e3 ? 2 : 0);

export const byFrecency = (list: Recent[], now: number) => [...list].sort((a, b) => frecency(b, now) - frecency(a, now));

// ── rows ─────────────────────────────────────────────────────────────────────

/** An emoji, a topic's colour (a CSS colour) drawn as a swatch, or the icon of the Mac's app at a path (PLAN.md §53). */
export type LaunchIcon = string | { color: string } | { app: string };

/** One row of the launcher or ⌘K. Plain data: the Mac app sends rows between its two windows. */
export interface LaunchItem {
  /** what it is: "doc:<path>", "topic:<id>", "go:<page>", "habit:<path>", "fast:<path>", "new:<what>", "cap:link", "ask", "web:<engine>", "word:look" (opens the word view), "word:save", "app:<path>" (the Mac's app; shared/apps.ts) */
  id: string;
  icon: LaunchIcon;
  title: string;
  sub?: string;
  /** what ↩ does, shown on the right of the chosen row */
  verb?: string;
  /** the app's page it opens */
  href?: string;
  /** a web page (a saved link's, a search's) */
  url?: string;
  /** the text a command works on (what's typed after its word) */
  arg?: string;
  /** what else ⌘K offers for it (`copy`: the text a copy action puts on the clipboard, done in the launcher itself) */
  actions?: { id: string; label: string; copy?: string }[];
}

/** What the rows depend on besides the vault and what's typed. */
export interface LaunchCtx {
  /** the Mac app's launcher (else ⌘K in the app) */
  mac: boolean;
  clip?: string | null;
  pageUrl?: string | null;
  pageTitle?: string | null;
}

/** What running a row did, for the launcher: a line to show (with Undo), the app to bring forward, text to copy. */
export interface LaunchResult {
  ok: boolean;
  text?: string;
  /** the main window has an Undo for it (⌘Z in the launcher) */
  undo?: boolean;
  /** show the main window (it opened a page or a sheet) */
  open?: boolean;
  /** put this on the clipboard (the launcher does, as it has the focus) */
  copy?: string;
}

/** The chosen row's page in the preview pane (PLAN.md §28): HTML rendered by the window that has the vault. */
export interface LaunchPreview {
  title: string;
  meta?: string;
  /** the page's text, rendered (markdown-it with HTML off, so only what the renderer makes) */
  html: string;
  /** a saved link's picture (https only) */
  image?: string;
  locked?: boolean;
}

// ── a word first: "buy milk", "remind call mom" ──────────────────────────────

export type Verb = "note" | "journal" | "shop" | "person" | "recipe" | "reminder" | "food" | "link";

const VERBS: { verb: Verb; words: string[] }[] = [
  { verb: "note", words: ["note", "new note"] },
  { verb: "journal", words: ["journal", "j", "today"] },
  { verb: "shop", words: ["buy", "shop", "shopping"] },
  { verb: "person", words: ["person", "new person"] },
  { verb: "recipe", words: ["recipe", "new recipe"] },
  { verb: "reminder", words: ["remind", "remind me", "remind me to", "reminder"] },
  { verb: "food", words: ["ate", "eat", "food", "log food"] },
  { verb: "link", words: ["save", "link"] },
];

/** "buy milk, eggs" → shop "milk, eggs"; the longest word that fits wins ("remind me to call" → "call"). */
export function verbOf(q: string): { verb: Verb; arg: string } | null {
  const s = q.trimStart();
  let best: { verb: Verb; arg: string; len: number } | null = null;
  for (const v of VERBS) {
    for (const w of v.words) {
      if (s.length > w.length && s.slice(0, w.length).toLowerCase() === w && /\s/.test(s[w.length])) {
        const arg = s.slice(w.length).trim();
        if (arg && (!best || w.length > best.len)) best = { verb: v.verb, arg, len: w.length };
      }
    }
  }
  return best && { verb: best.verb, arg: best.arg };
}
