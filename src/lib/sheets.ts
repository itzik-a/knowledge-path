/* Which sheet is open (one at a time), so any view can open the capture, topic, habit, search, vault, sketch,
   private-notes, cook, shopping or session-timer sheet. */
import { useSyncExternalStore } from "react";
import type { CaptureInit } from "../components/CaptureSheet";

export type SheetReq =
  | { kind: "capture"; init: CaptureInit }
  | { kind: "topic"; id?: string; parent?: string }
  /** `title`: a new one's name, typed in the + sheet */
  | { kind: "habit"; path?: string; topics?: string[]; title?: string }
  | { kind: "search"; word?: unknown }
  /** vault & settings; `section`: scroll to it ("home") */
  | { kind: "data"; section?: string }
  /** draw: a new sketch for `note`, or change the sketch at `path` */
  | { kind: "sketch"; path?: string; note?: string }
  /** the passphrase for private notes; `then`: a note to make private once it's set */
  | { kind: "private"; then?: string }
  /** turn the PIN lock for locked notes on (components/NoteLock.tsx, PLAN.md §58). `pass`: the passphrase, just typed for a
      forgotten PIN, so only a new PIN is due; `then`: a note to lock */
  | { kind: "noteLock"; pass?: string; then?: string }
  /** cook a recipe, full screen */
  | { kind: "cook"; path: string }
  /** add a recipe's ingredients to the shopping list */
  | { kind: "shop"; path: string }
  /** every keyboard shortcut and slash command */
  | { kind: "shortcuts"; section?: "search" }
  /** /ask: a question to Claude about a note */
  | { kind: "ask"; path: string }
  /** a question to Claude about a saved link: its saved article, else the page itself (components/LinkRead.tsx) */
  | { kind: "askLink"; path: string }
  /** paste a saved link's article text by hand (components/LinkRead.tsx) */
  | { kind: "pasteArticle"; path: string }
  /** start a timed habit (a fast): choose how long */
  | { kind: "timer"; path: string }
  /** the session timer for a habit counted in minutes, full screen */
  | { kind: "sit"; path: string }
  /** a person's details: born, died, other names, role */
  | { kind: "person"; path: string }
  /** the years a page is about (`period:`), for its topics' timelines */
  | { kind: "period"; path: string }
  /** set, change or remove a page's reminder (PLAN.md §20) */
  | { kind: "remind"; path: string }
  /** read a PDF (`path`: its saved link), full screen, at `page`; `file`: a locked file instead (`path`: its note) */
  | { kind: "pdf"; path: string; page?: number; file?: string }
  /** read an EPUB (`path`: its book page), full screen, in pages; `chapter` (from 1) to open at, else where I was;
      `find`: a highlight's quote, to turn to its page */
  | { kind: "epub"; path: string; chapter?: number; find?: string }
  /** a locked file (a picture or text) full screen; `note`: the note it's in */
  | { kind: "file"; path: string; note?: string }
  | { kind: "image"; target: string; note?: string; alt?: boolean }
  /** the food log (PLAN.md §15): add to a day's meal (`text`: lines to start with; `typed`: they're mine, on the way
      back from another sheet) */
  | { kind: "foodAdd"; date: string; meal?: string; text?: string; typed?: boolean }
  /** a line of a day: its food, amount and nutrients */
  | { kind: "foodLine"; date: string; line: number }
  /** which food a name means (a recipe's ingredient, a line) */
  | { kind: "foodPick"; name: string }
  /** about me: targets and supplements */
  | { kind: "foodMe" }
  /** my own food from a label (`id`: edit it; `name`: a new one's name; `back`: the Add sheet to return to, which gets a line for it) */
  | { kind: "myFood"; id?: string; name?: string; back?: { kind: "foodAdd"; date: string; meal?: string; text?: string; typed?: boolean } }
  /** a Claude key for this device (Explain, recipes, the food log's estimate) */
  | { kind: "claudeKey" }
  /** links to write in a note: the other pages it names without linking (components/Mentions.tsx) */
  | { kind: "mentions"; path: string }
  | { kind: "versions"; path: string }
  /** Explain a selected passage (components/Explain.tsx) */
  | { kind: "explain"; target: import("../components/Explain").ExplainTarget }
  /** Ask Claude for a recipe from what I describe (components/RecipeAskSheet.tsx) */
  | { kind: "recipeAsk"; text?: string; topics?: string[] }
  /** Make flashcards with Claude from a page (for a study path, a stage) (components/CardDraft.tsx) */
  | { kind: "makeCards"; path: string; stage?: number }
  /** the writing coach (components/writing/CoachSheet.tsx) */
  | { kind: "coach"; path: string }
  /** the writing course: an article's new outline from memory; the passage a Franklin drill imitates (WritingSheets.tsx) */
  | { kind: "rebuild"; path: string }
  | { kind: "passage"; path: string }
  /** Make a roadmap for a topic: the questions (components/Roadmap.tsx) */
  | { kind: "roadmap"; topic: string }
  /** a trip's details, or a new trip (components/TripSheets.tsx, PLAN.md §34) */
  | { kind: "trip"; path?: string; title?: string }
  /** add a place to a trip (`day`: null = not on a day yet), or edit one (`line` + `key`) */
  | { kind: "place"; path: string; day?: number | null; line?: number; key?: string; at?: { lat: number; lng: number } }
  /** name a trip's day */
  | { kind: "tripDay"; path: string; day: number }
  /** add a booking to a trip, or edit one (`line`) */
  | { kind: "booking"; path: string; line?: number }
  /** Claude's "How do I get there?": one leg of a day (`from`, the stop it starts at) or the day's (components/LegsSheet.tsx) */
  | { kind: "legs"; path: string; day: number; from?: number };

let cur: SheetReq | null = null;
const ls = new Set<() => void>();
export function openSheet(r: SheetReq) { cur = r; ls.forEach((l) => l()); }
export function closeSheetReq() { cur = null; ls.forEach((l) => l()); }
export const currentSheet = () => cur;
export function useSheet() { return useSyncExternalStore((l) => { ls.add(l); return () => { ls.delete(l); }; }, () => cur); }
