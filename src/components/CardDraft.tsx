/* Make flashcards with Claude (PLAN.md §16, milestone 65; sheet `{ kind: "makeCards", path, stage? }`): Claude drafts
   5–15 cards from the page (a study path: one stage, picked here), each ticked and editable; Add puts the ticked ones
   in the page's `## Cards` section, where #review finds them. From this device with its own key only. */
import { useEffect, useMemo, useRef, useState } from "react";
import { cardSource } from "../../shared/cardmaker.ts";
import { parseCardLine } from "../../shared/cards.ts";
import { currentStage, parseStages } from "../../shared/vault.ts";
import { modelName, useClaudeKey } from "../lib/claude";
import { openSheet } from "../lib/sheets";
import { addCardsToPage } from "../state/cards";
import { draftCards, type Drafted } from "../state/makecards";
import { readFile, useIndex } from "../state/store";
import { IconSpark } from "./Icons";
import { Sheet, Switch, closeSheet } from "./ui";

const money = (usd: number) => `$${usd < 0.01 ? usd.toFixed(4) : usd.toFixed(2)}`;

interface Row extends Drafted { on: boolean; q?: string; a?: string; cloze?: string }
type State =
  | { kind: "idle" }
  | { kind: "running" }
  | { kind: "done"; usd: number; model: string }
  | { kind: "error"; message: string };

const rowOf = (c: Drafted): Row => { const p = parseCardLine(c.line); return { ...c, on: true, q: p?.q, a: p?.a, cloze: p?.cloze }; };
const lineOf = (r: Row) => (r.cloze != null ? r.cloze.replace(/\s+/g, " ").trim() : `${(r.q ?? "").replace(/\s+/g, " ").trim()}::${(r.a ?? "").replace(/\s+/g, " ").trim()}`);
const whole = (r: Row) => (r.cloze != null ? /==[^=]+==/.test(r.cloze) : !!r.q?.trim() && !!r.a?.trim());

export function CardDraftSheet({ path, stage: startStage, onClose }: { path: string; stage?: number; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const ix = useIndex();
  const key = useClaudeKey();
  const d = ix.docs.get(path);
  const stages = useMemo(() => (d?.kind === "path" ? parseStages(d.body).stages : []), [d]);
  const [stage, setStage] = useState(() => startStage ?? (stages.length ? currentStage(stages) : -1));
  const [harder, setHarder] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [st, setSt] = useState<State>({ kind: "idle" });
  const abort = useRef<AbortController | null>(null);
  const src = useMemo(() => (d ? cardSource(ix, d, readFile, stages.length ? stage : undefined) : null), [ix, d, stage, stages.length]);

  const run = async () => {
    if (!key || !src) return;
    abort.current?.abort();
    const ac = new AbortController();
    abort.current = ac;
    setSt({ kind: "running" });
    setRows([]);
    try {
      const r = await draftCards(src, harder, ac.signal);
      if (ac.signal.aborted) return;
      setRows(r.cards.map(rowOf));
      setSt({ kind: "done", usd: r.usd, model: r.model });
    } catch (e) {
      if (!ac.signal.aborted) setSt({ kind: "error", message: (e as Error).message });
    }
  };
  // a page (not a path, where the stage is picked first) starts at once
  useEffect(() => { if (key && src && !stages.length && st.kind === "idle") void run(); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => abort.current?.abort(), []);
  const close = () => { abort.current?.abort(); onClose(); };

  const set = (i: number, p: Partial<Row>) => setRows((rs) => rs.map((r, k) => (k === i ? { ...r, ...p } : r)));
  const keep = rows.filter((r) => r.on && whole(r));
  const add = () => {
    if (!keep.length) return;
    addCardsToPage(path, keep.map(lineOf));
    closeSheet(box.current);
  };

  return (
    <Sheet title="Make flashcards" onClose={close}>
      <div ref={box} className="form-grid card-draft" data-unsaved="save" data-dirty={rows.some((r) => r.on)}>
        <p className="muted small" dir="auto">From <b>{d?.title ?? path}</b>{src?.have.length ? ` · it has ${src.have.length} ${src.have.length === 1 ? "card" : "cards"} already` : ""}</p>
        {!key ? (
          <div className="explain-idle">
            <p className="muted small">Claude writes the cards from this device, with its own Claude key: the page's text goes straight to Anthropic.</p>
            <button type="button" className="btn primary sm" onClick={() => openSheet({ kind: "claudeKey" })}>Add a Claude key for this device</button>
          </div>
        ) : !src ? (
          <p className="muted small">{d?.private ? "Locked notes aren't sent to Claude." : "There's nothing here to make cards from yet."}</p>
        ) : (
          <>
            {stages.length > 0 && (
              <label className="field" data-value="">
                <span className="field-label">Stage</span>
                <select className="text-input" value={stage} onChange={(e) => { setStage(Number(e.target.value)); setSt({ kind: "idle" }); setRows([]); }}>
                  {stages.map((s, i) => <option key={i} value={i}>{s.title || "Before the first stage"}</option>)}
                </select>
              </label>
            )}
            <div className="card-draft-opts" data-value="">
              <label className="switch-row small"><Switch on={harder} onChange={setHarder} label="Harder questions" /> Harder questions <span className="muted">(Opus)</span></label>
              <button type="button" className="btn sm" onClick={() => void run()} disabled={st.kind === "running"}>{st.kind === "idle" ? "Make cards" : "Make others"}</button>
            </div>
          </>
        )}
        {st.kind === "running" && <p className="muted small" role="status"><IconSpark className="spin-slow" /> Claude is writing cards…</p>}
        {st.kind === "error" && <p className="form-error" role="alert">{st.message}</p>}
        {st.kind === "done" && !rows.length && <p className="muted small">Claude found nothing new worth a card here.</p>}
        {rows.length > 0 && (
          <ul className="draft-cards">
            {rows.map((r, i) => (
              <li key={i} className={r.on ? undefined : "off"}>
                <input type="checkbox" checked={r.on} onChange={(e) => set(i, { on: e.target.checked })} aria-label={`Keep card ${i + 1}`} />
                <div className="draft-card-body">
                  {r.cloze != null ? (
                    <textarea className="text-input" dir="auto" rows={2} value={r.cloze} onChange={(e) => set(i, { cloze: e.target.value })} aria-label="Cloze: the ==marked== words are hidden" />
                  ) : (
                    <>
                      <input className="text-input" dir="auto" value={r.q ?? ""} onChange={(e) => set(i, { q: e.target.value })} aria-label="Question" />
                      <input className="text-input draft-answer" dir="auto" value={r.a ?? ""} onChange={(e) => set(i, { a: e.target.value })} aria-label="Answer" />
                    </>
                  )}
                  {r.from && <span className="muted small clamp2" dir="auto">“{r.from}”</span>}
                </div>
              </li>
            ))}
          </ul>
        )}
        {st.kind === "done" && (
          <>
            {rows.length > 0 && (
              <div className="btn-row">
                <button type="button" className="btn primary sm" data-save disabled={!keep.length} onClick={add}>Add {keep.length} {keep.length === 1 ? "card" : "cards"} to the page</button>
              </div>
            )}
            <p className="muted small">{modelName(st.model)} from this device · {money(st.usd)} · Cloze words are marked ==like this==.</p>
          </>
        )}
      </div>
    </Sheet>
  );
}
