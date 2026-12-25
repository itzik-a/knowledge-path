/* /ask: a question to Claude about the note (sheet `{ kind: "ask", path }`), asked from this device with its own key
   (src/state/ask.ts). The answer streams in here; when it's done it goes into the note where the cursor was. Closing
   the sheet before then stops it. */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { modelName, useClaudeKey, useModelFor } from "../lib/claude";
import { openSheet } from "../lib/sheets";
import { askNote, putAnswer } from "../state/ask";
import { useIndex } from "../state/store";
import { IconSpark } from "./Icons";
import { Markdown } from "./Markdown";
import { Sheet, closeSheet } from "./ui";

type State = { kind: "idle" } | { kind: "running"; text: string } | { kind: "error"; message: string };

export function AskSheet({ path, onClose }: { path: string; onClose: () => void }) {
  const d = useIndex().docs.get(path);
  const key = useClaudeKey();
  const model = useModelFor("note");
  const [q, setQ] = useState("");
  const [st, setSt] = useState<State>({ kind: "idle" });
  const form = useRef<HTMLFormElement>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  async function send(e: FormEvent) {
    e.preventDefault();
    const question = q.trim();
    if (!question || st.kind === "running") return;
    const ac = new AbortController();
    abort.current = ac;
    setSt({ kind: "running", text: "" });
    try {
      const r = await askNote(path, question, (text) => { if (!ac.signal.aborted) setSt({ kind: "running", text }); }, ac.signal);
      if (ac.signal.aborted) return;
      putAnswer(path, question, r.answer);
      closeSheet(form.current);
    } catch (err) {
      if (!ac.signal.aborted) setSt({ kind: "error", message: (err as Error).message });
    }
  }

  const running = st.kind === "running";
  return (
    <Sheet title="Ask Claude about this note" onClose={() => { abort.current?.abort(); onClose(); }}>
      <form ref={form} className="form-grid" data-unsaved="ask" onSubmit={send}>
        {!key ? (
          <>
            <p className="muted small">This asks Claude from this device, with its own Claude key: only the note and your question go, straight to Anthropic.</p>
            <button type="button" className="btn primary sm" onClick={() => openSheet({ kind: "claudeKey" })}>Add a Claude key for this device</button>
          </>
        ) : d?.private ? (
          <p className="muted small">Locked notes aren't sent to Claude.</p>
        ) : (
          <>
            <p className="muted small" dir="auto">{modelName(model)} reads <b>{d?.title ?? "the note"}</b> and the answer goes in a box where your cursor is.</p>
            <textarea className="text-input" dir="auto" rows={3} data-autofocus value={q} onChange={(e) => setQ(e.target.value)} disabled={running}
              placeholder="e.g. What's the strongest objection to this?" aria-label="Your question"
              onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) form.current?.requestSubmit(); }} />
            <button className="btn primary" type="submit" disabled={!q.trim() || running}>{running ? "Asking…" : "Ask"}</button>
          </>
        )}
        {running && !st.text && <p className="muted small" role="status"><IconSpark className="spin-slow" /> Asking Claude…</p>}
        {running && st.text && <div className="explain-answer" aria-live="polite"><Markdown body={st.text} answer /></div>}
        {st.kind === "error" && <p className="form-error" role="alert">{st.message}</p>}
      </form>
    </Sheet>
  );
}
