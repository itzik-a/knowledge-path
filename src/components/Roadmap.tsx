/* Roadmaps (PLAN.md §9, milestone 29): the questions (sheet `{ kind: "roadmap", topic }`), the Roadmap tab of a topic's
   Explore card (Claude at work, the draft to review, Make the roadmap), the topic page's "where I am" card, and the
   next-step rows Home's In progress card shows. Claude is asked from this device with its own key (src/state/roadmap.ts). */
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { Doc, Index, Topic } from "../../shared/index.ts";
import { itemsIn, resolve } from "../../shared/index.ts";
import { DEFAULT_PREFS, DEPTHS, FORMATS, HOURS, LANGS, allKeys, findInLibrary, stepKey, type DraftStep, type Format, type RoadmapDraft, type RoadmapPrefs } from "../../shared/roadmap.ts";
import { roadmapState, type Step } from "../../shared/vault.ts";
import { ago } from "../lib/dates";
import { modelName, useClaudeKey, useModelFor } from "../lib/claude";
import { docHref } from "../lib/route";
import { openSheet } from "../lib/sheets";
import { stopJob, useJob, wordsSoFar } from "../state/claudeJobs";
import { askRoadmap, discardDraft, makeTheRoadmap, readRoadmap, roadmapJob, tickPathStep, useRoadmap } from "../state/roadmap";
import { useIndex } from "../state/store";
import { PathRow, TYPE_ICON } from "./bits";
import { LineIcon } from "./LineIcons";
import { IconExternal, IconPath, IconSpark } from "./Icons";
import { Field, Seg, Sheet, closeSheet } from "./ui";

const money = (usd: number) => `$${usd < 0.01 ? usd.toFixed(3) : usd.toFixed(2)}`;

// ── the questions ─────────────────────────────────────────────

export function RoadmapSheet({ topic, onClose }: { topic: string; onClose: () => void }) {
  const box = useRef<HTMLFormElement>(null);
  const ix = useIndex();
  const t = ix.topics.get(topic);
  const key = useClaudeKey();
  const model = useModelFor("roadmap");
  const [p, setP] = useState<RoadmapPrefs>(() => readRoadmap(topic).prefs ?? DEFAULT_PREFS);
  const set = (x: Partial<RoadmapPrefs>) => setP((o) => ({ ...o, ...x }));
  const toggleFormat = (f: Format) => set({ formats: p.formats.includes(f) ? p.formats.filter((x) => x !== f) : FORMATS.map((x) => x.id).filter((x) => x === f || p.formats.includes(x)) });

  function send(e: FormEvent) {
    e.preventDefault();
    if (!p.formats.length) return;
    if (askRoadmap(topic, { ...p, why: p.why.trim(), know: p.know.trim() })) closeSheet(box.current);
  }

  if (!t) return <Sheet title="Make a roadmap" onClose={onClose}><p className="muted">This topic isn't here any more.</p></Sheet>;
  return (
    <Sheet title={`A roadmap for ${t.name}`} onClose={onClose}>
      <form ref={box} className="form-grid roadmap-ask" data-unsaved="ask" onSubmit={send}>
        <p className="muted small">A few questions, so the route fits you. The answers are kept for {t.name}.</p>
        <Field label="Why this topic?" hint="Optional: what you hope to get from it.">
          <textarea className="text-input" dir="auto" rows={2} value={p.why} onChange={(e) => set({ why: e.target.value })} placeholder="e.g. to read the Stoics with more than quotes" />
        </Field>
        <div className="field">
          <span className="field-label">How deep</span>
          <Seg<string> label="How deep" value={p.depth} onChange={(v) => set({ depth: v as RoadmapPrefs["depth"] })} options={DEPTHS.map((d) => ({ id: d.id, label: d.label }))} />
          <span className="muted small">{DEPTHS.find((d) => d.id === p.depth)!.hint}</span>
        </div>
        <Field label="What you know already" hint="Optional: what you've read or studied, so it isn't repeated.">
          <textarea className="text-input" dir="auto" rows={2} value={p.know} onChange={(e) => set({ know: e.target.value })} placeholder="e.g. read Meditations years ago, nothing else" />
        </Field>
        <div className="field">
          <span className="field-label">Time a week</span>
          <Seg<number> label="Hours a week" value={HOURS.includes(p.hours) ? p.hours : HOURS[1]} onChange={(v) => set({ hours: v })} options={HOURS.map((h, i) => ({ id: h, label: `${h}${i === HOURS.length - 1 ? "+" : ""} h` }))} />
        </div>
        <div className="field">
          <span className="field-label" id="rm-formats">Formats</span>
          <div className="chips" role="group" aria-labelledby="rm-formats">
            {FORMATS.map((f) => <button key={f.id} type="button" className="chip" aria-pressed={p.formats.includes(f.id)} onClick={() => toggleFormat(f.id)}>{f.label}</button>)}
          </div>
          {!p.formats.length && <span className="form-error small">Pick at least one.</span>}
        </div>
        <div className="field">
          <span className="field-label">Language</span>
          <Seg<string> label="Language" value={p.lang} onChange={(v) => set({ lang: v as RoadmapPrefs["lang"] })} options={LANGS.map((l) => ({ id: l.id, label: l.label }))} />
        </div>
        {key ? (
          <>
            <button type="submit" className="btn primary" disabled={!p.formats.length}><IconSpark /> Make a draft</button>
            <p className="muted small">{modelName(model)} plans it from this device, with its own key, and searches the web so every title is real: a few minutes, about {model.includes("haiku") ? "$0.05–0.15" : model.includes("sonnet") ? "$0.20–0.60" : "$0.30–1"}. You review the draft before anything is saved.</p>
          </>
        ) : (
          <>
            <p className="muted small">Roadmaps ask Claude from this device, with its own key.</p>
            <button type="button" className="btn primary" onClick={() => openSheet({ kind: "claudeKey" })}>Add a Claude key for this device</button>
          </>
        )}
      </form>
    </Sheet>
  );
}

