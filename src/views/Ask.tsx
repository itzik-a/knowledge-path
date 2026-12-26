/* #ask[?q=…&topic=<id>]: Ask the vault (PLAN.md §16, milestones 61–62). A question answered by Claude from my notes,
   journal, saved links and the rest, with numbered citations that open the page at the passage; follow-ups in a
   thread; Save as note (Notes/Asked/) or Add to note. From this device with its own Claude key only
   (src/state/vaultask.ts); the threads stay on the device. */
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { answerMarkdown, askable, findWords, suggestedQuestions, titleOf, type AskScope, type AskSource } from "../../shared/vaultask.ts";
import { todayISO } from "../../shared/vault.ts";
import { TopicChip } from "../components/bits";
import { IconClose, IconCopy, IconPlus, IconSliders, IconSpark, IconTrash } from "../components/Icons";
import { Markdown } from "../components/Markdown";
import { Switch } from "../components/ui";
import { modelName, useClaudeKey, useModelFor } from "../lib/claude";
import { docHref, uri, wasPressed } from "../lib/route";
import { search } from "../lib/search";
import { openSheet } from "../lib/sheets";
import { showToast } from "../lib/toast";
import { usd } from "../lib/format";
import { addAskToNote, askVault, deleteThread, loadThreads, newThreadId, saveAskNote, saveThread, type AskThread, type AskTurn } from "../state/vaultask";
import { useIndex } from "../state/store";

const fresh = (topic?: string | null): AskThread => ({ id: newThreadId(), at: "", scope: { locked: false, topic: topic || undefined }, turns: [] });

/** Where a citation goes: the page at the passage, or the web page. */
const citeHref = (s: AskSource, quote: string) => (s.web ? s.ref : `${docHref(s.ref)}${quote ? `?find=${uri(findWords(quote))}` : ""}`);

interface Running { q: string; text: string; steps: string[] }

