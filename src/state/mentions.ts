/* Turning unlinked mentions into [[links]] (PLAN.md §16, milestone 59; the matching is shared/mentions.ts). Every
   change reads the file as it is now and finds the mentions again, so a stale list never writes the wrong place;
   each action is one write with one Undo. */
import { setBody, splitFrontmatter } from "../../shared/vault.ts";
import { allNames, findMentions, isMentionSource, linkedFrom, linkMentions, linkNameOf, matcherIn, namesOf, type Mention } from "../../shared/mentions.ts";
import { showToast } from "../lib/toast";
import { getIndex, readFile, writeFiles } from "./store";

const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

function write(changes: { path: string; before: string; after: string }[], message: string) {
  if (!changes.length) { showToast("Nothing to link: the text changed"); return 0; }
  writeFiles(changes.map((c) => ({ path: c.path, content: c.after })));
  showToast(message, { label: "Undo", run: () => writeFiles(changes.map((c) => ({ path: c.path, content: c.before }))) });
  return changes.length;
}

/** `src` with the chosen mentions linked; null when there's nothing to change. */
function linked(src: string, pick: (ms: Mention[]) => Mention[], mentions: (body: string) => Mention[]): { before: string; after: string } | null {
  const before = readFile(src);
  if (before == null) return null;
  const body = splitFrontmatter(before).body;
  const ms = pick(mentions(body));
  if (!ms.length) return null;
  const ix = getIndex();
  const after = setBody(before, linkMentions(body, ms, (t) => linkNameOf(ix, t)));
  return after === before ? null : { before, after };
}

const ofTarget = (target: string) => {
  const ix = getIndex();
  const t = ix.docs.get(target);
  const m = matcherIn(ix, t ? namesOf(t) : []);
  return (body: string) => findMentions(body, m);
};

/** Link the first mention of `target` in `src`. */
export function linkMentionIn(src: string, target: string) {
  const c = linked(src, (ms) => ms.slice(0, 1), ofTarget(target));
  const title = getIndex().docs.get(src)?.title ?? src;
  return write(c ? [{ path: src, ...c }] : [], `Linked in ${title}`);
}

/** Link the first mention of `target` in each of these files. */
export function linkMentionsEverywhere(srcs: string[], target: string) {
  const find = ofTarget(target);
  const changes = srcs.flatMap((src) => { const c = linked(src, (ms) => ms.slice(0, 1), find); return c ? [{ path: src, ...c }] : []; });
  return write(changes, `Linked in ${plural(changes.length, "file")}`);
}

/** In note `path`: link the mention at `start` (as found before), or the first mention of every page it names. */
export function linkNamesInNote(path: string, start?: number) {
  const ix = getIndex();
  const d = ix.docs.get(path);
  if (!d || !isMentionSource(d)) return 0;
  const skip = linkedFrom(ix, d);
  skip.add(path);
  const m = matcherIn(ix, allNames(ix).filter((x) => !skip.has(x.target)));
  let n = 0;
  const c = linked(path, (ms) => {
    if (start != null) return ms.filter((x) => x.start === start);
    const seen = new Set<string>();
    const firsts = ms.filter((x) => (seen.has(x.target) ? false : (seen.add(x.target), true)));
    n = firsts.length;
    return firsts;
  }, (body) => findMentions(body, m));
  return write(c ? [{ path, ...c }] : [], start != null ? "Linked" : `Linked ${plural(n, "page")}`);
}
