/* A saved link read with Claude (PLAN.md §40; src/state/linkread.ts): AskLinkSheet (sheet `{ kind: "askLink", path }`:
   a question answered from the saved article, else from the page Claude opens; Keep in notes, and Save the article too
   when Claude had to open the page) and PasteArticleSheet (sheet `{ kind: "pasteArticle", path }`: the article's text
   pasted by hand, no Claude). */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ARTICLE_MIN_CHARS, wordCount } from "../../shared/linkread.ts";
import { modelName, useClaudeKey, useModelFor } from "../lib/claude";
import { openSheet } from "../lib/sheets";
import { askLink, canReadLink, keepLinkAnswer, saveArticle, savedArticle } from "../state/linkread";
import { useIndex } from "../state/store";
import { IconSpark } from "./Icons";
import { Markdown } from "./Markdown";
import { Sheet, closeSheet } from "./ui";

type Done = Awaited<ReturnType<typeof askLink>> & { question: string };
type State =
  | { kind: "idle" }
  | { kind: "running"; text: string; note?: string }
  | { kind: "done"; r: Done; saved?: boolean }
  | { kind: "error"; message: string };

export function AskLinkSheet({ path, onClose }: { path: string; onClose: () => void }) {
  const d = useIndex().docs.get(path);
  const key = useClaudeKey();
  const model = useModelFor("link");
  const [q, setQ] = useState("");
  const [st, setSt] = useState<State>({ kind: "idle" });
  const form = useRef<HTMLFormElement>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  const hasArticle = !!savedArticle(path);
  const readable = canReadLink(path);

  async function send(e: FormEvent) {
    e.preventDefault();
    const question = q.trim();
    if (!question || st.kind === "running") return;
    const ac = new AbortController();
    abort.current = ac;
    setSt({ kind: "running", text: "" });
    try {
      const r = await askLink(path, question,
        (text) => { if (!ac.signal.aborted) setSt((s) => ({ kind: "running", text, note: s.kind === "running" ? s.note : undefined })); },
        (note) => { if (!ac.signal.aborted) setSt((s) => (s.kind === "running" ? { ...s, note } : s)); },
        ac.signal);
      if (!ac.signal.aborted) setSt({ kind: "done", r: { ...r, question } });
    } catch (err) {
      if (!ac.signal.aborted) setSt({ kind: "error", message: (err as Error).message });
    }
  }

  const running = st.kind === "running";
  const done = st.kind === "done" ? st : null;
  return (
    <Sheet title="Ask Claude about this link" onClose={() => { abort.current?.abort(); onClose(); }}>
      <form ref={form} className="form-grid" data-unsaved="ask" onSubmit={send}>
        {!key ? (
          <>
            <p className="muted small">This asks Claude from this device, with its own Claude key: only the page, your notes on it and your question go, straight to Anthropic.</p>
            <button type="button" className="btn primary sm" onClick={() => openSheet({ kind: "claudeKey" })}>Add a Claude key for this device</button>
          </>
        ) : !readable ? (
          <p className="muted small">Claude doesn't read this link (a locked page, or rsarchive.org, whose terms ask for reference use only).</p>
        ) : (
          <>
            <p className="muted small" dir="auto">
              {hasArticle
                ? <>{modelName(model)} reads the saved article of <b>{d?.title ?? "this link"}</b> and your notes on it.</>
                : <>Nothing from this page is saved, so {modelName(model)} opens the page itself (a long page costs more). Pages behind a login or a paywall can't be read.</>}
            </p>
            <textarea className="text-input" dir="auto" rows={3} data-autofocus value={q} onChange={(e) => setQ(e.target.value)} disabled={running}
              placeholder="e.g. What's the main argument? What evidence does it give?" aria-label="Your question"
              onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) form.current?.requestSubmit(); }} />
            <button className="btn primary" type="submit" disabled={!q.trim() || running}>{running ? "Asking…" : done ? "Ask again" : "Ask"}</button>
          </>
        )}
        {running && !st.text && <p className="muted small" role="status"><IconSpark className="spin-slow" /> {st.note ?? "Asking Claude…"}</p>}
        {running && st.text && <div className="explain-answer" aria-live="polite"><Markdown body={st.text} answer /></div>}
        {done && (
          <>
            <div className="explain-answer"><Markdown body={done.r.answer} answer /></div>
            {done.r.fetchError && !done.r.fetched && (
              <p className="muted small">Claude couldn't open the page: {done.r.fetchError}.</p>
            )}
            <div className="btn-row">
              <button type="button" className="btn primary sm" onClick={() => { keepLinkAnswer(path, done.r.question, done.r.answer); closeSheet(form.current); }}>Keep in notes</button>
              {done.r.fetched && !hasArticle && !done.saved && (
                <button type="button" className="btn sm" onClick={() => { if (saveArticle(path, done.r.fetched!.text, "claude", done.r.fetched!.title)) setSt({ ...done, saved: true }); }}>Save the article too</button>
              )}
              {!done.r.fetched && !hasArticle && (
                <button type="button" className="btn ghost sm" onClick={() => openSheet({ kind: "pasteArticle", path })}>Paste the article</button>
              )}
            </div>
            <p className="muted small">{modelName(done.r.model)} · ${done.r.usd < 0.01 ? done.r.usd.toFixed(3) : done.r.usd.toFixed(2)}{done.saved ? " · the article is saved" : ""}</p>
          </>
        )}
        {st.kind === "error" && <p className="form-error" role="alert">{st.message}</p>}
      </form>
    </Sheet>
  );
}

export function PasteArticleSheet({ path, onClose }: { path: string; onClose: () => void }) {
  const d = useIndex().docs.get(path);
  const [text, setText] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const enough = text.trim().length >= ARTICLE_MIN_CHARS;
  const had = !!savedArticle(path);
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (enough && saveArticle(path, text, "pasted")) closeSheet(form.current);
  };
  return (
    <Sheet title="Paste the article" onClose={onClose}>
      <form ref={form} className="form-grid" data-unsaved="save" onSubmit={save}>
        <p className="muted small" dir="auto">
          Open the page, copy the article's text (Safari's Reader view makes it clean) and paste it here. It's saved with <b>{d?.title ?? "this link"}</b> for Read here, highlights, Summarise and Ask the vault. Nothing goes to Claude.
          {had ? " It replaces the text saved now." : ""}
        </p>
        <textarea className="text-input paste-article" dir="auto" rows={12} data-autofocus value={text} onChange={(e) => setText(e.target.value)}
          aria-label="The article's text" placeholder="Paste the article here"
          onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) form.current?.requestSubmit(); }} />
        <div className="row-between">
          <span className="muted small">{text.trim() ? `${wordCount(text).toLocaleString("en")} words` : ""}{text.trim() && !enough ? " · a little more, please" : ""}</span>
          <button className="btn primary" type="submit" disabled={!enough}>Save the article</button>
        </div>
      </form>
    </Sheet>
  );
}
