/* Claude on the clipboard (PLAN.md §28), in ⌘K and the Mac app's launcher: the copied text, and Claude's answer as it
   comes. Opened only by ↩ on one of the clipboard rows, which is when Claude is asked. ↩ copies the answer, ⌘S keeps
   the text and the answer as a note, ⌘↩ asks again, Esc goes back (and stops it). No store here: the launcher window
   has none, so asking and saving go through `host`. */
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { clipLabel, translateTo, type ClipReq } from "../../shared/clip.ts";
import type { LaunchResult } from "../../shared/launch.ts";
import { IconBack } from "./Icons";

export interface ClipStart { req: ClipReq; text: string }

export interface ClipHost {
  /** `onText` gets the answer so far; throws with a message to show */
  ask: (r: ClipReq, text: string, onText: (soFar: string) => void, signal: AbortSignal) => Promise<{ answer: string; model: string }>;
  save: (r: ClipReq, text: string, answer: string, model: string) => Promise<LaunchResult>;
  copy: (text: string) => Promise<void>;
  undo: () => Promise<boolean>;
}

type St = { state: "asking"; soFar: string } | { state: "done"; answer: string; model: string } | { state: "error"; text: string };
interface Msg { text: string; undo?: boolean; error?: boolean }

const modelShort = (m: string) => (m.includes("haiku") ? "Haiku" : m.includes("opus") ? "Opus" : "Sonnet");

export function ClipView({ start, host, onBack, onDone }: {
  start: ClipStart; host: ClipHost; onBack: () => void;
  /** after copying or saving: how long to keep the message up (the launcher closes then) */
  onDone?: (ms: number) => void;
}) {
  const { req, text } = start;
  const [st, setSt] = useState<St>({ state: "asking", soFar: "" });
  const [msg, setMsg] = useState<Msg | null>(null);
  const [showText, setShowText] = useState(false);
  const [round, setRound] = useState(0);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => { root.current?.focus(); }, []);

  useEffect(() => {
    const ac = new AbortController();
    setSt({ state: "asking", soFar: "" });
    setMsg(null);
    host.ask(req, text, (soFar) => { if (!ac.signal.aborted) setSt((s) => (s.state === "asking" ? { state: "asking", soFar } : s)); }, ac.signal).then(
      (r) => { if (!ac.signal.aborted) setSt({ state: "done", ...r }); },
      (e: unknown) => { if (!ac.signal.aborted) setSt({ state: "error", text: e instanceof Error ? e.message : "Claude didn't answer" }); },
    );
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round]);

  const answer = st.state === "done" ? st.answer : st.state === "asking" ? st.soFar : "";

  async function copy() {
    if (st.state !== "done") return;
    try { await host.copy(st.answer); setMsg({ text: "Copied" }); onDone?.(700); }
    catch { setMsg({ text: "Couldn't copy", error: true }); }
  }
  async function save() {
    if (st.state !== "done") return;
    const r = await host.save(req, text, st.answer, st.model);
    setMsg(r.ok ? { text: r.text ?? "Saved as a note", undo: r.undo } : { text: r.text ?? "That didn't work", error: true });
    if (r.ok) onDone?.(r.undo ? 2600 : 1200);
  }
  async function undo() {
    const ok = await host.undo();
    setMsg({ text: ok ? "Undone" : "Nothing to undo" });
    onDone?.(900);
  }

  function onKey(e: KeyboardEvent) {
    const cmd = e.metaKey || e.ctrlKey;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onBack(); }
    else if (e.key === "Enter" && cmd) { e.preventDefault(); setRound((n) => n + 1); }
    else if (e.key === "Enter") { e.preventDefault(); void copy(); }
    else if (cmd && e.key.toLowerCase() === "s") { e.preventDefault(); void save(); }
    else if (cmd && e.key.toLowerCase() === "z" && msg?.undo) { e.preventDefault(); void undo(); }
  }

  const title = req.cmd === "translate" ? `Translate into ${translateTo(text)}` : req.cmd === "ask" ? req.question ?? "Ask" : clipLabel(req);

  return (
    <div ref={root} className="clip-view" tabIndex={-1} onKeyDown={onKey} aria-label={title}>
      <div className="word-head">
        <button type="button" className="icon-btn" aria-label="Back to the search" onClick={onBack}><IconBack /></button>
        <h2 className="clip-title" dir="auto">{title}</h2>
        <span className="grow" />
        {st.state === "done" && <span className="muted small">Claude {modelShort(st.model)}</span>}
        <button type="button" className="btn ghost sm" disabled={st.state === "asking"} onClick={() => setRound((n) => n + 1)}>Ask again</button>
      </div>
      <div className="clip-body">
        <button type="button" className={`clip-text${showText ? " open" : ""}`} dir="auto" onClick={() => setShowText((v) => !v)} aria-expanded={showText}
          title={showText ? "Show less" : "Show all of the copied text"}>
          {text}
        </button>
        {st.state === "error" ? <p className="form-error">{st.text}</p> : (
          <div className="clip-answer" dir="auto" aria-live="polite" aria-busy={st.state === "asking"}>
            {answer || <span className="muted">Asking Claude…</span>}
          </div>
        )}
      </div>
      <div className="word-foot expense-foot">
        {msg ? (
          <span className={msg.error ? "form-error" : "launcher-msg"} role="status">{msg.text}{msg.undo && <> · <button type="button" className="text-btn" onClick={() => void undo()}>Undo</button> <kbd>⌘Z</kbd></>}</span>
        ) : (
          <span className="muted">↩ Copy · ⌘S Save as note · ⌘↩ Ask again · Esc back</span>
        )}
        {st.state === "done" && !msg && (
          <>
            <button type="button" className="btn ghost sm" onClick={() => void save()}>Save as note</button>
            <button type="button" className="btn primary sm" onClick={() => void copy()}>Copy</button>
          </>
        )}
      </div>
    </div>
  );
}
