/* The writing course's bar on a writing file's page (PLAN.md §41), under its title: a lesson's place in the course
   and Mark done; an insight note's, essay's or drill's tools come from their own components. */
import { useMemo, useState, type ReactNode } from "react";
import { resolve, type Doc, type Index } from "../../../shared/index.ts";
import { extractLinks } from "../../../shared/vault.ts";
import {
  ESSAY_STAGES, REST_DAYS, diffCounts, draftOf, draftParagraphs, draftWords, essayStageOf, outlineItems, outlineRange, restedDays, reverseOutline,
  snapStamp, splitSentences, wordDiff,
} from "../../../shared/essay.ts";
import { todayISO } from "../../../shared/vault.ts";
import { DRILLS, LESSONS, STAGES, essayFormOf, insightChecks, pieceOf, sectionText, stageOf, targetOf } from "../../../shared/writing.ts";
import { drillMeasure, longWords, type DrillMeasure } from "../../../shared/drills.ts";
import { shortDate } from "../../lib/dates";
import { useNarrow } from "../../lib/narrow";
import { docHref } from "../../lib/route";
import { readFile, useVault } from "../../state/store";
import {
  addSource, checkAgainstSources, closeTheBook, deleteSnapshot, nextKernelSet, openLesson, rebuildArticle, removeSource, replaceDraftParagraph, restoreSnapshot, saveSnapshot, setEssayGoal, setEssayStage,
  setEssayTarget, setLessonDone, setStage, snapshotsOf, toggleCheck,
} from "../../state/writing";
import { IconCheck, IconClose, IconMore, IconSpark } from "../Icons";
import { openSheet } from "../../lib/sheets";
import { Menu, Seg } from "../ui";

export function WritingPanel({ d, ix }: { d: Doc; ix: Index }) {
  const kind = pieceOf(d.fm);
  if (kind === "lesson") return <LessonBar d={d} />;
  if (kind === "insight") return <InsightPanel d={d} ix={ix} />;
  if (kind === "essay") return <EssayPanel d={d} />;
  if (kind === "drill") return <DrillPanel d={d} ix={ix} />;
  return null;
}

/** A piece's tools fold to one line: on a phone they start folded, so the text is on the first screen. What I last chose
    is kept on this device. */
const FOLD_KEY = "knowledgePath.writePanel";
function useFold(): [boolean, () => void] {
  const narrow = useNarrow();
  const [chosen, setChosen] = useState<string | null>(() => { try { return localStorage.getItem(FOLD_KEY); } catch { return null; } });
  const open = chosen ? chosen === "open" : !narrow;
  return [open, () => { const next = open ? "shut" : "open"; setChosen(next); try { localStorage.setItem(FOLD_KEY, next); } catch { /* this visit only */ } }];
}
function PanelHead({ name, sum, open, toggle, d }: { name: string; sum: ReactNode; open: boolean; toggle: () => void; d: Doc }) {
  return (
    <div className="write-panel-row write-panel-head">
      <button type="button" className="write-fold-btn" aria-expanded={open} onClick={toggle}>
        <span className="chev" aria-hidden="true">›</span>
        <span className="eyebrow">{name}</span>
        {!open && <span className="small muted">{sum}</span>}
      </button>
      <CoachButton path={d.path} locked={!!d.private} />
    </div>
  );
}

// ── a drill ─────────────────────────────────────────────────
function DrillPanel({ d, ix }: { d: Doc; ix: Index }) {
  const kind = DRILLS.find((x) => x.id === d.fm.drill);
  const [diff, setDiff] = useState(false);
  const [open, toggle] = useFold();
  if (!kind) return null;
  const m = drillMeasure(kind.id, d.body);
  const hard = kind.id === "outsider" ? longWords(sectionText(d.body, "For someone new to it")) : [];
  return (
    <div className="write-panel">
      <PanelHead name={`Drill · ${kind.name}`} sum={m.text} open={open} toggle={toggle} d={d} />
      {open && <DrillTools d={d} ix={ix} kind={kind} m={m} hard={hard} diff={diff} setDiff={setDiff} />}
    </div>
  );
}