// ── the Roadmap tab in Explore ────────────────────────────────

/** The topic's roadmaps: directly in it or a subtopic. */
const roadmapsIn = (ix: Index, id: string) => itemsIn(ix, id).filter((d) => d.kind === "path" && roadmapState(d.body).stages.length > 0);

export function RoadmapTab({ t, ix }: { t: Topic; ix: Index }) {
  const f = useRoadmap(t.id);
  const job = useJob(roadmapJob(t.id));
  const key = useClaudeKey();
  const ask = () => openSheet({ kind: "roadmap", topic: t.id });
  const mine = useMemo(() => roadmapsIn(ix, t.id), [ix, t.id]);

  if (job?.error) {
    return (
      <div className="explore-held">
        <p className="small" dir="auto">Claude couldn't make the roadmap: {job.error}</p>
        <div className="btn-row">
          <button type="button" className="btn primary sm" onClick={() => { if (f.prefs) askRoadmap(t.id, f.prefs); else ask(); }}><IconSpark /> Try again</button>
          <button type="button" className="btn ghost sm" onClick={() => stopJob(job.key)}>Dismiss</button>
        </div>
      </div>
    );
  }
  if (job) {
    return (
      <p className="muted small explore-wait" role="status"><span className="dot busy" /><span>
        Claude is planning a roadmap for {t.name}{job.note ? <>: <span dir="auto">{job.note}</span></> : job.chars ? ` (${wordsSoFar(job.chars)})` : ""}. It takes a few minutes; keep the app open. <button type="button" className="text-btn" onClick={() => stopJob(job.key)}>Stop</button>
      </span></p>
    );
  }
  if (f.draft) return <DraftReview key={f.draft.at} topic={t.id} draft={f.draft} ix={ix} onAgain={ask} />;
  return (
    <div className="roadmap-tab">
      {mine.length > 0 && <ul className="item-list">{mine.map((d) => <PathRow key={d.path} d={d} ix={ix} showTopics={false} />)}</ul>}
      <p className="muted small">{mine.length ? "Another route, or a fresh one?" : `A route through ${t.name} in stages: what to read, watch and do, in order, using what you've already saved.`} Claude asks a few questions first, and you choose what to keep.</p>
      {key
        ? <button type="button" className="btn primary sm" onClick={ask}><IconPath /> Make a roadmap…</button>
        : <p className="muted small">It asks Claude from this device, with its own key. <button type="button" className="text-btn" onClick={() => openSheet({ kind: "claudeKey" })}>Add a Claude key</button> first.</p>}
    </div>
  );
}

