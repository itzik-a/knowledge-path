/* The writing course's bar on a writing file's page (PLAN.md §41), under its title: a lesson's place in the course
   and Mark done; an insight note's, essay's or drill's tools come from their own components. */
import { useMemo, useState, type ReactNode } from "react";
import { resolve, type Doc, type Index } from "../../../shared/index.ts";
import { extractLinks } from "../../../shared/vault.ts";
import {
  ESSAY_STAGES, REST_DAYS, diffCounts, draftOf, draftParagraphs, draftWords, essayStageOf, outlineItems, outlineRange, readingRange, restedDays, reverseOutline,
  snapStamp, snapText, splitSentences, unclearQuestions, wordDiff,
} from "../../../shared/essay.ts";
import { todayISO } from "../../../shared/vault.ts";
import { DRILLS, LESSONS, STAGES, essayFormOf, insightChecks, pieceOf, sectionText, stageOf, targetOf } from "../../../shared/writing.ts";
import { drillMeasure, hasOriginal, longWords, type DrillMeasure } from "../../../shared/drills.ts";
import { shortDate } from "../../lib/dates";
import { useNarrow } from "../../lib/narrow";
import { toFix } from "../../../shared/coach.ts";
import { coachKey, feedbackOf, tickPriority } from "../../state/coach";
import { docHref, go } from "../../lib/route";
import { readFile, useVault } from "../../state/store";
import {
  addSource, checkAgainstSources, closeTheBook, comparePassage, deleteSnapshot, essayFrom, hidePassage, nextKernelSet, openLesson, passageOf, removeSource, reorderParagraphs, replaceDraftParagraph, restoreSnapshot, saveSnapshot, setEssayGoal, setEssayStage,
  setEssayTarget, setLessonDone, setStage, snapshotsOf, toggleCheck,
} from "../../state/writing";
import { IconCheck, IconClose, IconMore, IconSpark } from "../Icons";
import { openSheet } from "../../lib/sheets";
import { Menu, Seg } from "../ui";

export function WritingPanel({ d, ix }: { d: Doc; ix: Index }) {
  const kind = pieceOf(d.fm);
  if (kind === "lesson") return <LessonBar d={d} />;
  if (kind === "insight") return <InsightPanel d={d} ix={ix} />;
  if (kind === "essay") return <EssayPanel d={d} ix={ix} />;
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
  useVault(); // the coach's files are .hub files
  const key = d.private ? undefined : coachKey(d.path);
  const fix = key ? toFix(feedbackOf(key)) : [];
  const left = fix.filter((t) => !t.p.fixed).length;
  return (
    <>
    <div className="write-panel-row write-panel-head">
      <button type="button" className="write-fold-btn" aria-expanded={open} onClick={toggle}>
        <span className="chev" aria-hidden="true">›</span>
        <span className="eyebrow">{name}</span>
        {!open && <span className="small muted">{sum}{left ? ` · ${left} to fix` : ""}</span>}
      </button>
      <CoachButton path={d.path} locked={!!d.private} />
    </div>
    {open && key && fix.length > 0 && (
      <div className="write-fix">
        <b className="small">To fix, from the coach</b>
        <ul className="write-checks">
          {fix.map((t) => (
            <li key={`${t.at}:${t.i}`}>
              <button type="button" className="write-check-row" aria-pressed={!!t.p.fixed} onClick={() => tickPriority(key, t.at, t.i)}>
                <span className={`write-tick${t.p.fixed ? " on" : ""}`} aria-hidden="true">{t.p.fixed ? <IconCheck width={12} height={12} /> : null}</span>
                <span className="small"><span className={t.p.fixed ? "muted" : undefined}>{t.p.what}</span> <span className="muted">{t.p.ask}{t.p.check && !t.p.check.fixed && !t.p.fixed ? ` Last time: ${t.p.check.why}` : ""}</span>{t.p.where && <q className="coach-quote" dir="auto">{t.p.where}</q>}</span>
              </button>
            </li>
          ))}
        </ul>
        {left === 0 && <div className="btn-row"><button type="button" className="btn sm primary" onClick={() => openSheet({ kind: "coach", path: d.path })}>Ask whether they're fixed</button></div>}
      </div>
    )}
    </>
  );
}

// ── a drill ─────────────────────────────────────────────────
function DrillPanel({ d, ix }: { d: Doc; ix: Index }) {
  useVault(); // a passage is a .hub file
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
        {kind.id === "franklin" && hasOriginal(d.body) && <button type="button" className="btn ghost sm" aria-pressed={diff} onClick={() => setDiff((x) => !x)}>Mark the differences</button>}
      </div>
      {kind.id === "franklin" && !hasOriginal(d.body) && <Passage d={d} onCompare={() => { comparePassage(d.path); setDiff(() => true); }} />}
      {hard.length > 0 && <p className="small muted">Words an outsider may stumble on: {hard.join(", ")}</p>}
      {kind.id === "summary" && <Sources d={d} ix={ix} sources={Array.isArray(d.fm.sources) ? d.fm.sources.map(String) : []} checked={typeof d.fm.checked === "string" ? d.fm.checked : undefined} />}
      {diff && <FranklinDiff body={d.body} />}
    </>
  );
}