function DrillTools({ d, ix, kind, m, hard, diff, setDiff }: { d: Doc; ix: Index; kind: (typeof DRILLS)[number]; m: DrillMeasure; hard: string[]; diff: boolean; setDiff: (f: (x: boolean) => boolean) => void }) {
  return (
    <>
      <p className="small write-stage-what">{kind.what}</p>
      <div className="write-panel-row">
        <span className={`write-tick${m.ok ? " on" : ""}`} aria-hidden="true">{m.ok ? <IconCheck width={12} height={12} /> : null}</span>
        <span className="small">{m.text}</span>
        <span className="grow" />
        {kind.id === "combine" && <button type="button" className="btn ghost sm" onClick={() => nextKernelSet(d.path)}>Another set</button>}
        {kind.id === "franklin" && sectionText(d.body, "The original") && <button type="button" className="btn ghost sm" aria-pressed={diff} onClick={() => setDiff((x) => !x)}>Compare with the original</button>}
      </div>
      {hard.length > 0 && <p className="small muted">Words an outsider may stumble on: {hard.join(", ")}</p>}
      {kind.id === "summary" && <Sources d={d} ix={ix} sources={Array.isArray(d.fm.sources) ? d.fm.sources.map(String) : []} checked={typeof d.fm.checked === "string" ? d.fm.checked : undefined} />}
      {diff && <FranklinDiff body={d.body} />}
    </>
  );
}

function FranklinDiff({ body }: { body: string }) {
  const parts = useMemo(() => wordDiff(sectionText(body, "From my notes"), sectionText(body, "The original")), [body]);
  return (
    <div className="write-compare">
      <p className="muted small">Struck out: yours, not in the original. Marked: the original's, not in yours. Look for the words and turns you'd not have thought of.</p>
      <div className="write-diff" dir="auto">
        {parts.map((p, i) => (p.kind === "same" ? <span key={i}>{p.text}</span> : p.kind === "add" ? <ins key={i}>{p.text}</ins> : <del key={i}>{p.text}</del>))}
      </div>
    </div>
  );
}

// ── an essay ────────────────────────────────────────────────
const TARGETS = [300, 500, 800, 1200, 1500, 2000, 3000];

function EssayPanel({ d }: { d: Doc }) {
  useVault(); // snapshots are .hub files: follow every change
  const form = essayFormOf(d.fm);
  const stage = essayStageOf(d.fm);
  const target = targetOf(d.fm);
  const words = draftWords(d.body);
  const goal = typeof d.fm.goal === "string" ? d.fm.goal : "";
  const [editGoal, setEditGoal] = useState(false);
  const [goalText, setGoalText] = useState(goal);
  const [outline, setOutline] = useState(false);
  const [compare, setCompare] = useState<string | null>(null);
  const snaps = snapshotsOf(d.fm);
  const info = ESSAY_STAGES.find((s) => s.id === stage)!;
  const [open, toggle] = useFold();
  const head = <PanelHead name={form === "mini" ? "Mini essay" : "Article"} open={open} toggle={toggle} d={d}
    sum={goal || stage !== "question" || words > 0 ? `${info.name} · ${words.toLocaleString("en-GB")} of ${target.toLocaleString("en-GB")} words` : "Write your goal first"} />;
  if (!open) return <div className="write-panel">{head}</div>;
  return (
    <div className="write-panel">
      {head}
      <div className="write-panel-row">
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
        <button type="button" className="btn ghost sm write-goal-set" onClick={() => { setGoalText(""); setEditGoal(true); }}>Write your goal for this piece first</button>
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
      {form === "article" && <ArticleSteps d={d} target={target} words={words} />}
      {outline && <ReverseOutline body={d.body} />}
      {compare && <Compare d={d} snap={compare} onClose={() => setCompare(null)} />}
    </div>
  );
}

