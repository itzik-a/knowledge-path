/* The app's places, one list for the sidebar (iPad / Mac), the iPhone's tab bar and its More page (#more), so the
   three never drift apart. Which places are tabs is per device (src/state/tabs.ts). */
import type { ComponentType, SVGProps } from "react";
import { kindOf } from "../../shared/vault.ts";
import { IconBell, IconBook, IconCards, IconCart, IconGraph, IconHabit, IconHome, IconInbox, IconLibrary, IconNotes, IconNutrition, IconPath, IconPeople, IconRecipe, IconSpark, IconTopics, IconTrip, IconTv, IconWriting } from "../components/Icons";
import { IconWorkouts } from "../workout/components/Icons";
import { IconOverview } from "../finance/components/Icons";
import type { Route } from "./route";

export type DestId =
  | "home" | "topics" | "library" | "notes" | "paths" | "people" | "writing" | "ask" | "inbox"
  | "graph" | "review" | "reminders" | "habits" | "recipes" | "trips" | "shopping" | "nutrition" | "books" | "anime"
  | "train" | "finance";

export interface Dest {
  id: DestId;
  label: string;
  /** what the tab bar says when the label is too long for it */
  short?: string;
  href: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  /** main: the sidebar's top links; more: its More section; area: Training and Finance, sections of their own */
  group: "main" | "more" | "area";
}

export const DESTS: Dest[] = [
  { id: "home", label: "Home", href: "#home", Icon: IconHome, group: "main" },
  { id: "topics", label: "Topics", href: "#topics", Icon: IconTopics, group: "main" },
  { id: "library", label: "Library", href: "#library", Icon: IconLibrary, group: "main" },
  { id: "notes", label: "Notes", href: "#notes", Icon: IconNotes, group: "main" },
  { id: "paths", label: "Study paths", short: "Paths", href: "#paths", Icon: IconPath, group: "main" },
  { id: "people", label: "People", href: "#people", Icon: IconPeople, group: "main" },
  { id: "writing", label: "Writing", href: "#writing", Icon: IconWriting, group: "main" },
  { id: "ask", label: "Ask the vault", short: "Ask", href: "#ask", Icon: IconSpark, group: "main" },
  { id: "inbox", label: "Inbox", href: "#inbox", Icon: IconInbox, group: "main" },
  { id: "graph", label: "Graph", href: "#notes/graph", Icon: IconGraph, group: "more" },
  { id: "review", label: "Flashcards", short: "Cards", href: "#review", Icon: IconCards, group: "more" },
  { id: "reminders", label: "Reminders", href: "#reminders", Icon: IconBell, group: "more" },
  { id: "habits", label: "Habits", href: "#habits", Icon: IconHabit, group: "more" },
  { id: "recipes", label: "Recipes", href: "#recipes", Icon: IconRecipe, group: "more" },
  { id: "trips", label: "Trips", href: "#trips", Icon: IconTrip, group: "more" },
  { id: "shopping", label: "Shopping list", short: "Shopping", href: "#shopping", Icon: IconCart, group: "more" },
  { id: "nutrition", label: "Nutrition", href: "#nutrition", Icon: IconNutrition, group: "more" },
  { id: "books", label: "Books", href: "#books", Icon: IconBook, group: "more" },
  { id: "anime", label: "Anime", href: "#anime", Icon: IconTv, group: "more" },
  { id: "train", label: "Training", href: "#train", Icon: IconWorkouts, group: "area" },
  { id: "finance", label: "Finance", href: "#finance", Icon: IconOverview, group: "area" },
];
export const DEST = Object.fromEntries(DESTS.map((d) => [d.id, d])) as Record<DestId, Dest>;

/** The iPhone's tabs until the device chooses others; at most MAX_TABS, then More. */
export const DEFAULT_TABS: DestId[] = ["home", "topics", "library", "notes"];
export const MAX_TABS = 4;

/** A stored choice made safe: known places, no repeats, 1 to MAX_TABS of them; anything else is the default. */
export function cleanTabs(raw: unknown): DestId[] {
  if (!Array.isArray(raw)) return DEFAULT_TABS;
  const ids = [...new Set(raw.filter((x): x is DestId => typeof x === "string" && x in DEST))].slice(0, MAX_TABS);
  return ids.length ? ids : DEFAULT_TABS;
}

/** The place a route belongs to: the most specific one, so #habits is Habits (not Home) and a study path's page
    is Study paths. */
export function destOf(r: Route): DestId | "more" {
  switch (r.view) {
    case "doc": {
      if (!r.sub) return "notes";
      if (r.sub.startsWith("Writing/")) return "writing";
      const k = kindOf(r.sub);
      return k === "resource" || k === "chapter" ? "library" : k === "path" ? "paths" : k === "person" ? "people"
        : k === "habit" ? "habits" : k === "recipe" ? "recipes" : k === "trip" ? "trips" : "notes";
    }
    case "notes": return r.sub === "graph" ? "graph" : "notes";
    case "tag": return "notes";
    case "capture": return "home";
    case "more": return "more";
    default: return r.view;
  }
}
