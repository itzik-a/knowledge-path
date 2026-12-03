/* Find on the page you're reading (components/FindBar.tsx): the text of the page's DOM, the matches as Ranges, marked
   with the CSS Custom Highlight API (no DOM changes, so React never sees them). The matching itself is pure and tested
   (tests/find.test.ts). In the editor, ⌘F is CodeMirror's own find and replace; `openFind` opens that one there. */
import { unfoldAround } from "./fold";

/** Where `q` occurs in `text`, case-insensitive, as [start, end) pairs; spaces in `q` match any run of white space. */
export function matchSpans(text: string, q: string, limit = 2000): [number, number][] {
  const s = q.trim();
  if (!s) return [];
  const re = new RegExp(s.split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+"), "giu");
  const out: [number, number][] = [];
  for (const m of text.matchAll(re)) {
    out.push([m.index, m.index + m[0].length]);
    if (out.length >= limit) break;
  }
  return out;
}

/** What to look for when the whole query isn't on the page (search is fuzzy and by prefix): its words, longest first. */
export function fallbackTerms(q: string): string[] {
  const words = q.trim().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1);
  return [...new Set(words)].sort((a, b) => b.length - a.length);
}

// ---------- the DOM ----------

/** Text that isn't the page's reading text: the find bar, the editor (CodeMirror has its own find), form fields, buttons. */
const SKIP = ".find-bar, .cm-editor, input, textarea, select, button, script, style, svg, [aria-hidden='true']";
const BLOCK = "p, li, h1, h2, h3, h4, h5, h6, blockquote, pre, td, th, dt, dd, figcaption, summary, div, section, header, nav, tr";

interface TextMap { text: string; nodes: Text[]; starts: number[] }

function collect(root: Element): TextMap {
  const nodes: Text[] = [];
  const starts: number[] = [];
  let text = "";
  let block: Element | null = null;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (!n.nodeValue || n.parentElement?.closest(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    // a new block starts on a new line, so the end of one paragraph and the start of the next don't make a word
    const b = n.parentElement?.closest(BLOCK) ?? null;
    if (b !== block && text) text += "\n";
    block = b;
    nodes.push(n);
    starts.push(text.length);
    text += n.nodeValue;
  }
  return { text, nodes, starts };
}

/** The text node an offset of the joined text falls in (the last one starting at or before it). */
function nodeAt(m: TextMap, at: number): number {
  let lo = 0, hi = m.starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (m.starts[mid] <= at) lo = mid; else hi = mid - 1;
  }
  return lo;
}

const inClosedDetails = (n: Node) => {
  for (let el = n.parentElement; el; el = el.parentElement) if (el instanceof HTMLDetailsElement && !el.open && !n.parentElement?.closest("summary")) return true;
  return false;
};

/** Every match of `q` in `root` that's on the page (shown, or inside a folded callout), as Ranges in reading order. */
export function findRanges(root: Element, q: string): Range[] {
  const m = collect(root);
  if (!m.nodes.length) return [];
  const out: Range[] = [];
  for (const [a, b] of matchSpans(m.text, q)) {
    const i = nodeAt(m, a), j = nodeAt(m, b - 1);
    const r = document.createRange();
    r.setStart(m.nodes[i], Math.min(a - m.starts[i], m.nodes[i].length));
    r.setEnd(m.nodes[j], Math.min(b - m.starts[j], m.nodes[j].length));
    // a match in a closed <details> or a folded section counts: going to it opens it
    if (r.getClientRects().length || inClosedDetails(m.nodes[i]) || !!m.nodes[i].parentElement?.closest(".fold-hid")) out.push(r);
  }
  return out;
}

const ALL = "kp-find", NOW = "kp-find-now";
const canMark = () => typeof CSS !== "undefined" && "highlights" in CSS && typeof Highlight !== "undefined";

export function markRanges(all: Range[], now?: Range) {
  if (!canMark()) return;
  CSS.highlights.set(ALL, new Highlight(...all));
  if (now) CSS.highlights.set(NOW, new Highlight(now)); else CSS.highlights.delete(NOW);
}
export function clearMarks() {
  if (!canMark()) return;
  CSS.highlights.delete(ALL);
  CSS.highlights.delete(NOW);
}

/** Scroll a match into view (below `topClear` px, which the sticky bars cover), opening a folded callout it's in. */
export function revealRange(r: Range, topClear: number) {
  unfoldAround(r.startContainer);
  for (let el = r.startContainer.parentElement; el; el = el.parentElement) if (el instanceof HTMLDetailsElement && !el.open) el.open = true;
  const rect = r.getBoundingClientRect();
  const bottom = window.visualViewport?.height ?? window.innerHeight;
  if (rect.top >= topClear + 8 && rect.bottom <= bottom - 24) return;
  const to = window.scrollY + rect.top - Math.max(topClear + 24, (bottom - topClear) * 0.3 + topClear);
  window.scrollTo({ top: Math.max(0, to), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

/** The first match on screen or below it, for where to start while typing (like a browser's find). */
export function firstFromScreen(ranges: Range[], topClear: number): number {
  const i = ranges.findIndex((r) => r.getBoundingClientRect().top >= topClear);
  return i < 0 ? 0 : i;
}

// ---------- opening it ----------

export const FIND_EVENT = "kp-find";
export interface FindRequest { q?: string }

/** Open find on the page: in the note editor CodeMirror's own panel, else the find bar (with `q` filled in). */
export async function openFind(q?: string) {
  const cm = document.querySelector<HTMLElement>("main .cm-editor");
  if (cm && q == null) {
    // the editor is on screen, so its part is already loaded
    const { openEditorFind } = await import("../components/Editor");
    if (openEditorFind(cm)) return;
  }
  window.dispatchEvent(new CustomEvent<FindRequest>(FIND_EVENT, { detail: { q } }));
}
