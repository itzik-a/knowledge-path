/* Full-text search over the whole vault, on this device (MiniSearch). The index is kept up to date
   incrementally: only files whose text changed are re-indexed. A note's sketches count as its text: their text
   boxes, and their handwriting once Claude has read it (the reading kept in each sketch file, PLAN.md §19); a note
   is indexed again when they change. */
import MiniSearch from "minisearch";
import type { Doc, Index } from "../../shared/index.ts";
import { nameKey, namesOf } from "../../shared/people.ts";
import { sketchEmbeds, sketchWordsOf } from "../../shared/sketch.ts";
import { findSketch } from "../state/sketches";
import { readFile } from "../state/store";

interface Row { id: string; title: string; body: string; tags: string; author: string; topics: string }

let ms: MiniSearch<Row> | null = null;
const seen = new Map<string, Doc>();
/** the sketch readings each note was indexed with */
const sketchSeen = new Map<string, string>();

/** What a note's sketches say (their readings), "" for none. */
function sketchText(d: Doc): string {
  if (!d.body.includes(".svg")) return "";
  return sketchEmbeds(d.body).map((n) => { const p = findSketch(n); return p ? sketchWordsOf(readFile(p) ?? "") : ""; }).filter(Boolean).join("\n");
}

function make() {
  return new MiniSearch<Row>({
    fields: ["title", "author", "tags", "topics", "body"],
    storeFields: [],
    searchOptions: { boost: { title: 4, author: 2, tags: 2, topics: 1.5 }, prefix: true, fuzzy: 0.2, combineWith: "AND" },
    // Hebrew and English: split on anything that isn't a letter or digit
    tokenize: (s) => s.split(/[^\p{L}\p{N}]+/u).filter(Boolean),
    processTerm: (t) => t.toLowerCase().replace(/[֑-ׇ]/g, ""), // drop Hebrew vowel marks
  });
}

function row(d: Doc, ix: Index): Row {
  const topics = (ix.topicsOf.get(d.path) ?? []).map((id) => ix.topics.get(id)?.name ?? "").join(" ");
  const sk = sketchSeen.get(d.path) ?? "";
  return { id: d.path, title: [d.title, ...d.aliases].join(" "), body: sk ? `${d.body}\n${sk}` : d.body, tags: d.tags.join(" "), author: d.resource?.author ?? "", topics };
}

export function updateSearch(ix: Index) {
  ms ??= make();
  for (const [p, d] of seen) {
    const now = ix.docs.get(p);
    // gone, changed, or its sketches read since
    if (now !== d || (now.body.includes(".svg") && sketchText(now) !== (sketchSeen.get(p) ?? ""))) { ms.discard(p); seen.delete(p); }
  }
  for (const d of ix.docs.values()) {
    if (d.kind === "hub" || d.kind === "food" || seen.has(d.path)) continue; // the food log is locked and has its own page
    const sk = sketchText(d);
    if (sk) sketchSeen.set(d.path, sk); else sketchSeen.delete(d.path);
    ms.add(row(d, ix));
    seen.set(d.path, d);
  }
}

export function search(ix: Index, q: string, limit = 40): Doc[] {
  if (!q.trim()) return [];
  updateSearch(ix);
  let hits = ms!.search(q);
  if (!hits.length) hits = ms!.search(q, { combineWith: "OR" });
  const docs = hits.slice(0, limit).map((h) => ix.docs.get(h.id as string)).filter((d): d is Doc => !!d);
  // a person whose name or other name has the words typed comes first (then the rest in MiniSearch's order)
  const key = nameKey(q);
  const named = (d: Doc) => d.kind === "person" && namesOf(d).some((n) => n.includes(key));
  return key ? [...docs.filter(named), ...docs.filter((d) => !named(d))] : docs;
}

/** A snippet of the body around the first match of any query word. */
export function snippet(body: string, q: string, len = 120): string {
  const plain = body.replace(/^---[\s\S]*?---\n/, "").replace(/[#>*_`[\]]/g, "").replace(/\s+/g, " ").trim();
  const words = q.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1);
  const lower = plain.toLowerCase();
  let at = -1;
  for (const w of words) { const i = lower.indexOf(w); if (i >= 0 && (at < 0 || i < at)) at = i; }
  if (at < 0) return plain.slice(0, len);
  const start = Math.max(0, at - 40);
  return (start > 0 ? "…" : "") + plain.slice(start, start + len) + (start + len < plain.length ? "…" : "");
}
