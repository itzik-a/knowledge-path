/* The writing coach's sheet (PLAN.md §41, milestone 165; sheet `{ kind: "coach", path }`, from a writing piece's panel
   and a journal day's Reflect card). Score it yourself first, then ask; nothing goes to Claude without a tap, and a
   locked page never does. The asking is src/state/coach.ts, the prompts shared/coach.ts. */
import { useEffect, useMemo, useRef, useState } from "react";
import { RUBRICS, SCORE_NAMES, modesFor, pickOf, toFix, type CoachKind, type CoachMode, type Round } from "../../../shared/coach.ts";
import { DRILLS, drillName, pieceOf } from "../../../shared/writing.ts";
import { longDate } from "../../lib/dates";
import { modelName, useClaudeKey, useModelFor } from "../../lib/claude";
import { docHref, go } from "../../lib/route";
import { openSheet } from "../../lib/sheets";
import { createDrill } from "../../state/writing";
import { answerPriority, askCoach, coachKey, feedbackOf } from "../../state/coach";
import { useIndex, useVault } from "../../state/store";
import { IconSpark } from "../Icons";
import { Seg, Sheet } from "../ui";

type State = { kind: "idle" } | { kind: "running" } | { kind: "error"; message: string };

export function CoachSheet({ path, onClose }: { path: string; onClose: () => void }) {
  useVault();
  const ix = useIndex();
  const d = ix.docs.get(path);
  const key = useClaudeKey();
  const model = useModelFor("coach");
  const piece = d ? pieceOf(d.fm) : undefined;
  const kind: CoachKind | undefined = d?.kind === "journal" ? "journal" : piece === "insight" || piece === "essay" || piece === "drill" ? piece : undefined;
  const modes = kind ? modesFor(kind) : [];
  const [mode, setMode] = useState<CoachMode>("feedback");
  const [self, setSelf] = useState<Record<string, number>>({});
  const [passage, setPassage] = useState(0);
  const [st, setSt] = useState<State>({ kind: "idle" });
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  const close = () => { abort.current?.abort(); onClose(); };

  const locked = !d || !!d.private || !!d.sealed;
  const fkey = !locked ? coachKey(path) : undefined;
  const file = feedbackOf(fkey);
  const rounds = (file?.rounds ?? []).filter((r) => r.result?.mode === mode).reverse();
  const waiting = mode === "feedback" ? toFix(file).length : 0;
  const title = d ? (d.kind === "journal" ? longDate(d.date ?? "") : d.title) : "";
  const paras = useMemo(() => (d ? d.body.split(/\n\s*\n/).map((p) => p.trim()).filter((p) => p && !/^#{1,6}\s/.test(p) && p.length > 40) : []), [d]);
  const rubric = kind ? RUBRICS[kind] : [];
  const scored = rubric.every((c) => self[c.id]);

  const run = async () => {
    if (!d || !kind || locked) return;
    abort.current?.abort();
    const ac = new AbortController();
    abort.current = ac;
    setSt({ kind: "running" });
    try {
      await askCoach(path, {
        kind, mode, title, text: d.body,
        goal: typeof d.fm.goal === "string" ? d.fm.goal : undefined,
        task: kind === "drill" ? DRILLS.find((x) => x.id === d.fm.drill)?.what : undefined,
        self: mode === "feedback" ? self : undefined,
        passage: mode === "example" ? paras[passage] : undefined,
      }, ac.signal);
      if (!ac.signal.aborted) { setSt({ kind: "idle" }); if (mode === "feedback") setSelf({}); }
    } catch (e) {
      if (!ac.signal.aborted) setSt({ kind: "error", message: (e as Error).message });
    }
  };

  return (
    <Sheet title="Writing coach" onClose={close} wide>
      <div className="form-grid coach">
        <p className="muted small" dir="auto">{title ? <><b>{title}</b> · </> : null}Claude coaches; it never writes your piece.</p>
        {!kind ? <p className="muted small">The coach works on journal days, insight notes, essays and drills.</p>
          : locked ? <p className="muted small">Locked pages never go to Claude.</p>
          : (
            <>
              <Seg<CoachMode> label="What to ask" className="full coach-modes" value={mode} onChange={(m) => { setMode(m); setSt({ kind: "idle" }); }}
                options={modes.map((m) => ({ id: m.id, label: m.name }))} />
              <p className="muted small">{modes.find((m) => m.id === mode)?.what}.</p>
              {mode === "feedback" && (
                <div className="coach-self">
                  <b className="small">First, score it yourself</b>
                  {rubric.map((c) => (
                    <div key={c.id} className="coach-crit">
                      <span className="grow small"><b>{c.name}</b> <span className="muted">· {c.what}</span></span>
                      <div className="seg coach-score" role="group" aria-label={c.name}>
                        {[1, 2, 3, 4].map((n) => <button key={n} type="button" aria-pressed={self[c.id] === n} title={SCORE_NAMES[n]} onClick={() => setSelf((s) => ({ ...s, [c.id]: n }))}>{n}</button>)}
                      </div>
                    </div>
                  ))}
                  <p className="muted small">1 not yet · 2 getting there · 3 good · 4 strong</p>
                  {waiting > 0 && <p className="small">The coach will also say whether the {waiting === 1 ? "thing" : `${waiting} things`} you took on last time {waiting === 1 ? "is" : "are"} fixed. Rewrite first, then ask.</p>}
                </div>
              )}
              {mode === "example" && (
                paras.length ? (
                  <label className="field">
                    <span className="field-label">The passage to rewrite</span>
                    <select className="text-input" value={passage} onChange={(e) => setPassage(Number(e.target.value))}>
                      {paras.map((p, i) => <option key={i} value={i}>{p.slice(0, 80)}{p.length > 80 ? "…" : ""}</option>)}
                    </select>
                  </label>
                ) : <p className="muted small">There's no paragraph long enough to rewrite yet.</p>
              )}
              {!key ? (
                <button type="button" className="btn primary sm" onClick={() => openSheet({ kind: "claudeKey" })}>Add a Claude key for this device</button>
              ) : (
                <div className="btn-row">
                  <button type="button" className="btn primary sm" disabled={st.kind === "running" || (mode === "feedback" && !scored) || (mode === "example" && !paras.length)} onClick={() => void run()}>
                    {mode === "feedback" ? (scored ? "Ask for feedback" : "Score all four first") : mode === "example" ? "Rewrite this one passage" : "Ask"}
                  </button>
                  {st.kind === "running" && <button type="button" className="btn ghost sm" onClick={() => { abort.current?.abort(); setSt({ kind: "idle" }); }}>Stop</button>}
                  <span className="muted small">{modelName(model)} from this device</span>
                </div>
              )}
              {st.kind === "running" && <p className="muted small" role="status"><IconSpark className="spin-slow" /> The coach is reading…</p>}
              {st.kind === "error" && <p className="form-error" role="alert">{st.message}</p>}
              {rounds.map((r, i) => (
                <details key={`${r.at} ${r.result?.mode}`} className="coach-round" open={i === 0}>
                  <summary className="small muted">{r.at.slice(0, 16).replace("T", " ")}{r.model ? ` · ${modelName(r.model)}` : ""}</summary>
                  <RoundView r={r} kind={kind} fkey={fkey!} latest={i === 0} title={title} onClose={close} />
                </details>
              ))}
            </>
          )}
      </div>
    </Sheet>
  );
}

function RoundView({ r, kind, fkey, latest, title, onClose }: { r: Round; kind: CoachKind; fkey: string; latest: boolean; title: string; onClose: () => void }) {
  const res = r.result;
  if (!res) return null;
  if (res.mode === "feedback") {
    const f = res.out;
    const pick = latest ? pickOf(kind, title, r) : undefined;
    return (
      <div className="coach-out">
        <table className="coach-table">
          <thead><tr><th /><th>You</th><th>Coach</th></tr></thead>
          <tbody>
            {RUBRICS[kind].map((c) => {
              const s = f.scores.find((x) => x.id === c.id);
              const mine = r.self?.[c.id];
              return (
                <tr key={c.id}>
                  <th scope="row" className="small">{c.name}</th>
                  <td>{mine ?? "–"}</td>
                  <td>{s?.score ?? "–"}{mine && s && mine !== s.score ? <span className="muted small"> ({mine > s.score ? "you're higher" : "you're lower"})</span> : null}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <ul className="coach-whys small">{f.scores.map((s) => <li key={s.id}><b>{RUBRICS[kind].find((c) => c.id === s.id)?.name}:</b> {s.why}</li>)}</ul>
        {!!f.earlier?.length && (
          <>
            <b className="small">From last time</b>
            <ul className="coach-whys small">{f.earlier.map((e, i) => <li key={i}><b>{e.fixed ? "Fixed" : "Not yet"}:</b> {e.what} <span className="muted">{e.why}</span></li>)}</ul>
          </>
        )}
        {f.strength && <p className="small"><b>Strength:</b> {f.strength}</p>}
        {f.priorities.length > 0 && <b className="small">To work on</b>}
        <ol className="coach-prios">
          {f.priorities.map((p, i) => (
            <li key={i} className={p.answer ? `p-${p.answer}` : undefined}>
              {p.where && <q className="coach-quote" dir="auto">{p.where}</q>}
              <p className="small"><b>{p.what}</b> {p.why}</p>
              <p className="small muted">Ask yourself: {p.ask}</p>
              <div className="btn-row">
                <button type="button" className="btn ghost sm" aria-pressed={p.answer === "accept"} onClick={() => answerPriority(fkey, r.at, i, "accept")}>{p.answer === "accept" ? "Accepted" : "Accept"}</button>
                <button type="button" className="btn ghost sm" aria-pressed={p.answer === "decline"} onClick={() => answerPriority(fkey, r.at, i, "decline")}>{p.answer === "decline" ? "Declined" : "Decline"}</button>
              </div>
            </li>
          ))}
        </ol>
        {latest && f.priorities.some((p) => p.answer === "accept") && <p className="muted small">What you accept is a checklist on the piece. Rewrite, tick each off, then ask again.</p>}
        {pick && (
          <div className="write-panel-row">
            <span className="grow small"><b>Weakest: {pick.criterion}, {pick.score} of 4.</b> <span className="muted">The drill for it: {drillName(pick.drill)}.</span></span>
            <button type="button" className="btn ghost sm" onClick={() => { const to = createDrill(pick.drill); onClose(); go(docHref(to)); }}>Start the drill</button>
          </div>
        )}
      </div>
    );
  }
  if (res.mode === "reader") {
    const o = res.out;
    return (
      <div className="coach-out small">
        <p><b>What I understood:</b> {o.understood}</p>
        {o.lost.length > 0 && <><b>Where I got lost</b><ul>{o.lost.map((l, i) => <li key={i}><q className="coach-quote" dir="auto">{l.where}</q> {l.missing}</li>)}</ul></>}
        {o.expected && <p><b>What I expected next:</b> {o.expected}</p>}
      </div>
    );
  }
  if (res.mode === "dig") {
    const o = res.out;
    return (
      <div className="coach-out small">
        {o.rest && <p className="muted">This may still be raw: it's fine to rest it a day or two before digging.</p>}
        <ol>{o.questions.map((q, i) => <li key={i}>{q.where && <q className="coach-quote" dir="auto">{q.where}</q>} {q.question}</li>)}</ol>
      </div>
    );
  }
  if (res.mode === "counter") {
    const o = res.out;
    return (
      <div className="coach-out small">
        <p><b>The claim:</b> {o.claim}</p>
        <ol>{o.objections.map((x, i) => <li key={i}><b>{x.point}</b> {x.reason}</li>)}</ol>
        <p><b>What would settle it:</b> {o.settle}</p>
      </div>
    );
  }
  const o = res.out;
  return (
    <div className="coach-out small">
      <blockquote className="coach-example" dir="auto">{o.rewrite}</blockquote>
      <b>The moves</b>
      <ul>{o.changes.map((c, i) => <li key={i}>{c}</li>)}</ul>
      <p className="muted">An example to compare with yours, not to paste in.</p>
    </div>
  );
}
