/* The writing course's bar on a writing file's page (PLAN.md §41), under its title: a lesson's place in the course
   and Mark done; an insight note's, essay's or drill's tools come from their own components. */
import { useMemo, useState } from "react";
import { resolve, type Doc, type Index } from "../../../shared/index.ts";
import { extractLinks } from "../../../shared/vault.ts";
import { LESSONS, STAGES, insightChecks, pieceOf, stageOf } from "../../../shared/writing.ts";
import { docHref } from "../../lib/route";
import { addSource, checkAgainstSources, closeTheBook, openLesson, removeSource, setLessonDone, setStage, toggleCheck } from "../../state/writing";
import { IconCheck, IconClose } from "../Icons";
import { Seg } from "../ui";

export function WritingPanel({ d, ix }: { d: Doc; ix: Index }) {
  const kind = pieceOf(d.fm);
  if (kind === "lesson") return <LessonBar d={d} />;
  if (kind === "insight") return <InsightPanel d={d} ix={ix} />;
  return null;
}

// ── an insight note ─────────────────────────────────────────
function InsightPanel({ d, ix }: { d: Doc; ix: Index }) {
  const [open, setOpen] = useState(false);
  const stage = stageOf(d.fm);
  const links = useMemo(() => new Set(extractLinks(d.body).map((l) => l.target.toLowerCase())).size, [d.body]);
  const checks = insightChecks(d.title, d.fm, d.body, links);
  const done = checks.filter((c) => c.ok).length;
  const sources = Array.isArray(d.fm.sources) ? d.fm.sources.map(String) : [];
  const checked = typeof d.fm.checked === "string" ? d.fm.checked : undefined;
  return (
    <div className="write-panel">
      <div className="write-panel-row">
        <a className="eyebrow" href="#writing/pieces">Insight note</a>
        <Seg label="Stage" className="write-stage" value={stage} onChange={(id) => setStage(d.path, id, STAGES.find((s) => s.id === id)!.name)}
          options={STAGES.map((s) => ({ id: s.id, label: s.name }))} />
      </div>
      <button type="button" className="write-check-sum" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="progress" aria-hidden="true"><span style={{ width: `${(done / checks.length) * 100}%` }} /></span>
        <span className="small">{done} of {checks.length} checks</span>
        <span className="muted small">{open ? "Hide" : "Show"}</span>
      </button>
      {open && (
        <ul className="write-checks">
          {checks.map((c) => (
            <li key={c.id}>
              {c.auto
                ? <span className={`write-tick${c.ok ? " on" : ""}`} aria-hidden="true">{c.ok ? <IconCheck width={12} height={12} /> : null}</span>
                : <button type="button" className={`write-tick${c.ok ? " on" : ""}`} aria-pressed={c.ok} aria-label={c.label} onClick={() => toggleCheck(d.path, c.id)}>{c.ok ? <IconCheck width={12} height={12} /> : null}</button>}
              <span className={c.ok ? "" : "muted"}>{c.label}</span>
            </li>
          ))}
        </ul>
      )}
      <Sources d={d} ix={ix} sources={sources} checked={checked} />
    </div>
  );
}

/** Closed book first: the sources' names only, until Check against sources opens them. */
function Sources({ d, ix, sources, checked }: { d: Doc; ix: Index; sources: string[]; checked?: string }) {
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");
  const names = useMemo(() => [...ix.docs.values()].filter((x) => x.kind === "resource" || x.kind === "note" || x.kind === "person" || x.kind === "chapter")
    .filter((x) => x.path !== d.path && !x.sealed).map((x) => x.title).slice(0, 2000), [ix, d.path]);
  const add = () => { addSource(d.path, text); setText(""); setAdding(false); };
  const name = (l: string) => l.replace(/^\[\[|\]\]$/g, "").split("|")[0];
  return (
    <div className="write-sources">
      <div className="write-panel-row">
        <b className="small">Sources{sources.length ? ` · ${sources.length}` : ""}</b>
        {checked ? <span className="muted small">open since {checked}</span> : sources.length ? <span className="muted small">closed book: write from memory first</span> : null}
        <span className="grow" />
        {!adding && <button type="button" className="btn ghost sm" onClick={() => setAdding(true)}>Add</button>}
        {sources.length > 0 && (checked
          ? <button type="button" className="btn ghost sm" onClick={() => closeTheBook(d.path)}>Close the book</button>
          : <button type="button" className="btn sm" onClick={() => checkAgainstSources(d.path)}>Check against sources</button>)}
      </div>
      {adding && (
        <form className="btn-row" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <input className="text-input grow" dir="auto" list="kp-write-sources" autoFocus placeholder="A saved link or note" value={text} onChange={(e) => setText(e.target.value)} />
          <datalist id="kp-write-sources">{names.map((n) => <option key={n} value={n} />)}</datalist>
          <button type="submit" className="btn sm primary" disabled={!text.trim()}>Add</button>
          <button type="button" className="btn ghost sm" onClick={() => { setAdding(false); setText(""); }}>Cancel</button>
        </form>
      )}
      {sources.length > 0 && (
        <ul className="chips write-source-list">
          {sources.map((l) => {
            const to = resolve(ix, name(l), d.path);
            return (
              <li key={l} className="chip">
                {checked && to ? <a href={docHref(to)} dir="auto">{name(l)}</a> : <span dir="auto">{name(l)}</span>}
                <button type="button" className="chip-x" aria-label={`Remove ${name(l)}`} onClick={() => removeSource(d.path, l)}><IconClose width={12} height={12} /></button>
              </li>
            );
          })}
        </ul>
      )}
      {checked && <p className="muted small write-note">Read each source again, then fix what you got wrong and add what you missed. What memory dropped is what to work on.</p>}
    </div>
  );
}

function LessonBar({ d }: { d: Doc }) {
  const i = LESSONS.findIndex((l) => l.id === d.fm.lesson);
  const l = LESSONS[i];
  if (!l) return null;
  const next = LESSONS[i + 1];
  const done = !!d.fm.done;
  return (
    <div className="write-bar">
      <a className="eyebrow" href="#writing/course">Week {l.week} · lesson {l.n} of {LESSONS.length}</a>
      <div className="btn-row">
        <button type="button" className={`btn sm${done ? " ghost" : " primary"}`} aria-pressed={done} onClick={() => setLessonDone(d.path, !done)}>
          {done ? <><IconCheck width={16} height={16} /> Done</> : "Mark done"}
        </button>
        {next && <button type="button" className="btn ghost sm" onClick={() => void openLesson(next.id)}>Next: {next.title}</button>}
        <a className="btn ghost sm" href="#writing">Writing</a>
      </div>
    </div>
  );
}
