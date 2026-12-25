/* What's typed in the + sheet and not saved yet, kept on this device only (PLAN.md §55): it's there again when the sheet
   opens next, after the phone closed the app, a new version reloaded it, or another sheet took its place. Written as I
   type, gone once it's saved or discarded. Never for a locked note (a draft is readable on this device), and never
   synced. */
import type { CaptureInit } from "../components/CaptureSheet";
import type { RemindValue } from "../components/NoteRemind";

const KEY = "knowledgePath.addDraft";

export interface AddDraft {
  mode: "link" | "note" | "recipe" | "reminder";
  url: string; title: string; note: string; recipe: string; author: string;
  topics: string[]; remind?: RemindValue;
  /** what the sheet was opened with (`sharedKey`), "" for a plain + */
  from: string;
}

/** What another app or a link handed to the sheet, as one string; "" when it was opened empty. */
export const sharedKey = (i: CaptureInit) => [i.url, i.title, i.text].filter(Boolean).join("\n");

const text = (x: unknown) => (typeof x === "string" ? x : "");

export function readDraft(): AddDraft | null {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<AddDraft> | null;
    if (!d || typeof d !== "object") return null;
    const out: AddDraft = {
      mode: d.mode === "link" || d.mode === "recipe" || d.mode === "reminder" ? d.mode : "note",
      url: text(d.url), title: text(d.title), note: text(d.note), recipe: text(d.recipe), author: text(d.author),
      topics: Array.isArray(d.topics) ? d.topics.filter((t): t is string => typeof t === "string") : [],
      remind: d.remind && typeof d.remind.date === "string" && typeof d.remind.time === "string" ? d.remind : undefined,
      from: text(d.from),
    };
    return out.url || out.title || out.note || out.recipe || out.author ? out : null;
  } catch { return null; }
}

/** Keep it, or null for none. */
export function keepDraft(d: AddDraft | null) {
  try { if (d) localStorage.setItem(KEY, JSON.stringify(d)); else localStorage.removeItem(KEY); } catch { /* private mode, or full: the sheet still asks before it closes */ }
}
