/* Hash routes:
   #home · #ask[?q=…&topic=<id>] (Ask the vault) · #reminders · #topics · #topics/<topic id> · #library · #notes · #notes/journal · #notes/tags · #notes/graph[?of=<path>] · #inbox · #paths · #people · #habits · #recipes · #trips · #shopping · #books[/want|/read|/kindle] · #review · #more (the iPhone's More tab) · #writing[/course|/pieces|/seeds|/progress] · #tag/<tag>
   #train[/…] (Training: src/workout/nav.ts) · #finance[/…] (Finance: src/finance/nav.ts) · #nutrition[/<date>] (the food log)
   #doc/<vault path> (a resource, note, journal entry, study path, habit, recipe or trip)
   #capture?url=…&title=…&text=… (from the iOS Shortcut or the Mac bookmarklet) */
import { whole } from "../../shared/vault.ts";

export type View = "home" | "ask" | "reminders" | "topics" | "library" | "notes" | "inbox" | "paths" | "people" | "habits" | "recipes" | "trips" | "shopping" | "books" | "nutrition" | "review" | "writing" | "train" | "finance" | "tag" | "doc" | "capture" | "more";
const VIEWS: View[] = ["home", "ask", "reminders", "topics", "library", "notes", "inbox", "paths", "people", "habits", "recipes", "trips", "shopping", "books", "nutrition", "review", "writing", "train", "finance", "tag", "doc", "capture", "more"];

export interface Route { view: View; sub?: string; params: URLSearchParams }

export function readHash(): Route {
  const raw = location.hash.slice(1);
  const q = raw.indexOf("?");
  const pathPart = q >= 0 ? raw.slice(0, q) : raw;
  const params = new URLSearchParams(q >= 0 ? raw.slice(q + 1) : "");
  const parts = pathPart.split("/").map((p) => { try { return decodeURIComponent(p); } catch { return p; } });
  const view = VIEWS.includes(parts[0] as View) ? (parts[0] as View) : "home";
  return { view, sub: parts.slice(1).join("/") || undefined, params };
}

/** `encodeURIComponent` for a name or text of mine: it throws on half an emoji, and one such name took the whole app down. */
export const uri = (s: string) => encodeURIComponent(whole(s));
const enc = (p: string) => p.split("/").map(uri).join("/");
export const docHref = (path: string) => `#doc/${enc(path)}`;
export const topicHref = (id: string) => `#topics/${enc(id)}`;
/** Ask the vault, with a question and/or a topic to keep to. The question is asked at once only after `askNow` (a press in
    this app); a link from anywhere else just fills it in, so no page can spend my key or put words in my mouth. */
export const askHref = (q?: string, topic?: string) => {
  const p = new URLSearchParams();
  if (q) p.set("q", q);
  if (topic) p.set("topic", topic);
  const s = p.toString();
  return s ? `#ask?${s}` : "#ask";
};
let pressed = "";
/** A press in this app that asks: call before going to the question's address. */
export const askNow = (href: string) => { pressed = readParams(href).get("q")?.trim() ?? ""; };
/** Was this question asked with a press here? True once per press. */
export const wasPressed = (q: string) => { const yes = !!q && pressed === q; if (yes) pressed = ""; return yes; };
const readParams = (href: string) => new URLSearchParams(href.includes("?") ? href.slice(href.indexOf("?") + 1) : "");
export const tagHref = (tag: string) => `#tag/${enc(tag)}`;
/** The graph view; with a path, that file's local graph. */
export const graphHref = (path?: string) => (path ? `#notes/graph?of=${uri(path)}` : "#notes/graph");
export const go = (href: string) => { if (location.hash !== href) location.hash = href; };
/** The open page's file got another name: its address follows (else the page said it isn't here). */
export function follow(from: string, to: string) {
  const r = readHash();
  if (r.view !== "doc" || r.sub !== from) return;
  history.replaceState(history.state, "", docHref(to));
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

/* How deep into the app this history entry is (0 = where the app was opened), so Back never leaves the app. */
const depth = () => (history.state as { kpDepth?: number } | null)?.kpDepth ?? 0;
let lastDepth = 0;
export function trackHistory() {
  if (history.state == null) history.replaceState({ kpDepth: 0 }, "");
  lastDepth = depth();
  window.addEventListener("hashchange", () => {
    if (history.state == null) history.replaceState({ kpDepth: lastDepth + 1 }, "");
    lastDepth = depth();
  });
}
/** Back within the app, or to `fallback` if this is where the app was opened. */
export const back = (fallback: string) => (depth() > 0 ? history.back() : location.replace(fallback));
