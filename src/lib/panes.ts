/* The layout around a note, for its ⋯ menu (PLAN.md §33, Bear's "Show Editor Only / Notes and Editor / Tags, Notes
   and Editor"): App provides the sidebar (narrowed to its rail or not), NotesView the notes list beside the note. */
import { createContext, useContext } from "react";

export interface Panes {
  /** the sidebar is the rail of icons */
  slim: boolean;
  setSlim: (slim: boolean) => void;
  /** the notes list beside the note: only while a note is open beside it */
  list?: { hidden: boolean; setHidden: (hidden: boolean) => void };
}

export const PanesContext = createContext<Panes | null>(null);
export const usePanes = () => useContext(PanesContext);

type Item = { label: string; run: () => void; checked?: boolean };

/** The ⋯ menu's layout items: Bear's three with the list beside the note, else the sidebar alone (from 768 px). */
export function layoutItems(p: Panes | null, wide: boolean): Item[] {
  if (!p || !wide) return [];
  if (!p.list) return [{ label: p.slim ? "Show the sidebar" : "Hide the sidebar", run: () => p.setSlim(!p.slim) }];
  const { list } = p;
  const set = (slim: boolean, hidden: boolean) => { p.setSlim(slim); list.setHidden(hidden); };
  return [
    { label: "Show the note only", checked: p.slim && list.hidden, run: () => set(true, true) },
    { label: "Show notes and the note", checked: p.slim && !list.hidden, run: () => set(true, false) },
    { label: "Show the sidebar, notes and the note", checked: !p.slim && !list.hidden, run: () => set(false, false) },
  ];
}