export function Ask({ params }: { params: URLSearchParams }) {
  const ix = useIndex();
  const key = useClaudeKey();
  const model = useModelFor("ask");
  const [threads, setThreads] = useState<AskThread[]>([]);
  const [thread, setThread] = useState<AskThread>(() => fresh(params.get("topic")));
  const [web, setWeb] = useState(false);
  const [q, setQ] = useState("");
  const [run, setRun] = useState<Running | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { void loadThreads().then(setThreads); return () => abort.current?.abort(); }, []);

  const scope = thread.scope;
  const setScope = (s: Partial<AskScope>) => setThread((t) => ({ ...t, scope: { ...t.scope, ...s } }));
  const anyLocked = useMemo(() => [...ix.docs.values()].some((d) => d.private && !d.sealed), [ix]);
  // a thread that read locked notes stays that way (and is never kept on the device)
  const lockedStuck = thread.scope.locked && thread.turns.length > 0;
  const topic = scope.topic ? ix.topics.get(scope.topic) : undefined;
  const suggestions = useMemo(() => suggestedQuestions(ix, todayISO(), scope), [ix, scope]);
  const count = useMemo(() => [...ix.docs.values()].filter((d) => askable(d, { locked: false })).length, [ix]);

  /** `base`: the thread it's asked in, when that isn't the one on screen yet (a question from ⌘K or a link). */
  async function ask(question: string, base = thread) {
    const text = question.trim();
    if (!key || !text || (run && abort.current && !abort.current.signal.aborted)) return;
    const ac = new AbortController();
    abort.current = ac;
    setErr(null);
    setQ("");
    setRun({ q: text, text: "", steps: [] });
    try {
      const turn = await askVault(text, base.turns, base.scope, web, {
        onText: (t) => { if (!ac.signal.aborted) setRun((r) => r && { ...r, text: t }); },
        onStep: (s) => { if (!ac.signal.aborted) setRun((r) => r && { ...r, steps: [...r.steps, s] }); },
      }, ac.signal);
      if (ac.signal.aborted) return;
      const next = { ...base, at: new Date().toISOString(), turns: [...base.turns, turn] };
      setThread(next);
      setRun(null);
      setThreads(await saveThread(next));
    } catch (e) {
      if (ac.signal.aborted) return;
      setErr((e as Error).message);
      setQ(text);
      setRun(null);
    }
  }

  // #ask?q=… from ⌘K's or the launcher's "Ask Claude" asks at once; from anywhere else it only fills the box in (Claude
  // is asked on a press in the app, never by a link). The q leaves the address so a reload doesn't ask again
  const asked = useRef("");
  useEffect(() => {
    const pq = params.get("q")?.trim();
    const pt = params.get("topic");
    if (pt && pt !== thread.scope.topic && !thread.turns.length) setScope({ topic: pt });
    if (!pq || asked.current === pq || !key) return;
    asked.current = pq;
    history.replaceState(history.state, "", `#ask${pt ? `?topic=${uri(pt)}` : ""}`);
    // a new thread for it; an answer still being written stops, as with New question
    const base = thread.turns.length || run ? fresh(pt) : { ...thread, scope: { ...thread.scope, ...(pt ? { topic: pt } : {}) } };
    if (run) stop();
    if (base.id !== thread.id) setThread(base);
    if (!wasPressed(pq)) { setQ(pq); input.current?.focus(); return; }
    void ask(pq, base);
  }, [params.toString(), key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (thread.turns.length || run) end.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [thread.turns.length, !!run]); // eslint-disable-line react-hooks/exhaustive-deps

  const stop = () => {
    abort.current?.abort();
    if (run) setQ(run.q);
    setRun(null);
  };
  const startNew = () => { stop(); setErr(null); setQ(""); setThread(fresh(scope.topic)); input.current?.focus(); };
  const open = (t: AskThread) => { stop(); setErr(null); setThread(t); setWeb(t.turns.some((x) => x.web)); };
  const updateTurn = (i: number, t: AskTurn) => {
    const next = { ...thread, turns: thread.turns.map((x, k) => (k === i ? t : x)) };
    setThread(next);
    void saveThread(next).then(setThreads);
  };
  const submit = (e: FormEvent) => { e.preventDefault(); void ask(q); };
  // after the first answer the box is one line with the options folded away, so it covers little of the answer
  const slim = thread.turns.length > 0 || !!run;
  const [opts, setOpts] = useState(false);
  // the box grows with what's typed (up to its max height), and back down after sending
  useEffect(() => {
    const t = input.current;
    if (!t) return;
    t.style.height = "auto";
    t.style.height = `${t.scrollHeight + 2}px`;
  }, [q, slim]);

  return (
    <div className="ask-page">
      <div className="page-head row-head">
        <div>
          <h1 className="display">Ask the vault</h1>
          <p className="muted">Claude answers from your {count} notes, journal days, saved links and the rest, and cites them.</p>
        </div>
        {(thread.turns.length > 0 || run) && <button type="button" className="btn sm" onClick={startNew}><IconPlus /> New question</button>}
      </div>

      {!key && (
        <div className="card ask-nokey">
          <p className="small">Ask the vault runs on this device with its own Claude key: what Claude reads (the passages it finds) goes from here straight to Anthropic, never through the vault.</p>
          <button type="button" className="btn primary sm" onClick={() => openSheet({ kind: "claudeKey" })}>Add a Claude key for this device</button>
        </div>
      )}

      <div className="ask-thread">
        {thread.turns.map((t, i) => <TurnView key={i} t={t} onChange={(x) => updateTurn(i, x)} />)}
        {run && (
          <section className="ask-turn" aria-busy="true">
            <p className="ask-q" dir="auto">{run.q}</p>
            <ul className="ask-live-steps muted small" aria-live="polite">
              {run.steps.slice(-3).map((s, k) => <li key={run.steps.length - 3 + k}>{s}</li>)}
              {!run.text && <li><IconSpark className="spin-slow" /> {run.steps.length ? "Looking further…" : "Asking Claude…"}</li>}
            </ul>
            {run.text && <div className="ask-answer" dir="auto"><Markdown body={run.text} answer /></div>}
            <button type="button" className="btn ghost sm" onClick={stop}>Stop</button>
          </section>
        )}
        {err && <p className="form-error" role="alert">{err}</p>}
        <div ref={end} />
      </div>

      {key && (
        <form className={`card ask-compose${slim ? " slim" : ""}`} onSubmit={submit}>
          <div className="ask-row">
            <textarea ref={input} className="text-input" dir="auto" rows={1} value={q} onChange={(e) => setQ(e.target.value)}
              placeholder={thread.turns.length ? "Ask a follow-up" : "Ask anything about what you've collected"} aria-label="Your question"
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void ask(q); } }} data-autofocus />
            {slim && (
              <button type="button" className="icon-btn subtle ask-opts-btn" aria-expanded={opts} aria-pressed={web || scope.locked || !!topic}
                aria-label={`Options${[web && "with the web", scope.locked && "with locked notes", topic && `only ${topic.name}`].filter(Boolean).map((x) => `, ${x}`).join("")}`}
                title="Options" onClick={() => setOpts((x) => !x)}><IconSliders /></button>
            )}
            {slim && <button type="submit" className="btn primary sm" disabled={!q.trim() || !!run}>Ask</button>}
          </div>
          {(!slim || opts) && <div className="ask-options">
            {topic && <span className="ask-scope"><TopicChip t={topic} small /><button type="button" className="icon-btn subtle sm" aria-label="Ask about everything, not only this topic" onClick={() => setScope({ topic: undefined })}><IconClose /></button></span>}
            <label className="switch-row small"><Switch on={web} onChange={setWeb} label="Also the web" /> Also the web</label>
            {anyLocked && (
              <label className="switch-row small" title={lockedStuck ? "This thread read locked notes: start a new one to leave them out" : undefined}>
                <Switch on={scope.locked} onChange={(on) => { if (!lockedStuck) setScope({ locked: on }); }} label="Include locked notes" /> Include locked notes
              </label>
            )}
            <span className="ask-send">
              <span className="muted small">{modelName(model)}</span>
              {!slim && <button type="submit" className="btn primary sm" disabled={!q.trim() || !!run}>Ask</button>}
            </span>
          </div>}
          {scope.locked && (!slim || opts) && <p className="muted small">Locked notes go to Anthropic for this question; the thread isn't kept on this device.</p>}
        </form>
      )}

      {key && !thread.turns.length && !run && (
        <section className="ask-start">
          {suggestions.length > 0 && (
            <div className="card">
              <div className="card-head"><h2>Try asking</h2></div>
              <ul className="ask-suggest">
                {suggestions.map((s) => (
                  <li key={s}><button type="button" dir="auto" onClick={() => void ask(s)}><IconSpark aria-hidden="true" /><span className="clamp2">{s}</span></button></li>
                ))}
              </ul>
            </div>
          )}
          {threads.length > 0 && (
            <div className="card">
              <div className="card-head"><h2>Earlier questions</h2></div>
              <ul className="item-list ask-history">
                {threads.map((t) => (
                  <li key={t.id} className="row">
                    <button type="button" className="ask-history-open" onClick={() => open(t)}>
                      <span className="clamp1" dir="auto">{t.turns[0].q}</span>
                      <span className="muted small">{t.at.slice(0, 10)}{t.turns.length > 1 ? ` · ${t.turns.length} questions` : ""}{t.scope.topic && ix.topics.get(t.scope.topic) ? ` · ${ix.topics.get(t.scope.topic)!.name}` : ""}</span>
                    </button>
                    <button type="button" className="icon-btn subtle" aria-label="Delete this thread" onClick={() => void deleteThread(t.id).then(setThreads)}><IconTrash /></button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function TurnView({ t, onChange }: { t: AskTurn; onChange: (t: AskTurn) => void }) {
  const ix = useIndex();
  const [adding, setAdding] = useState(false);
  const body = useMemo(() => answerMarkdown(t.answer, citeHref), [t.answer]);
  const saved = t.saved && ix.docs.has(t.saved) ? t.saved : undefined;
  const copy = () => {
    const plain = t.answer.parts.map((p) => p.text + p.cites.map((c) => ` [${c.n}]`).join("")).join("").trim();
    const src = t.answer.sources.map((s) => `[${s.n}] ${s.title}${s.web ? ` ${s.ref}` : ""}`).join("\n");
    void navigator.clipboard?.writeText(src ? `${plain}\n\n${src}` : plain).then(() => showToast("Copied"));
  };
  return (
    <section className="ask-turn">
      <p className="ask-q" dir="auto">{t.q}</p>
      {t.steps.length > 0 && (
        <details className="ask-steps small">
          <summary className="muted">{t.steps.length} {t.steps.length === 1 ? "step" : "steps"}: {t.answer.sources.length} {t.answer.sources.length === 1 ? "source" : "sources"} cited</summary>
          <ul className="muted">{t.steps.map((s, k) => <li key={k}>{s}</li>)}</ul>
        </details>
      )}
      <div className="ask-answer" dir="auto"><Markdown body={body} answer /></div>
      {t.note && <p className="muted small">{t.note}</p>}
      {t.answer.sources.length > 0 && (
        <ol className="ask-sources">
          {t.answer.sources.map((s) => {
            const d = s.web ? undefined : ix.docs.get(s.ref);
            return (
              <li key={s.n}>
                <span className="ask-n">{s.n}</span>
                <div>
                  <a href={citeHref(s, s.quotes[0] ?? "")} {...(s.web ? { target: "_blank", rel: "noopener" } : {})} dir="auto">{d ? titleOf(d) : s.title}</a>
                  {s.web && <span className="muted small"> · {s.ref.replace(/^https?:\/\/(www\.)?/, "").split("/")[0]}</span>}
                  {s.quotes[0] && <p className="muted small clamp2" dir="auto">“{s.quotes[0]}”</p>}
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <div className="ask-foot">
        <span className="muted small">{modelName(t.model)} · {usd(t.usd)}{t.web ? " · with the web" : ""}</span>
        <span className="grow" />
        {saved
          ? <a className="btn ghost sm" href={docHref(saved)}>Saved as a note</a>
          : <button type="button" className="btn ghost sm" onClick={() => { const p = saveAskNote(t); if (!p) return; onChange({ ...t, saved: p }); showToast("Saved in Notes/Asked", { label: "Open", run: () => { location.hash = docHref(p); } }); }}>Save as note</button>}
        <button type="button" className="btn ghost sm" aria-expanded={adding} onClick={() => setAdding((x) => !x)}>Add to note…</button>
        <button type="button" className="icon-btn subtle" aria-label="Copy the answer" onClick={copy}><IconCopy /></button>
      </div>
      {adding && <NotePick onPick={(p) => { if (addAskToNote(p, t)) setAdding(false); }} />}
    </section>
  );
}

/** Pick a page to add the answer to: notes, journal days, saved links, people and study paths, found by title. */
function NotePick({ onPick }: { onPick: (path: string) => void }) {
  const ix = useIndex();
  const [v, setV] = useState("");
  const kinds = new Set(["note", "journal", "resource", "person", "path"]);
  const hits = useMemo(() => {
    const all = v.trim() ? search(ix, v, 30) : [...ix.docs.values()].sort((a, b) => (b.updated ?? "").localeCompare(a.updated ?? ""));
    return all.filter((d) => kinds.has(d.kind) && !d.sealed).slice(0, 6);
  }, [ix, v]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="ask-pick">
      <input className="text-input" dir="auto" value={v} onChange={(e) => setV(e.target.value)} placeholder="Which note?" aria-label="Find the note to add it to" autoFocus />
      <ul className="item-list">
        {hits.map((d) => <li key={d.path}><button type="button" className="ask-pick-row" onClick={() => onPick(d.path)} dir="auto">{titleOf(d)}<span className="muted small"> · {d.kind === "resource" ? "saved link" : d.kind}</span></button></li>)}
      </ul>
    </div>
  );
}