/** Franklin's passage: read it and take notes, put it away, write it, then compare. */
function Passage({ d, onCompare }: { d: Doc; onCompare: () => void }) {
  const text = passageOf(d.fm);
  const pick = () => openSheet({ kind: "passage", path: d.path });
  if (!text) return <div className="btn-row"><button type="button" className="btn sm primary" onClick={pick}>Pick a passage</button><span className="muted small">from your highlights, or paste one</span></div>;
  const hidden = typeof d.fm.hidden === "string" ? d.fm.hidden : undefined;
  if (!hidden) {
    return (
      <>
        <blockquote className="write-passage" dir="auto">{text}</blockquote>
        <p className="muted small">Under Notes on the passage, a hint for each sentence, a few words each. Then put it away.</p>
        <div className="btn-row">
          <button type="button" className="btn sm primary" onClick={() => hidePassage(d.path, true)}>Hide the passage</button>
          <button type="button" className="btn ghost sm" onClick={pick}>Another one</button>
        </div>
      </>
    );
  }
  const mine = drillMeasure("franklin", d.body).text.includes("from memory");
  return (
    <>
      <p className="muted small">Put away {hidden === todayISO() ? "today" : shortDate(hidden)}. Write it again from your notes, tomorrow if you can, then compare.</p>
      <div className="btn-row">
        <button type="button" className="btn sm primary" disabled={!mine} onClick={onCompare}>Compare with the original</button>
        <button type="button" className="btn ghost sm" onClick={() => hidePassage(d.path, false)}>Show it again</button>
      </div>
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

function EssayPanel({ d, ix }: { d: Doc; ix: Index }) {
  useVault(); // snapshots are .hub files: follow every change
  const form = essayFormOf(d.fm);
  const stage = essayStageOf(d.fm);
  const target = targetOf(d.fm);
  const words = draftWords(d.body);
  const goal = typeof d.fm.goal === "string" ? d.fm.goal : "";
  const [editGoal, setEditGoal] = useState(false);
  const [goalText, setGoalText] = useState(goal);
  const [outline, setOutline] = useState(false);
  const [bench, setBench] = useState(false);
  const [compare, setCompare] = useState<string | null>(null);
  const snaps = snapshotsOf(d.fm);
  const info = ESSAY_STAGES.find((s) => s.id === stage)!;
  const [open, toggle] = useFold();
  const head = <PanelHead name={form === "mini" ? "Mini essay" : "Article"} open={open} toggle={toggle} d={d}
    sum={goal || stage !== "question" || words > 0 ? `${info.name} · ${words.toLocaleString("en-GB")} of ${target.toLocaleString("en-GB")} words` : "Write your goal first"} />;
  if (!open) return <div className="write-panel">{head}</div>;
  const from = links(d.fm.from), sources = links(d.fm.sources);
  const [least, most] = readingRange(target);
  return (
    <div className="write-panel">
      {head}
      {from.length > 0 && <p className="small write-from"><span className="muted">Grew from</span> {from.map((l) => <SourceLink key={l} ix={ix} path={d.path} link={l} />)}</p>}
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
        <button type="button" className="btn ghost sm write-goal-set" onClick={() => { setGoalText(""); setEditGoal(true); }}>{stage === "done" ? "Add a goal" : "Write your goal for this piece first"}</button>
      )}
      <div className="write-panel-row">
        <span className="progress write-words-bar" aria-hidden="true"><span style={{ width: `${Math.min(100, (words / target) * 100)}%` }} /></span>
        <span className="small">{words.toLocaleString("en-GB")} of </span>
        <Menu label="Target words" text={<>{target.toLocaleString("en-GB")} words</>} items={TARGETS.map((t) => ({ label: `${t.toLocaleString("en-GB")} words`, checked: t === target, run: () => setEssayTarget(d.path, t) }))} />
      </div>
      <div className="btn-row write-essay-tools">
        <button type="button" className="btn ghost sm" aria-pressed={outline} onClick={() => setOutline((o) => !o)}>Reverse outline</button>
        {words > 0 && <button type="button" className="btn ghost sm" aria-pressed={bench} onClick={() => setBench((b) => !b)}>Sentence workbench</button>}
        {!d.private && <button type="button" className="btn ghost sm" onClick={() => saveSnapshot(d.path)}>Keep a snapshot</button>}
        {snaps.length > 0 && (
          <Menu label="Compare with a snapshot" text={`Compare · ${snaps.length}`} items={snaps.map((x) => ({ label: snapLabel(x.stamp), checked: compare === x.path, run: () => setCompare(x.path) }))} />
        )}
        {form === "mini" && words > 0 && (stage === "revise" || stage === "done") && <button type="button" className="btn ghost sm" onClick={() => { const p = essayFrom(d.path, "article"); if (p) go(docHref(p)); }}>Grow into an article</button>}
      </div>
      {outline && <ReverseOutline d={d} />}
      {bench && <Workbench d={d} onClose={() => setBench(false)} />}
      {compare && <Compare d={d} snap={compare} onClose={() => setCompare(null)} />}
      {form === "article" && <ArticleSteps d={d} target={target} words={words} sources={sources.length} />}
      <Sources d={d} ix={ix} sources={sources} list={form === "article" ? `${sources.length} of ${least}–${most}` : sources.length ? String(sources.length) : ""} />
    </div>
  );
}

