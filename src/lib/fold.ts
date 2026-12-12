/* What's folded on each page, per device (localStorage `knowledgePath.folds`): by a heading's text, or "• " and a
   list item's text; `## Cards` starts folded. The editor folds and opens (components/editor/folding.ts). */

const KEY = "knowledgePath.folds";
type Folds = Record<string, Record<string, boolean>>;

const readAll = (): Folds => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Folds; } catch { return {}; } };
const writeAll = (f: Folds) => { try { localStorage.setItem(KEY, JSON.stringify(f)); } catch { /* full or off */ } };

/** Every page's folds, to check many headings at once (`isFolded(key, heading, all)`). */
export const allFolds = readAll;

/** Sections folded until I open them. */
const FOLDED_FIRST = /^cards$/i;


export function isFolded(key: string, heading: string, all = readAll()): boolean {
  const v = all[key]?.[heading];
  return v ?? FOLDED_FIRST.test(heading);
}

export function setFolded(key: string, heading: string, on: boolean) {
  const all = readAll();
  const page = { ...(all[key] ?? {}) };
  if (on === FOLDED_FIRST.test(heading)) delete page[heading];
  else page[heading] = on;
  if (Object.keys(page).length) all[key] = page;
  else delete all[key];
  writeAll(all);
}
