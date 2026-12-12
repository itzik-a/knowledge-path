/* Folding a page's sections in the reading view, like Apple Notes and Obsidian: every heading gets a chevron, and a
   folded heading hides what follows it up to the next heading of its level or higher. Done on the rendered HTML
   (the prose block's own children; embeds keep theirs), so the Markdown isn't touched. What's folded is kept per
   page on this device (localStorage), by the heading's text; `## Cards` starts folded. Find on page opens a fold
   around a match (`unfoldAround`). */

const KEY = "knowledgePath.folds";
type Folds = Record<string, Record<string, boolean>>;

const readAll = (): Folds => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}") as Folds; } catch { return {}; } };
const writeAll = (f: Folds) => { try { localStorage.setItem(KEY, JSON.stringify(f)); } catch { /* full or off */ } };

/** Every page's folds, to check many headings at once (`isFolded(key, heading, all)`). */
export const allFolds = readAll;

/** Sections folded until I open them. */
const FOLDED_FIRST = /^cards$/i;

const textOf = (h: HTMLElement) => (h.textContent ?? "").replace(/\s+/g, " ").trim();
const levelOf = (el: Element) => (/^H([1-6])$/.exec(el.tagName) ? Number(el.tagName[1]) : 0);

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

/** Hide and show the children of `root` by what's folded. */
function layout(root: HTMLElement, key: string) {
  const all = readAll();
  let foldAt = Infinity; // the level of the folded heading we're under
  for (const el of Array.from(root.children) as HTMLElement[]) {
    const lv = levelOf(el);
    if (lv && lv <= foldAt) {
      el.classList.remove("hf-hid");
      const folded = isFolded(key, textOf(el), all);
      el.classList.toggle("hf-folded", folded);
      el.querySelector(":scope > .hf-btn")?.setAttribute("aria-expanded", String(!folded));
      foldAt = folded ? lv : Infinity;
      continue;
    }
    el.classList.toggle("hf-hid", foldAt !== Infinity);
  }
}

/** Give each heading its chevron and apply the folds; call after the HTML is (re)set. */
export function applyFolds(root: HTMLElement | null, key: string) {
  if (!root) return;
  for (const h of Array.from(root.children) as HTMLElement[]) {
    if (!levelOf(h) || h.querySelector(":scope > .hf-btn")) continue;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "hf-btn";
    b.setAttribute("aria-label", `Fold “${textOf(h)}”`);
    h.classList.add("hf-able");
    h.append(b);
  }
  layout(root, key);
}

/** A click in the prose: on a heading's chevron (or the heading itself, not a link in it), fold or open it. */
export function foldClick(root: HTMLElement, key: string, target: HTMLElement): boolean {
  if (target.closest("a, input")) return false;
  const h = target.closest<HTMLElement>("h1, h2, h3, h4, h5, h6");
  if (!h || h.parentElement !== root) return false;
  // on the heading's text, only a tap that didn't select anything
  if (!target.closest(".hf-btn") && String(window.getSelection() ?? "")) return false;
  const name = textOf(h);
  setFolded(key, name, !isFolded(key, name));
  layout(root, key);
  return true;
}

/** Open the folds hiding a node (Find on page went there). */
export function unfoldAround(node: Node) {
  const el = node instanceof HTMLElement ? node : node.parentElement;
  const hid = el?.closest<HTMLElement>(".hf-hid");
  if (!hid) return;
  const root = hid.parentElement as HTMLElement | null;
  const key = root?.dataset.fold;
  if (!root || !key) return;
  // every folded heading above it, from the nearest out, until it shows
  for (let s = hid.previousElementSibling as HTMLElement | null; s && hid.classList.contains("hf-hid"); s = s.previousElementSibling as HTMLElement | null) {
    if (levelOf(s) && s.classList.contains("hf-folded")) { setFolded(key, textOf(s), false); layout(root, key); }
  }
}