// ── an article, Peterson's way ──────────────────────────────
function ArticleSteps({ d, target, words }: { d: Doc; target: number; words: number }) {
  const [bench, setBench] = useState(false);
  const outline = outlineItems(d.body).length;
  const [min, max] = outlineRange(target);
  const rested = restedDays(d.fm, todayISO());
  const rebuilt = typeof d.fm.rebuilt === "string";
  const drafted = rested != null;
  const steps: { name: string; what: string; ok: boolean; act?: ReactNode }[] = [
    { name: "A question that grips you", what: "the title, as a question you want answered", ok: d.title.trim().length > 0 && !/^new article$/i.test(d.title.trim()) },
    { name: `Outline: ${outline} of ${min}–${max} sentences`, what: "one sentence per paragraph to come, in order", ok: outline >= min },
    { name: `A bad draft: ${words.toLocaleString("en-GB")} of ~${Math.round(target * 1.25).toLocaleString("en-GB")} words`, what: "a paragraph per outline sentence, fast, a quarter too long; you'll cut", ok: words >= target,
      act: !drafted && words > 0 ? <button type="button" className="btn ghost sm" onClick={() => setEssayStage(d.path, "revise")}>The draft is done</button> : undefined },
    { name: "Three versions of each sentence", what: "rewrite each sentence three different ways, keep the best", ok: false,
      act: words > 0 ? <button type="button" className="btn ghost sm" aria-pressed={bench} onClick={() => setBench((b) => !b)}>Sentence workbench</button> : undefined },
    { name: rested == null ? `Rest ${REST_DAYS} days` : rested >= REST_DAYS ? `Rested ${rested} days` : `Resting: ${REST_DAYS - rested} more day${REST_DAYS - rested === 1 ? "" : "s"}`,
      what: "come back to it as a reader, not the writer", ok: rested != null && rested >= REST_DAYS },
    { name: "Rebuild from memory", what: "a new outline without looking, then the draft rebuilt from the old one's best parts", ok: rebuilt,
      act: drafted ? <button type="button" className="btn ghost sm" onClick={() => rebuildArticle(d.path)}>{rebuilt ? "Rebuild again" : "Rebuild"}</button> : undefined },
  ];
  return (
    <div className="write-article">
      <b className="small">Peterson's steps</b>
      <ol className="write-checks write-steps-list">
        {steps.map((st) => (
          <li key={st.name}>
            <span className={`write-tick${st.ok ? " on" : ""}`} aria-hidden="true">{st.ok ? <IconCheck width={12} height={12} /> : null}</span>
            <span className="grow"><span className={st.ok ? "" : undefined}>{st.name}</span><span className="muted small"> · {st.what}</span></span>
            {st.act}
          </li>
        ))}
      </ol>
      {bench && <Workbench d={d} onClose={() => setBench(false)} />}
    </div>
  );
}

