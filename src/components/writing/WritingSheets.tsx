/* Two sheets of the writing course (PLAN.md §57). Rebuild from memory: the page behind is hidden while the new outline is
   written (lesson 23). Franklin's passage: one from my highlights, or pasted (lesson 14). */
import { useEffect, useMemo, useState } from "react";
import { PASSAGE_MIN, passageFit } from "../../../shared/drills.ts";
import { REST_DAYS, outlineLines, outlineRange, restedDays } from "../../../shared/essay.ts";
import { parseHighlights, todayISO } from "../../../shared/vault.ts";
import { countWords, targetOf } from "../../../shared/writing.ts";
import { rebuildArticle, setPassage } from "../../state/writing";
import { useIndex } from "../../state/store";
import { Sheet } from "../ui";

/** What's typed in a rebuild that was closed, until the app is closed (never written down: the essay may be locked). */
const typed = new Map<string, string>();

export function RebuildSheet({ path, onClose }: { path: string; onClose: () => void }) {
  const d = useIndex().docs.get(path);
  const [text, setText] = useState(() => typed.get(path) ?? "");
  useEffect(() => { document.body.classList.add("rebuilding"); return () => document.body.classList.remove("rebuilding"); }, []);
  const lines = outlineLines(text);
  if (!d) return null;
  const [min, max] = outlineRange(targetOf(d.fm));
  const rested = restedDays(d.fm, todayISO());
  return (
    <Sheet title="Rebuild from memory" onClose={onClose}>
      <div className="form-grid">
        <p className="muted small">Without looking, say what the article argues: one sentence a line, about {min}–{max}. What you can't remember, it probably doesn't need. The draft is hidden until you're done, and kept as a snapshot and under Old draft.</p>
        {rested != null && rested < REST_DAYS && <p className="small write-miss m-once">The draft has rested {rested === 0 ? "less than a day" : "a day"}. Two days is better: you'd read it more like a stranger.</p>}
        <label className="field">
          <span className="field-label">The new outline · {lines.length}</span>
          <textarea className="text-input" dir="auto" rows={10} data-autofocus value={text} placeholder={"The question or the claim\nThe first reason\n…"}
            onChange={(e) => { setText(e.target.value); typed.set(path, e.target.value); }} />
        </label>
        <div className="btn-row">
          <button type="button" className="btn primary" disabled={!lines.length} onClick={() => { rebuildArticle(path, lines); typed.delete(path); onClose(); }}>Rebuild the article</button>
          <span className="muted small">Each sentence becomes a heading to fill from the old draft.</span>
        </div>
      </div>
    </Sheet>
  );
}

const SHOWN = 40;
export function PassageSheet({ path, onClose }: { path: string; onClose: () => void }) {
  const ix = useIndex();
  const [q, setQ] = useState("");
  const [own, setOwn] = useState("");
  const all = useMemo(() => [...ix.docs.values()].filter((d) => !d.private && !d.sealed && d.body.includes("## ")).flatMap((d) =>
    parseHighlights(d.body).map((h) => { const text = h.quote.replace(/==/g, ""); return { text, name: d.name, title: d.title, words: countWords(text) }; }))
    .filter((h) => h.words >= PASSAGE_MIN).sort((a, b) => passageFit(a.words) - passageFit(b.words) || b.words - a.words), [ix]);
  const want = q.trim().toLowerCase();
  const found = want ? all.filter((h) => h.text.toLowerCase().includes(want) || h.title.toLowerCase().includes(want)) : all;
  const pick = (text: string, from?: string) => { setPassage(path, text, from); onClose(); };
  return (
    <Sheet title="A passage to imitate" onClose={onClose}>
      <div className="form-grid" data-unsaved="save">
        <p className="muted small">100–250 words from a writer you'd like to sound more like. It's hidden once you've taken your notes.</p>
        <label className="field">
          <span className="field-label">Paste one</span>
          <textarea className="text-input" dir="auto" rows={4} value={own} onChange={(e) => setOwn(e.target.value)} />
        </label>
        {own.trim() && <div className="btn-row"><button type="button" className="btn primary sm" data-save onClick={() => pick(own)}>Use this</button><span className="muted small">{countWords(own)} words</span></div>}
        {all.length > 0 ? (
          <>
            <b className="small">Or one of your highlights</b>
            {all.length > 6 && <input type="search" className="text-input" dir="auto" placeholder="Search highlights" aria-label="Search highlights" data-value="" value={q} onChange={(e) => setQ(e.target.value)} />}
            <ul className="item-list write-passages">
              {found.slice(0, SHOWN).map((h, i) => (
                <li key={i}><button type="button" className="item-link" onClick={() => pick(h.text, h.name)}>
                  <span className="grow"><span className="write-passage-text" dir="auto">{h.text}</span><span className="item-meta">{h.words} words · <span dir="auto">{h.title}</span></span></span>
                </button></li>
              ))}
            </ul>
            {!found.length && <p className="muted small">No highlight says that.</p>}
          </>
        ) : <p className="muted small">None of your highlights is long enough ({PASSAGE_MIN} words) yet.</p>}
      </div>
    </Sheet>
  );
}