// ── an article, Peterson's way ──────────────────────────────
function ArticleSteps({ d, target, words, sources }: { d: Doc; target: number; words: number; sources: number }) {
  const outline = outlineItems(d.body).length;
  const [min, max] = outlineRange(target), [least, most] = readingRange(target);
  const rested = restedDays(d.fm, todayISO());
  const rebuilt = typeof d.fm.rebuilt === "string";
  const drafted = rested != null;
  const steps: { name: string; what: string; ok: boolean; act?: ReactNode }[] = [
    { name: "A question that grips you", what: "the title, as a question you want answered", ok: d.title.trim().length > 0 && !/^new article$/i.test(d.title.trim()) },
    { name: `A reading list: ${sources} of ${least}–${most} sources`, what: "about 5–10 per 1,000 words; your insight notes count", ok: sources >= least },
    { name: `Outline: ${outline} of ${min}–${max} sentences`, what: "one sentence per paragraph to come, in order", ok: outline >= min },
    { name: `A bad draft: ${words.toLocaleString("en-GB")} of ~${Math.round(target * 1.25).toLocaleString("en-GB")} words`, what: "a paragraph per outline sentence, fast, a quarter too long; you'll cut", ok: words >= target,
      act: !drafted && words > 0 ? <button type="button" className="btn ghost sm" onClick={() => setEssayStage(d.path, "revise")}>The draft is done</button> : undefined },
    { name: "Three versions of the sentences that matter", what: "the claim, each paragraph's first and last, any that sound flat", ok: typeof d.fm.versions === "string" },
    { name: rested == null ? `Rest ${REST_DAYS} days` : rested >= REST_DAYS ? `Rested ${rested} days` : `Resting: ${REST_DAYS - rested} more day${REST_DAYS - rested === 1 ? "" : "s"}`,
      what: "come back to it as a reader, not the writer", ok: rested != null && rested >= REST_DAYS },
    { name: "Rebuild from memory", what: "a new outline without looking, then the draft rebuilt from the old one's best parts", ok: rebuilt,
      act: drafted ? <button type="button" className="btn ghost sm" onClick={() => openSheet({ kind: "rebuild", path: d.path })}>{rebuilt ? "Rebuild again" : rested! < REST_DAYS ? "Rebuild anyway" : "Rebuild"}</button> : undefined },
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
        <button type="button" className="btn sm primary" disabled={result === sentences.join(" ")} onClick={() => { if (replaceDraftParagraph(d.path, Math.min(pick, paras.length - 1), para, result)) reset(Math.min(pick + 1, paras.length - 1)); }}>Put it in the draft</button>
        {pick + 1 < paras.length && <button type="button" className="btn ghost sm" onClick={() => reset(pick + 1)}>Next paragraph</button>}
      </div>
    </div>
  );
}

