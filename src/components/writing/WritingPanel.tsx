/* The writing course's bar on a writing file's page (PLAN.md §41), under its title: a lesson's place in the course
   and Mark done; an insight note's, essay's or drill's tools come from their own components. */
import { useMemo, useState } from "react";
import { resolve, type Doc, type Index } from "../../../shared/index.ts";
import { extractLinks } from "../../../shared/vault.ts";
import { ESSAY_STAGES, diffCounts, draftOf, draftWords, essayStageOf, reverseOutline, snapStamp, wordDiff } from "../../../shared/essay.ts";
import { LESSONS, STAGES, essayFormOf, insightChecks, pieceOf, stageOf } from "../../../shared/writing.ts";
import { shortDate } from "../../lib/dates";
import { docHref } from "../../lib/route";
import { readFile, useVault } from "../../state/store";
import {
  addSource, checkAgainstSources, closeTheBook, deleteSnapshot, openLesson, removeSource, restoreSnapshot, saveSnapshot, setEssayGoal, setEssayStage,
  setEssayTarget, setLessonDone, setStage, snapshotsOf, toggleCheck,
} from "../../state/writing";
import { IconCheck, IconClose, IconMore } from "../Icons";
import { Menu, Seg } from "../ui";

export function WritingPanel({ d, ix }: { d: Doc; ix: Index }) {
  const kind = pieceOf(d.fm);
  if (kind === "lesson") return <LessonBar d={d} />;
  if (kind === "insight") return <InsightPanel d={d} ix={ix} />;
  if (kind === "essay") return <EssayPanel d={d} />;
  return null;
}

// ── an essay ────────────────────────────────────────────────
const TARGETS = [300, 500, 800, 1200, 1500, 2000, 3000];

function EssayPanel({ d }: { d: Doc }) {
  useVault(); // snapshots are .hub files: follow every change
  const form = essayFormOf(d.fm);
  const stage = essayStageOf(d.fm);
  const target = typeof d.fm.target === "number" && d.fm.target > 0 ? d.fm.target : form === "mini" ? 300 : 1500;
  const words = draftWords(d.body);
  const goal = typeof d.fm.goal === "string" ? d.fm.goal : "";
  const [editGoal, setEditGoal] = useState(false);
  const [goalText, setGoalText] = useState(goal);
  const [outline, setOutline] = useState(false);
  const [compare, setCompare] = useState<string | null>(null);
  const snaps = snapshotsOf(d.fm);
  const info = ESSAY_STAGES.find((s) => s.id === stage)!;
  return (
    <div className="write-panel">
      <div className="write-panel-row">
        <a className="eyebrow" href="#writing/pieces">{form === "mini" ? "Mini essay" : "Article"}</a>
        <Seg label="Stage" className="write-stage" value={stage} onChange={(id) => setEssayStage(d.path, id)}
          options={ESSAY_STAGES.map((s) => ({ id: s.id, label: s.name }))} />
      </div>
      <p className="muted small write-stage-what">{info.what}</p>
      {editGoal ? (
        <form className="btn-row" onSubmit={(e) => { e.preventDefault(); setEssayGoal(d.path, goalText); setEditGoal(false); }}>
          <input className="text-input grow" dir="auto" autoFocus value={goalText} placeholder="e.g. Convince a sceptic that rest is a skill, in 300 words" onChange={(e) => setGoalText(e.target.value)} />
          <button type="submit" className="btn sm primary">Save</button>
          <button type="button" className="btn ghost sm" onClick={() => setEditGoal(false)}>Cancel</button>
        </form>
      ) : goal ? (
        <button type="button" className="write-goal-line" onClick={() => { setGoalText(goal); setEditGoal(true); }}><b className="small">Goal</b> <span dir="auto">{goal}</span></button>
      ) : (
        <button type="button" className="btn ghost sm write-goal-set" onClick={() => { setGoalText(""); setEditGoal(true); }}>Set a goal for this piece</button>
      )}
      <div className="write-panel-row">
        <span className="progress write-words-bar" aria-hidden="true"><span style={{ width: `${Math.min(100, (words / target) * 100)}%` }} /></span>
        <span className="small">{words.toLocaleString("en-GB")} of </span>
        <Menu label="Target words" text={<>{target.toLocaleString("en-GB")} words</>} items={TARGETS.map((t) => ({ label: `${t.toLocaleString("en-GB")} words`, checked: t === target, run: () => setEssayTarget(d.path, t) }))} />
      </div>
      <div className="btn-row write-essay-tools">
        <button type="button" className="btn ghost sm" aria-pressed={outline} onClick={() => setOutline((o) => !o)}>Reverse outline</button>
        {!d.private && <button type="button" className="btn ghost sm" onClick={() => saveSnapshot(d.path)}>Keep a snapshot</button>}
        {snaps.length > 0 && (
          <Menu label="Compare with a snapshot" text={`Compare · ${snaps.length}`} items={snaps.map((x) => ({ label: snapLabel(x.stamp), checked: compare === x.path, run: () => setCompare(x.path) }))} />
        )}
      </div>
      {outline && <ReverseOutline body={d.body} />}
      {compare && <Compare d={d} snap={compare} onClose={() => setCompare(null)} />}
    </div>
  );
}

const snapLabel = (stamp: string) => `${shortDate(stamp.slice(0, 10))} ${stamp.slice(11, 16)}`;

function ReverseOutline({ body }: { body: string }) {
  const lines = reverseOutline(draftOf(body));
  if (!lines.length) return <p className="muted small">The reverse outline lists each paragraph's first sentence once there's a draft.</p>;
  return (
    <div className="write-outline">
      <p className="muted small">Each paragraph's first sentence. Read them alone: do they make the argument, in order? A paragraph with two ideas wants splitting; one that says nothing new can go.</p>
      <ol>{lines.map((l, i) => <li key={i}><span dir="auto">{l.first}</span> <span className={`muted small${l.words > 180 ? " write-long" : ""}`}>· {l.words}</span></li>)}</ol>
    </div>
  );
}

function Compare({ d, snap, onClose }: { d: Doc; snap: string; onClose: () => void }) {
  const before = readFile(snap) ?? "";
  const parts = useMemo(() => wordDiff(before, d.body), [before, d.body]);
  const n = diffCounts(parts);
  const stamp = snapStamp(snap);
  return (
    <div className="write-compare">
      <div className="write-panel-row">
        <b className="small">Since {stamp ? snapLabel(stamp) : "the snapshot"}</b>
        <span className="small"><span className="write-add">+{n.added}</span> <span className="write-del">−{n.removed}</span> words</span>
        <span className="grow" />
        <Menu label="Snapshot" icon={<IconMore />} items={[
          { label: "Restore this snapshot", run: () => { restoreSnapshot(d.path, snap); onClose(); } },
          { label: "Delete this snapshot", danger: true, run: () => { deleteSnapshot(snap); onClose(); } },
        ]} />
        <button type="button" className="icon-btn subtle" aria-label="Close" onClick={onClose}><IconClose /></button>
      </div>
      <div className="write-diff" dir="auto">
        {parts.map((p, i) => (p.kind === "same" ? <span key={i}>{p.text}</span> : p.kind === "add" ? <ins key={i}>{p.text}</ins> : <del key={i}>{p.text}</del>))}
      </div>
    </div>
  );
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
