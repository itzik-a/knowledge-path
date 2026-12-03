/* Edit where I'm reading: Edit opens the editor at the paragraph at the top of the screen, and Done brings the reading
   view back to where the editor was. The reading view's blocks carry `data-line` (the body line they start on, from
   lib/markdown.ts); the editor tells its top line through lib/insert.ts. Only a page's own body (`.prose[data-fold]`,
   NoteBody) counts, not embeds. */
import { gotoInEditor } from "./insert";

const topClear = () => (document.querySelector(".topbar")?.getBoundingClientRect().bottom ?? 0) + 8;

function blocksOf(path: string): HTMLElement[] {
  const root = Array.from(document.querySelectorAll<HTMLElement>(".prose[data-fold]")).find((el) => el.dataset.fold === path);
  if (!root) return [];
  return Array.from(root.querySelectorAll<HTMLElement>("[data-line]")).filter((el) => !el.parentElement?.closest(".embed, .note-embed") && el.getClientRects().length);
}

/** The body line of the first block at or below the top of the screen; null at the top of the page (nothing to keep). */
export function readingLineAtTop(path: string): number | null {
  const top = topClear();
  const bs = blocksOf(path);
  if (!bs.length || bs[0].getBoundingClientRect().top >= top) return null;
  const b = bs.find((el) => el.getBoundingClientRect().bottom > top);
  return b ? Number(b.dataset.line) : null;
}

/** Once the editor is open (it loads on first use), put its cursor at `line`, at the top of the screen. */
export function gotoWhenOpen(path: string, line: number, tries = 40) {
  if (gotoInEditor(path, line)) return;
  if (tries > 0) setTimeout(() => gotoWhenOpen(path, line, tries - 1), 50);
}

/** Back in the reading view: scroll so the block holding `line` (or, in a folded section, its heading) is at the top. */
export function scrollReadingTo(path: string, line: number) {
  requestAnimationFrame(() => {
    const b = blocksOf(path).reverse().find((el) => Number(el.dataset.line) <= line);
    if (b) window.scrollTo({ top: window.scrollY + b.getBoundingClientRect().top - topClear() - 8 });
  });
}