const snapLabel = (stamp: string) => `${shortDate(stamp.slice(0, 10))} ${stamp.slice(11, 16)}`;

/** My lines for a draft's paragraphs, until the app is closed (never written down: the essay may be locked). */
const myLines = new Map<string, { paras: string[]; lines: string[] }>();

/** The reverse outline (lesson 17): each paragraph's first sentence, my own line on what it does, and a new order to put
    the draft in. */
function ReverseOutline({ d }: { d: Doc }) {
  const paras = useMemo(() => draftParagraphs(d.body), [d.body]);
  const firsts = useMemo(() => reverseOutline(draftOf(d.body)), [d.body]);
  const [, bump] = useState(0);
  const [only, setOnly] = useState(false);
  const same = paras.join("\n\n");
  const [moved, setMoved] = useState<{ of: string; order: number[] }>({ of: same, order: paras.map((_, i) => i) });
  const order = moved.of === same ? moved.order : paras.map((_, i) => i);
  // a line stays with its paragraph when that moves, and with its place when only its text changed
  const kept = myLines.get(d.path);
  const lines = paras.map((p, i) => { const at = kept?.paras.indexOf(p) ?? -1; return kept ? (at >= 0 ? kept.lines[at] : kept.paras.length === paras.length ? kept.lines[i] : "") ?? "" : ""; });
  const write = (i: number, text: string) => { myLines.set(d.path, { paras, lines: lines.map((l, k) => (k === i ? text : l)) }); bump((n) => n + 1); };
  const move = (at: number, by: number) => { const o = [...order]; [o[at], o[at + by]] = [o[at + by], o[at]]; setMoved({ of: same, order: o }); };
  if (!paras.length) return <p className="muted small">The reverse outline lists each paragraph's first sentence once there's a draft.</p>;
  const changed = order.some((x, i) => x !== i);
  return (
    <div className="write-outline">
      <p className="muted small">Say in one line what each paragraph does. If you can't, it does two things or none. Then read only your lines: is the claim near the top, does each lead to the next, is the objection there?</p>
      {lines.some((l) => l.trim()) && <button type="button" className="btn ghost sm" aria-pressed={only} onClick={() => setOnly((x) => !x)}>Only my lines</button>}
      <ol className="write-rev">
        {order.map((i, at) => (
          <li key={i}>
            <div className="grow">
              {!only && <span className="small"><span dir="auto">{firsts[i]?.first}</span> <span className={`muted${(firsts[i]?.words ?? 0) > 180 ? " write-long" : ""}`}>· {firsts[i]?.words}</span></span>}
              <input className="text-input" dir="auto" value={lines[i]} aria-label={`What paragraph ${i + 1} does`} placeholder="What it does, in one line" onChange={(e) => write(i, e.target.value)} />
            </div>
            <span className="write-rev-move">
              <button type="button" className="icon-btn subtle" aria-label="Move up" disabled={at === 0} onClick={() => move(at, -1)}>↑</button>
              <button type="button" className="icon-btn subtle" aria-label="Move down" disabled={at === order.length - 1} onClick={() => move(at, 1)}>↓</button>
            </span>
          </li>
        ))}
      </ol>
      {changed && (
        <div className="btn-row">
          <button type="button" className="btn sm primary" onClick={() => { myLines.set(d.path, { paras, lines }); reorderParagraphs(d.path, order); }}>Put the draft in this order</button>
          <button type="button" className="btn ghost sm" onClick={() => setMoved({ of: same, order: paras.map((_, i) => i) })}>Back as it was</button>
        </div>
      )}
    </div>
  );
}

