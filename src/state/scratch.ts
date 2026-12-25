/* The scratch note (PLAN.md §28): one note, `Scratchpad.md` at the vault's top, kept out of the Inbox. The Mac app's
   floating window (components/Scratchpad.tsx) edits it through the main window (src/state/mac.ts); everywhere else it's
   an ordinary note. */
import { diff3Merge } from "node-diff3";
import { titleAndBody } from "../../shared/launch.ts";
import { isSealed } from "../../shared/private.ts";
import { setBody, setFrontmatter, splitFrontmatter, todayISO } from "../../shared/vault.ts";
import { showToast } from "../lib/toast";
import { merge3 } from "../lib/vaultsync";
import { createNote } from "./actions";
import { readFile, removeFiles, writeFile, writeFiles } from "./store";

export const SCRATCH_PATH = "Scratchpad.md";

/** Its text (the body), or that it's locked on this device. */
export function scratchText(): { text: string; locked?: boolean } {
  const c = readFile(SCRATCH_PATH);
  if (c == null) return { text: "" };
  if (isSealed(c)) return { text: "", locked: true };
  return { text: splitFrontmatter(c).body };
}

const fresh = (text: string) => setFrontmatter("", { inbox: false, created: todayISO() }) + text;

/** Write its text (made the first time); `lazy`: as you type, the index rebuilt a moment later. */
export function saveScratch(text: string, lazy = true) {
  const c = readFile(SCRATCH_PATH);
  if (c != null && isSealed(c)) throw new Error("The scratchpad is locked on this device");
  if (c == null && !text.trim()) return;
  writeFile(SCRATCH_PATH, c == null ? fresh(text) : setBody(c, text), { lazy });
}

/** What was typed on from `base`, put on the note as it is `now`: what came into it meanwhile from elsewhere stays, and
    where both changed the same lines both are there, the typed ones first. */
export function ontoNote(typed: string, base: string, now: string): string {
  if (now === base || now === typed) return typed;
  const merged = merge3(base, typed, now);
  if (merged != null) return merged;
  const out: string[] = [];
  const lines = (s: string) => (s ? s.split("\n") : []);
  for (const r of diff3Merge(lines(typed), lines(base), lines(now), { excludeFalseConflicts: true })) {
    if (r.ok) out.push(...r.ok);
    else { const { a, o, b } = r.conflict; out.push(...a, ...b.filter((l) => !a.includes(l) && !o.includes(l))); }
  }
  return out.join("\n");
}

/** Make sure it's there (for opening it as a page); returns its path. */
export function ensureScratch(): string {
  if (readFile(SCRATCH_PATH) == null) writeFile(SCRATCH_PATH, fresh(""));
  return SCRATCH_PATH;
}

/** Move its text into a new note (the first line the title) and empty it; returns the Undo for both. */
export function scratchToNote(text: string): { text: string; undo: () => void } {
  const t = text.trim();
  if (!t) throw new Error("Write something first");
  const before = readFile(SCRATCH_PATH);
  const { title, body } = titleAndBody(t);
  const path = createNote({ title, body: body ? body + "\n" : "" });
  if (before != null) writeFiles([{ path: SCRATCH_PATH, content: setBody(before, "") }]);
  const undo = () => { removeFiles([path]); if (before != null) writeFiles([{ path: SCRATCH_PATH, content: before }]); };
  showToast(`Saved as “${title}” in the Inbox`, { label: "Undo", run: undo });
  return { text: `Saved as “${title}”`, undo };
}