function DraftReview({ topic, draft, ix, onAgain }: { topic: string; draft: RoadmapDraft; ix: Index; onAgain: () => void }) {
  const [keep, setKeep] = useState(() => new Set(allKeys(draft)));
  const flip = (k: string) => setKeep((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const flipStage = (i: number, on: boolean) => setKeep((s) => {
    const n = new Set(s);
    draft.stages[i].steps.forEach((_, k) => { if (on) n.add(stepKey(i, k)); else n.delete(stepKey(i, k)); });
    return n;
  });
  const meta = [modelName(draft.model), draft.searches ? `${draft.searches} ${draft.searches === 1 ? "search" : "searches"}` : "", draft.usd != null ? money(draft.usd) : "", ago(Date.parse(draft.at))].filter(Boolean).join(" · ");
  return (
    <div className="roadmap-draft">
      <div className="roadmap-draft-head">
        <span className="eyebrow">Draft · untick what you don't want</span>
        <h3 className="display" dir="auto">{draft.title}</h3>
        {draft.description && <p className="muted" dir="auto">{draft.description}</p>}
        {draft.intro && <p dir="auto">{draft.intro}</p>}
      </div>
      <div className="stages">
        {draft.stages.map((st, i) => {
          const n = st.steps.filter((_, k) => keep.has(stepKey(i, k))).length;
          return (
            <section key={i} className={`stage${n ? "" : " off"}`}>
              <div className="stage-head">
                <label className="stage-pick">
                  <StageBox on={n === st.steps.length} some={n > 0 && n < st.steps.length} onChange={(on) => flipStage(i, on)} label={`Keep stage ${i + 1}`} />
                  <h4 dir="auto">Stage {i + 1} · {st.name}</h4>
                </label>
                {st.weeks ? <span className="muted small stage-count">≈{st.weeks} {st.weeks === 1 ? "week" : "weeks"}</span> : null}
              </div>
              {st.goal && <p className="muted small" dir="auto">Goal: {st.goal}</p>}
              <ul className="draft-steps">
                {st.steps.map((s, k) => <DraftStepRow key={k} s={s} ix={ix} on={keep.has(stepKey(i, k))} onFlip={() => flip(stepKey(i, k))} />)}
              </ul>
            </section>
          );
        })}
      </div>
      <div className="btn-row">
        <button type="button" className="btn primary" disabled={!keep.size} onClick={() => makeTheRoadmap(topic, keep)}><IconPath /> Make the roadmap</button>
        <button type="button" className="btn ghost" onClick={onAgain}>Ask again</button>
        <button type="button" className="btn ghost" onClick={() => discardDraft(topic)}>Throw away</button>
      </div>
      <p className="muted small">By {meta}. Titles were checked on the web; ↗ opens the page Claude found.</p>
    </div>
  );
}

function StageBox({ on, some, onChange, label }: { on: boolean; some: boolean; onChange: (on: boolean) => void; label: string }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (ref.current) ref.current.indeterminate = some; }, [some]);
  return <span className="step-check"><input ref={ref} type="checkbox" className="task-box" checked={on} onChange={() => onChange(!on)} aria-label={label} /></span>;
}

function DraftStepRow({ s, ix, on, onFlip }: { s: DraftStep; ix: Index; on: boolean; onFlip: () => void }) {
  const have = s.kind !== "task" ? findInLibrary(ix, s.title) : undefined;
  const hd = have ? ix.docs.get(have) : undefined;
  const type = hd?.resource?.type ?? s.type;
  const meta = s.kind === "task" ? "A task"
    : [hd ? "In your library" : "New", hd?.resource?.author ?? s.author, hd?.resource && hd.resource.status !== "saved" ? hd.resource.status.replace("-", " ") : ""].filter(Boolean).join(" · ");
  return (
    <li className={on ? undefined : "off"}>
      <label className="step-check"><input type="checkbox" className="task-box" checked={on} onChange={onFlip} aria-label={`Keep: ${s.title}`} /></label>
      <span className="item-main">
        <span className="item-title" dir="auto">{s.kind === "task" ? <LineIcon name="pen" size={15} className="inline-glyph" /> : type ? <LineIcon name={TYPE_ICON[type]} size={15} className="inline-glyph" /> : null}{hd?.title ?? s.title}</span>
        <span className="item-meta" dir="auto">{meta}{s.url && !hd ? ` · ${hostOf(s.url)}` : ""}</span>
        {s.what && <span className="small" dir="auto">{s.what}</span>}
        {s.about && !hd && <span className="muted small" dir="auto">{s.about}</span>}
      </span>
      {s.url && !hd && <a className="icon-btn subtle" href={s.url} target="_blank" rel="noopener noreferrer" aria-label={`Open the page Claude found for ${s.title}`} title={hostOf(s.url)}><IconExternal /></a>}
    </li>
  );
}

