/* Unlinked mentions, mentions in saved articles, the Related card and the "Find links in this note" sheet
   (PLAN.md §16, milestone 59; matching in shared/mentions.ts, the changes in src/state/mentions.ts). */
import { useMemo, useRef, useState } from "react";
import type { Doc, Index } from "../../shared/index.ts";
import { allNames, findMentions, matcherIn, mentionsIn, namesOf, relatedQuery, relatedTo, unlinkedMentions, type Mention } from "../../shared/mentions.ts";
import { docHref } from "../lib/route";
import { search } from "../lib/search";
import { linkMentionIn, linkMentionsEverywhere, linkNamesInNote } from "../state/mentions";
import { readFile, useIndex } from "../state/store";
import { DocRow, docIcon } from "./bits";
import { LineIcon } from "./LineIcons";
import { IconLink } from "./Icons";
import { Sheet, closeSheet } from "./ui";

/** Markdown marks a reader wouldn't see: headings, list and task markers, [[link|text]], emphasis. */
const plain = (t: string) => t
  .replace(/!?\[\[([^\]|]*\|)?([^\]]*)\]\]/g, "$2")
  .replace(/^\s*(#{1,6}\s+|[-*+]\s+(\[[ xX]\]\s+)?|\d+[.)]\s+|>\s*(\[![\w-]+\][+-]?\s*)?)/, "")
  .replace(/(\*\*|__|==|~~)/g, "")
  .replace(/\s+/g, " ");

/** The words around a mention on its own line, the mention marked. */
function Context({ body, m, len = 120 }: { body: string; m: Mention; len?: number }) {
  const lineStart = body.lastIndexOf("\n", m.start - 1) + 1;
  const nl = body.indexOf("\n", m.end);
  const lineEnd = nl < 0 ? body.length : nl;
  const a = Math.max(lineStart, m.start - Math.floor(len / 2));
  const b = Math.min(lineEnd, m.end + Math.floor(len / 2));
  return (
    <span className="mention-context" dir="auto">
      {a > lineStart && "…"}{plain(body.slice(a === lineStart ? lineStart : a, m.start))}<mark>{body.slice(m.start, m.end)}</mark>{plain(body.slice(m.end, b))}{b < lineEnd && "…"}
    </span>
  );
}

const SHOWN = 5;

/** Files that name this page without linking it, each with Link; and saved articles that name it. */
export function UnlinkedMentions({ ix, path }: { ix: Index; path: string }) {
  const rows = useMemo(() => unlinkedMentions(ix, path), [ix, path]);
  const articles = useMemo(() => articleMentions(ix, path), [ix, path]);
  const [all, setAll] = useState(false);
  if (!rows.length && !articles.length) return null;
  const shown = all ? rows : rows.slice(0, SHOWN);
  return (
    <section className="card">
      <div className="card-head">
        <h2>Unlinked mentions{rows.length ? <span className="muted"> · {rows.length}</span> : null}</h2>
        {rows.length > 1 && <button type="button" className="btn ghost sm" onClick={() => linkMentionsEverywhere(rows.map((r) => r.doc.path), path)}><IconLink width={15} height={15} /> Link all</button>}
      </div>
      {rows.length > 0 && <p className="muted small">Pages that name it without a link. Link turns the first mention in each into a [[link]].</p>}
      <ul className="mention-list">
        {shown.map(({ doc, mentions }) => (
          <li key={doc.path} className="mention-row">
            <a className="mention-main" href={docHref(doc.path)}>
              <span className="mention-title" dir="auto"><LineIcon name={docIcon(doc)} size={15} className="inline-glyph" />{doc.title}{mentions.length > 1 && <span className="muted small"> · {mentions.length} times</span>}</span>
              <Context body={doc.body} m={mentions[0]} />
            </a>
            <button type="button" className="btn sm" onClick={() => linkMentionIn(doc.path, path)}>Link</button>
          </li>
        ))}
      </ul>
      {rows.length > SHOWN && <button type="button" className="link-btn small" onClick={() => setAll((x) => !x)}>{all ? "Show fewer" : `Show all ${rows.length}`}</button>}
      {articles.length > 0 && (
        <>
          <h3 className="sub-head">In saved articles <span className="muted">· {articles.length}</span></h3>
          <ul className="mention-list">
            {articles.slice(0, all ? undefined : SHOWN).map(({ doc, text, m }) => (
              <li key={doc.path} className="mention-row">
                <a className="mention-main" href={docHref(doc.path)}>
                  <span className="mention-title" dir="auto"><LineIcon name={docIcon(doc)} size={15} className="inline-glyph" />{doc.title}</span>
                  <Context body={text} m={m} />
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** Saved links whose saved article text names this page (read only: those files aren't mine to edit). */
function articleMentions(ix: Index, path: string): { doc: Doc; text: string; m: Mention }[] {
  const t = ix.docs.get(path);
  if (!t) return [];
  const matcher = matcherIn(ix, namesOf(t));
  if (!matcher.byFirst.size) return [];
  const out: { doc: Doc; text: string; m: Mention }[] = [];
  for (const d of ix.docs.values()) {
    if (d.kind !== "resource" || d.path === path || typeof d.fm.article !== "string") continue;
    const text = readFile(d.fm.article);
    if (!text) continue;
    const ms = findMentions(text, matcher);
    if (ms.length) out.push({ doc: d, text, m: ms[0] });
  }
  return out.sort((a, b) => a.doc.title.localeCompare(b.doc.title));
}

/** Pages that share most with this one, and why. */
export function RelatedCard({ ix, d }: { ix: Index; d: Doc }) {
  const items = useMemo(() => {
    const q = relatedQuery(d);
    const order = q ? search(ix, q, 30).map((x) => x.path) : [];
    // a person's works and what's about them are listed on their page already
    const shown = new Set([...(ix.people.works.get(d.path) ?? []), ...(ix.people.about.get(d.path) ?? [])]);
    return relatedTo(ix, d.path, order, 8, shown);
  }, [ix, d]);
  if (!items.length) return null;
  return (
    <section className="card">
      <h2>Related</h2>
      <ul className="item-list related-list">
        {items.map((r) => (
          <li key={r.doc.path} className="related-item">
            <ul className="item-list"><DocRow d={r.doc} ix={ix} showTopics={false} /></ul>
            <p className="muted small related-why" dir="auto">{r.why.join(" · ")}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** More → Find links in this note: the other pages it names without linking, each with Link, and Link all. */
export function MentionsSheet({ path, onClose }: { path: string; onClose: () => void }) {
  const ix = useIndex();
  const box = useRef<HTMLDivElement>(null);
  const d = ix.docs.get(path);
  const ms = useMemo(() => (d ? mentionsIn(ix, path, allNames(ix)) : []), [ix, path, d]);
  const targets = new Set(ms.map((m) => m.target)).size;
  return (
    <Sheet title="Links to add" onClose={onClose}>
      <div ref={box} className="form-grid">
        {!d ? <p className="muted">This note isn't here any more.</p>
          : !ms.length ? <p className="muted">This note doesn't name any other page without linking it.</p>
          : (
            <>
              <p className="muted small">Pages this note names without a [[link]]. Link writes the link in place; Undo puts the text back.</p>
              <ul className="mention-list">
                {ms.map((m) => {
                  const t = ix.docs.get(m.target);
                  return (
                    <li key={`${m.start}-${m.target}`} className="mention-row">
                      <span className="mention-main">
                        <span className="mention-title" dir="auto"><LineIcon name={t ? docIcon(t) : "file"} size={15} className="inline-glyph" />{t?.title ?? m.name}</span>
                        <Context body={d.body} m={m} len={90} />
                      </span>
                      <button type="button" className="btn sm" onClick={() => linkNamesInNote(path, m.start)}>Link</button>
                    </li>
                  );
                })}
              </ul>
              {targets > 1 && <div className="btn-row"><button type="button" className="btn primary sm" onClick={() => { linkNamesInNote(path); closeSheet(box.current); }}><IconLink width={15} height={15} /> Link all {targets}</button></div>}
            </>
          )}
      </div>
    </Sheet>
  );
}
