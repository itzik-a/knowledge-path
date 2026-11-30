/* Explain a selected passage (PLAN.md §16, milestone 60): the sheet (Explain / Define / Context / my own question),
   the answer streamed from this device, or waited for from the vault's Action when there's no key here; Keep puts it
   in the page's notes, Highlight with it keeps the passage with the answer as its comment. */
import { useEffect, useRef, useState } from "react";
import { EXPLAIN_MODES, type ExplainInput, type ExplainMode } from "../../shared/explain.ts";
import { useClaudeKey } from "../lib/claude";
import { openSheet } from "../lib/sheets";
import { explainHere, forgetExplain, highlightWithExplanation, keepExplanation, readExplain, requestExplain } from "../state/explain";
import { useVault } from "../state/store";
import { syncNow } from "../state/sync";
import { IconQuote, IconSpark } from "./Icons";
import { Markdown } from "./Markdown";
import { Sheet, closeSheet } from "./ui";

/** The paragraphs around a selection (the one it's in, and one either side), for Claude's context. */
export function aroundOf(s: Selection, max = 2400): string {
  const node = s.anchorNode instanceof Element ? s.anchorNode : s.anchorNode?.parentElement;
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
  /** a locked note: only from this device, never through the vault */
  locked?: boolean;
}

type State =
  | { kind: "idle" }
  | { kind: "running"; text: string }
  | { kind: "waiting"; id: string }
  | { kind: "done"; answer: string; usd?: number; via: "here" | "vault" }
  | { kind: "error"; message: string };

export function ExplainSheet({ target, onClose }: { target: ExplainTarget; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const key = useClaudeKey();
  const [mode, setMode] = useState<ExplainMode>("explain");
  const [question, setQuestion] = useState("");
  const [st, setSt] = useState<State>({ kind: "idle" });
  const [asked, setAsked] = useState<ExplainInput | null>(null);
  const abort = useRef<AbortController | null>(null);
  const waitId = st.kind === "waiting" ? st.id : null;

  const run = async (m: ExplainMode, q = question) => {
    const x: ExplainInput = { title: target.title, quote: target.quote, around: target.around, mode: m, question: m === "ask" ? q : undefined };
    if (m === "ask" && !q.trim()) return;
    abort.current?.abort();
    if (waitId) forgetExplain(waitId);
    setAsked(x);
    if (key) {
      const ac = new AbortController();
      abort.current = ac;
      setSt({ kind: "running", text: "" });
      try {
        const r = await explainHere(x, (text) => { if (!ac.signal.aborted) setSt({ kind: "running", text }); }, ac.signal);
        if (!ac.signal.aborted) setSt({ kind: "done", answer: r.answer, usd: r.usd, via: "here" });
      } catch (e) {
        if (!ac.signal.aborted) setSt({ kind: "error", message: (e as Error).message });
      }
      return;
    }
    if (target.locked) { setSt({ kind: "error", message: "This note is locked, so it's never sent through the vault. Add a Claude key for this device to ask from here." }); return; }
    setSt({ kind: "waiting", id: requestExplain(x) });
  };

  // with a key, Explain starts at once (well under a cent); through the vault, only when asked
  useEffect(() => { if (key) void run("explain"); return () => abort.current?.abort(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // waiting on the vault: look for the answer after each sync, and sync more often meanwhile
  useVault();
  const req = waitId ? readExplain(waitId) : undefined;
  useEffect(() => {
    if (!waitId) return;
    void syncNow();
    const iv = setInterval(() => void syncNow(), 20_000);
    return () => clearInterval(iv);
  }, [waitId]);
  useEffect(() => {
    if (!waitId || !req) return;
    if (req.answer) { setSt({ kind: "done", answer: req.answer, via: "vault" }); forgetExplain(waitId); }
    else if (req.error) { setSt({ kind: "error", message: req.error }); forgetExplain(waitId); }
  }, [waitId, req]);
  // closing while it waits: the request goes (an answer then would have nowhere to show)
  const close = () => { abort.current?.abort(); if (waitId) forgetExplain(waitId); onClose(); };

  const pick = (m: ExplainMode) => { setMode(m); if (m !== "ask") void run(m); };
  const answer = st.kind === "done" ? st.answer : st.kind === "running" ? st.text : "";

  return (
    <Sheet title="Explain" onClose={close}>
      <div ref={box} className="form-grid explain">
        <blockquote className="explain-quote" dir="auto">{target.quote.length > 400 ? target.quote.slice(0, 398) + "…" : target.quote}</blockquote>
        <div className="seg wrap explain-modes" role="group" aria-label="What to ask">
          {EXPLAIN_MODES.map((m) => (
            <button key={m.id} type="button" aria-pressed={mode === m.id} className={mode === m.id ? "on" : undefined} onClick={() => pick(m.id)} disabled={st.kind === "running" && mode === m.id}>{m.label}</button>
          ))}
        </div>
        {mode === "ask" && (
          <form className="explain-ask" onSubmit={(e) => { e.preventDefault(); void run("ask"); }}>
            <input className="text-input" dir="auto" value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Your question about this passage" data-autofocus aria-label="Your question" />
            <button type="submit" className="btn primary sm" disabled={!question.trim() || st.kind === "running"}>Ask</button>
          </form>
        )}
        {st.kind === "idle" && !key && (
          <div className="explain-idle">
            <p className="muted small">{target.locked
              ? "This note is locked: it's never sent through the vault. With a Claude key on this device, only the passage goes to Anthropic, from here."
              : "Without a Claude key on this device, the question goes through the vault's Action: the answer takes a minute or two. With a key it comes in seconds."}</p>
            {!target.locked && mode !== "ask" && <button type="button" className="btn primary sm" onClick={() => void run(mode)}><IconSpark /> {EXPLAIN_MODES.find((m) => m.id === mode)?.label} through the vault</button>}
            <button type="button" className="link-btn small" onClick={() => openSheet({ kind: "claudeKey" })}>Add a Claude key for this device</button>
          </div>
        )}
        {st.kind === "running" && !st.text && <p className="muted small" role="status"><IconSpark className="spin-slow" /> Asking Claude…</p>}
        {st.kind === "waiting" && <p className="muted small" role="status"><IconSpark className="spin-slow" /> Sent through the vault: the answer comes in a minute or two. Keep this open.</p>}
        {st.kind === "error" && <p className="form-error" role="alert">{st.message}</p>}
        {answer && <div className="explain-answer" aria-live="polite"><Markdown body={answer} /></div>}
        {st.kind === "done" && asked && (
          <>
            <div className="btn-row">
              <button type="button" className="btn primary sm" onClick={() => { keepExplanation(target.path, asked, st.answer); closeSheet(box.current); }}>Keep in notes</button>
              {target.highlight && <button type="button" className="btn sm" onClick={() => { highlightWithExplanation(target.path, target.quote, st.answer); closeSheet(box.current); }}><IconQuote /> Highlight with this</button>}
            </div>
            <p className="muted small">{st.via === "here" ? `Claude Haiku from this device${st.usd != null ? ` · $${st.usd < 0.01 ? st.usd.toFixed(4) : st.usd.toFixed(2)}` : ""}` : "Claude Haiku, through the vault"}</p>
          </>
        )}
      </div>
    </Sheet>
  );
}
