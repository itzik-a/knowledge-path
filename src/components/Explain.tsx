/* Explain a selected passage (PLAN.md §16, milestone 60): the sheet (Explain / Define / Context / my own question;
   nothing is asked until one is picked), the answer streamed from this device with its own Claude key (no key here: the sheet offers to add one; nothing goes
   through the vault); Keep puts it in the page's notes, Highlight with it keeps the passage with the answer as its
   comment. */
import { useEffect, useRef, useState } from "react";
import { EXPLAIN_MODES, type ExplainInput, type ExplainMode } from "../../shared/explain.ts";
import { modelName, useClaudeKey } from "../lib/claude";
import { openSheet } from "../lib/sheets";
import { explainHere, highlightWithExplanation, keepExplanation } from "../state/explain";
import { IconQuote, IconSpark } from "./Icons";
import { Markdown } from "./Markdown";
import { Sheet, closeSheet } from "./ui";

/** The paragraphs around a selection (the one it's in, and one either side), for Claude's context. */
export function aroundOf(s: Selection, max = 2400): string {
  const node = s.anchorNode instanceof Element ? s.anchorNode : s.anchorNode?.parentElement;
  // in the editor a paragraph is a line: the lines around it, up to a blank one each way
  const cm = node?.closest<HTMLElement>(".cm-line");
  if (cm) {
    const lines = [cm.innerText];
    for (let x = cm.previousElementSibling as HTMLElement | null; x?.classList.contains("cm-line") && x.innerText.trim(); x = x.previousElementSibling as HTMLElement | null) lines.unshift(x.innerText);
    for (let x = cm.nextElementSibling as HTMLElement | null; x?.classList.contains("cm-line") && x.innerText.trim(); x = x.nextElementSibling as HTMLElement | null) lines.push(x.innerText);
    const text = lines.join("\n").trim();
    return text.length > max ? text.slice(0, max) + "…" : text;
  }
  const el = node?.closest<HTMLElement>("p, li, blockquote, h1, h2, h3, h4, td, .textLayer, [data-page]");
  if (!el) return "";
  const parts = [el.previousElementSibling, el, el.nextElementSibling].map((x) => (x as HTMLElement | null)?.innerText?.trim() ?? "").filter(Boolean);
  const text = parts.join("\n\n");
  return text.length > max ? text.slice(0, max) + "…" : text;
}

export interface ExplainTarget {
  /** the page the passage is on (where Keep writes) */
  path: string;
  /** its title, for Claude */
  title: string;
  quote: string;
  around?: string;
  /** offer "Highlight with this" (saved links and PDFs) */
  highlight?: boolean;
}

type State =
  | { kind: "idle" }
  | { kind: "running"; text: string }
  | { kind: "done"; answer: string; usd: number; model: string }
  | { kind: "error"; message: string };

const money = (usd: number) => `$${usd < 0.01 ? usd.toFixed(4) : usd.toFixed(2)}`;

export function ExplainSheet({ target, onClose }: { target: ExplainTarget; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const key = useClaudeKey();
  const [mode, setMode] = useState<ExplainMode | null>(null);
  const [question, setQuestion] = useState("");
  const [st, setSt] = useState<State>({ kind: "idle" });
  const [asked, setAsked] = useState<ExplainInput | null>(null);
  const abort = useRef<AbortController | null>(null);

  const run = async (m: ExplainMode, q = question) => {
    if (!key) return; // only from this device, with its own key
    if (m === "ask" && !q.trim()) return;
    const x: ExplainInput = { title: target.title, quote: target.quote, around: target.around, mode: m, question: m === "ask" ? q : undefined };
    abort.current?.abort();
    setAsked(x);
    const ac = new AbortController();
    abort.current = ac;
    setSt({ kind: "running", text: "" });
    try {
      const r = await explainHere(target.path, x, (text) => { if (!ac.signal.aborted) setSt({ kind: "running", text }); }, ac.signal);
      if (!ac.signal.aborted) setSt({ kind: "done", answer: r.answer, usd: r.usd, model: r.model });
    } catch (e) {
      if (!ac.signal.aborted) setSt({ kind: "error", message: (e as Error).message });
    }
  };

  useEffect(() => () => abort.current?.abort(), []);
  const close = () => { abort.current?.abort(); onClose(); };

  const pick = (m: ExplainMode) => { setMode(m); if (m !== "ask") void run(m); };
  const answer = st.kind === "done" ? st.answer : st.kind === "running" ? st.text : "";

  return (
    <Sheet title="Claude" onClose={close}>
      <div ref={box} className="form-grid explain">
        <blockquote className="explain-quote" dir="auto">{target.quote.length > 400 ? target.quote.slice(0, 398) + "…" : target.quote}</blockquote>
        {!key ? (
          <div className="explain-idle">
            <p className="muted small">Claude is asked from this device, with its own Claude key: only the passage and the text around it go, straight to Anthropic.</p>
            <button type="button" className="btn primary sm" onClick={() => openSheet({ kind: "claudeKey" })}>Add a Claude key for this device</button>
          </div>
        ) : (
          <>
            <div className="seg wrap explain-modes" role="group" aria-label="What to ask">
              {EXPLAIN_MODES.map((m) => (
                <button key={m.id} type="button" aria-pressed={mode === m.id} className={mode === m.id ? "on" : undefined} onClick={() => pick(m.id)} disabled={st.kind === "running" && mode === m.id}>{m.label}</button>
              ))}
            </div>
            {!mode && <p className="muted small">Pick what to ask Claude about this passage.</p>}
            {mode === "ask" && (
              <form className="explain-ask" data-unsaved="ask" onSubmit={(e) => { e.preventDefault(); void run("ask"); }}>
                <input className="text-input" dir="auto" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Your question about this passage" data-autofocus aria-label="Your question" />
                <button type="submit" className="btn primary sm" disabled={!question.trim() || st.kind === "running"}>Ask</button>
              </form>
            )}
          </>
        )}
        {st.kind === "running" && !st.text && <p className="muted small" role="status"><IconSpark className="spin-slow" /> Asking Claude…</p>}
        {st.kind === "error" && <p className="form-error" role="alert">{st.message}</p>}
        {answer && <div className="explain-answer" aria-live="polite"><Markdown body={answer} answer /></div>}
        {st.kind === "done" && asked && (
          <>
            <div className="btn-row">
              <button type="button" className="btn primary sm" onClick={() => { keepExplanation(target.path, asked, st.answer); closeSheet(box.current); }}>Keep in notes</button>
              {target.highlight && <button type="button" className="btn sm" onClick={() => { highlightWithExplanation(target.path, target.quote, st.answer); closeSheet(box.current); }}><IconQuote /> Highlight with this</button>}
            </div>
            <p className="muted small">{modelName(st.model)} from this device · {money(st.usd)}</p>
          </>
        )}
      </div>
    </Sheet>
  );
}