const hostOf = (url: string) => url.replace(/^https?:\/\/(www\.)?/, "").split("/")[0];

// ── where I am ────────────────────────────────────────────────

/** A step's link and its text after the link. */
function stepParts(ix: Index, d: Doc, s: Step) {
  const target = s.link ? resolve(ix, s.link, d.path) : undefined;
  const td = target ? ix.docs.get(target) : undefined;
  const rest = s.text.replace(/\[\[[^\]]+\]\]:?\s*/, "").trim();
  return { td, label: td?.title ?? s.link ?? s.text, rest: s.link ? rest : "" };
}

/** The topic page: each roadmap under way (not finished) with its current stage and next step, ticked here too. */
export function RoadmapNow({ t, ix }: { t: Topic; ix: Index }) {
  const live = useMemo(() => roadmapsIn(ix, t.id).map((d) => ({ d, r: roadmapState(d.body) })).filter(({ r }) => r.next), [ix, t.id]);
  if (!live.length) return null;
  return (
    <section className="card roadmap-now" aria-label="Roadmaps">
      {live.map(({ d, r }) => {
        const st = r.stages[r.cur];
        const left = st.steps.filter((s) => !s.done).length;
        const { td, label, rest } = stepParts(ix, d, r.next!);
        return (
          <div key={d.path} className="roadmap-now-row">
            <div className="row-between">
              <a className="roadmap-now-title" href={docHref(d.path)} dir="auto"><IconPath /> {d.title}</a>
              <span className="muted small">{r.done} of {r.total}</span>
            </div>
            <span className="muted small" dir="auto">Now: {st.title || `Stage ${r.cur + 1}`}{left > 1 ? ` · ${left} steps left in it` : " · the last step in it"}</span>
            <div className="roadmap-next">
              <label className="step-check"><input type="checkbox" className="task-box" checked={false} onChange={() => tickPathStep(d.path, r.next!.line)} aria-label={`Done: ${label}`} /></label>
              <span className="step-main">
                {td ? <a href={docHref(td.path)} className="step-link" dir="auto">{td.resource && <LineIcon name={TYPE_ICON[td.resource.type]} size={15} className="inline-glyph" />}{td.title}</a> : <span dir="auto">{label}</span>}
                {rest && <span className="muted small" dir="auto"> {rest}</span>}
              </span>
            </div>
          </div>
        );
      })}
    </section>
  );
}

/** Roadmaps under way (a step done, not finished), for Home's In progress card, the latest touched first. */
export const roadmapsUnderWay = (ix: Index) => [...ix.docs.values()]
  .filter((d) => d.kind === "path" && !d.sealed)
  .map((d) => ({ d, r: roadmapState(d.body) }))
  .filter(({ r }) => r.stages.length && r.done > 0 && r.next)
  .sort((a, b) => b.d.mtime - a.d.mtime);

/** A roadmap in Home's In progress card: its title and the next step. */
export function RoadmapNextRow({ d, ix }: { d: Doc; ix: Index }) {
  const r = roadmapState(d.body);
  if (!r.next) return null;
  const { label } = stepParts(ix, d, r.next);
  return (
    <li>
      <a className="item-row" href={docHref(d.path)}>
        <span className="thumb glyph" aria-hidden="true"><LineIcon name="compass" /></span>
        <span className="item-main">
          <span className="item-title" dir="auto">{d.title}</span>
          <span className="item-meta" dir="auto">Next: {label}</span>
          <span className="muted small" dir="auto">{r.stages[r.cur].title || `Stage ${r.cur + 1}`} · {r.done} of {r.total}</span>
        </span>
      </a>
    </li>
  );
}