/** The sentence workbench: a paragraph's sentences, up to three new versions of each, the best one kept. */
function Workbench({ d, onClose }: { d: Doc; onClose: () => void }) {
  const paras = draftParagraphs(d.body);
  const [pick, setPick] = useState(0);
  const para = paras[Math.min(pick, paras.length - 1)] ?? "";
  const sentences = useMemo(() => splitSentences(para), [para]);
  const [versions, setVersions] = useState<string[][]>([]);
  const [chosen, setChosen] = useState<number[]>([]);
  const reset = (i: number) => { setPick(i); setVersions([]); setChosen([]); };
  const setV = (si: number, vi: number, text: string) => setVersions((v) => { const n = v.map((x) => [...x]); n[si] = n[si] ?? ["", "", ""]; n[si][vi] = text; return n; });
  const result = sentences.map((s, i) => { const c = chosen[i] ?? 0; return c > 0 ? versions[i]?.[c - 1]?.trim() || s : s; }).join(" ");
  if (!paras.length) return null;
  return (
    <div className="write-bench">
      <div className="write-panel-row">
        <b className="small">Sentence workbench</b>
        <span className="grow" />
        <button type="button" className="icon-btn subtle" aria-label="Close the workbench" onClick={onClose}><IconClose /></button>
      </div>
      <Menu label="Paragraph" start text={<>¶ {pick + 1} · {para.slice(0, 50)}{para.length > 50 ? "…" : ""}</>}
        items={paras.map((p, i) => ({ label: `¶ ${i + 1}: ${p.slice(0, 60)}${p.length > 60 ? "…" : ""}`, checked: i === pick, run: () => reset(i) }))} />
      <p className="muted small">Write each sentence again in different ways: shorter, more concrete, the other way round. Then pick the best of each.</p>
      <ol className="write-bench-list">
        {sentences.map((s, si) => (
          <li key={`${pick}:${si}`}>
            <label className={`write-version${(chosen[si] ?? 0) === 0 ? " on" : ""}`}>
              <input type="radio" className="visually-hidden" name={`s${si}`} checked={(chosen[si] ?? 0) === 0} onChange={() => setChosen((c) => { const n = [...c]; n[si] = 0; return n; })} />
              <span dir="auto">{s}</span>
            </label>
            {[0, 1, 2].map((vi) => (
              <label key={vi} className={`write-version${chosen[si] === vi + 1 ? " on" : ""}`}>
                <input type="radio" className="visually-hidden" name={`s${si}`} checked={chosen[si] === vi + 1} disabled={!versions[si]?.[vi]?.trim()} onChange={() => setChosen((c) => { const n = [...c]; n[si] = vi + 1; return n; })} />
                <textarea className="text-input" dir="auto" rows={1} placeholder={`Version ${vi + 1}`} value={versions[si]?.[vi] ?? ""}
                  onChange={(e) => { setV(si, vi, e.target.value); if (e.target.value.trim()) setChosen((c) => { const n = [...c]; if (n[si] == null || n[si] === 0) n[si] = vi + 1; return n; }); }} />
              </label>
            ))}
          </li>
        ))}
      </ol>
      <div className="btn-row">
        <button type="button" className="btn sm primary" disabled={result === sentences.join(" ")} onClick={() => { if (replaceDraftParagraph(d.path, para, result)) reset(Math.min(pick + 1, paras.length - 1)); }}>Put it in the draft</button>
        {pick + 1 < paras.length && <button type="button" className="btn ghost sm" onClick={() => reset(pick + 1)}>Next paragraph</button>}
      </div>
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

/** Opens the coach (nothing is asked until a tap in it); not on locked pages. */
export function CoachButton({ path, locked }: { path: string; locked: boolean }) {
  if (locked) return null;
  return <button type="button" className="btn ghost sm write-coach" onClick={() => openSheet({ kind: "coach", path })}><IconSpark width={14} height={14} /> Coach</button>;
}

// ── an insight note ─────────────────────────────────────────
function InsightPanel({ d, ix }: { d: Doc; ix: Index }) {
  const [open, setOpen] = useState(false);
  const [unfolded, toggle] = useFold();
  const stage = stageOf(d.fm);
  const links = useMemo(() => new Set(extractLinks(d.body).map((l) => l.target.toLowerCase())).size, [d.body]);
  const checks = insightChecks(d.title, d.fm, d.body, links);
  const done = checks.filter((c) => c.ok).length;
  const sources = Array.isArray(d.fm.sources) ? d.fm.sources.map(String) : [];
  const checked = typeof d.fm.checked === "string" ? d.fm.checked : undefined;
  const head = <PanelHead name="Insight note" sum={`${STAGES.find((s) => s.id === stage)!.name} · ${done} of ${checks.length} checks`} open={unfolded} toggle={toggle} d={d} />;
  if (!unfolded) return <div className="write-panel">{head}</div>;
  return (
    <div className="write-panel">
      {head}
      <div className="write-panel-row">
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
              {c.auto ? (
                <>
                  <span className={`write-tick${c.ok ? " on" : ""}`} aria-hidden="true">{c.ok ? <IconCheck width={12} height={12} /> : null}</span>
                  <span className={c.ok ? "" : "muted"}>{c.label}</span>
                </>
              ) : (
                <button type="button" className="write-check-row" aria-pressed={c.ok} onClick={() => toggleCheck(d.path, c.id)}>
                  <span className={`write-tick${c.ok ? " on" : ""}`} aria-hidden="true">{c.ok ? <IconCheck width={12} height={12} /> : null}</span>
                  <span className={c.ok ? "" : "muted"}>{c.label}</span>
                </button>
              )}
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
      <span className="eyebrow">Week {l.week} · lesson {l.n} of {LESSONS.length}</span>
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