function Compare({ d, snap, onClose }: { d: Doc; snap: string; onClose: () => void }) {
  const before = snapText(readFile(snap) ?? "");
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
      <div className="write-panel-row">
        <Menu label="Start an essay from this note" text="Start a mini essay" start items={[
          ...unclearQuestions(d.body).map((q) => ({ label: q, note: "still unclear", run: () => { const p = essayFrom(d.path, "mini", q); if (p) go(docHref(p)); } })),
          { label: "A question of my own", run: () => { const p = essayFrom(d.path, "mini"); if (p) go(docHref(p)); } },
        ]} />
      </div>
    </div>
  );
}

const links = (v: unknown) => (Array.isArray(v) ? v.map(String) : typeof v === "string" && v ? [v] : []);
const linkName = (l: string) => l.replace(/^\[\[|\]\]$/g, "").split("|")[0];
function SourceLink({ ix, path, link }: { ix: Index; path: string; link: string }) {
  const to = resolve(ix, linkName(link), path);
  return to ? <a href={docHref(to)} dir="auto">{ix.docs.get(to)?.title ?? linkName(link)}</a> : <span dir="auto">{linkName(link)}</span>;
}

/** Closed book first: the sources' names only, until Check against sources opens them. `list`: an essay's reading list
    instead, always open (its count). */
function Sources({ d, ix, sources, checked, list }: { d: Doc; ix: Index; sources: string[]; checked?: string; list?: string }) {
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");
  const names = useMemo(() => [...ix.docs.values()].filter((x) => x.kind === "resource" || x.kind === "note" || x.kind === "person" || x.kind === "chapter")
    .filter((x) => x.path !== d.path && !x.sealed).map((x) => x.title).slice(0, 2000), [ix, d.path]);
  const add = () => { addSource(d.path, text); setText(""); setAdding(false); };
  const name = linkName;
  return (
    <div className="write-sources">
      <div className="write-panel-row">
        <b className="small">{list != null ? `Reading list${list ? ` · ${list}` : ""}` : `Sources${sources.length ? ` · ${sources.length}` : ""}`}</b>
        {list != null ? null : checked ? <span className="muted small">open since {checked}</span> : sources.length ? <span className="muted small">closed book: write from memory first</span> : null}
        <span className="grow" />
        {!adding && <button type="button" className="btn ghost sm" onClick={() => setAdding(true)}>Add</button>}
        {sources.length > 0 && list == null && (checked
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
            return (
              <li key={l} className="chip">
                {checked || list != null ? <SourceLink ix={ix} path={d.path} link={l} /> : <span dir="auto">{name(l)}</span>}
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
