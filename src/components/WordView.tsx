/* A word looked up (PLAN.md §27), in ⌘K and the Mac app's launcher: Wiktionary's entries by language (mine first,
   the rest folded), Claude's on request (⌘↩) or at once for English → another language, each sense a card to keep
   in that language's note. ↑ ↓ choose, ↩ saves, Tab edits the card first, ⌘Z undoes a save, Esc goes back. No
   store here: the launcher window has none, so saving and asking Claude go through `host`. */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { LaunchResult } from "../../shared/launch.ts";
import {
  byLanguage, claudeBack, langName, senseBack, wiktionaryPage, wordFront, type ClaudeWord, type WordEntry, type WordReq,
} from "../../shared/words.ts";
import { LookupError, lookupWiktionary } from "../lib/wiktionary";
import { canSay, sayWord } from "../lib/sayword";
import { IconBack, IconListen } from "./Icons";

export interface WordStart extends WordReq { langs: string[] }

export interface WordHost {
  save: (code: string, front: string, back: string) => Promise<LaunchResult>;
  undo: () => Promise<boolean>;
  /** Claude's entries; throws with a message to show */
  ask: (r: WordReq) => Promise<{ words: ClaudeWord[]; model: string }>;
}

interface Opt { key: string; code: string; front: string; back: string }
type Wik = { state: "loading" } | { state: "done"; word: string; entries: WordEntry[] } | { state: "error"; text: string };
type Cl = { state: "idle" } | { state: "busy" } | { state: "done"; words: ClaudeWord[]; model: string } | { state: "error"; text: string };
interface Msg { text: string; undo?: boolean; error?: boolean }

const SHOWN = 5;

export function WordView({ start, host, onBack }: { start: WordStart; host: WordHost; onBack: () => void }) {
  const [stack, setStack] = useState<WordReq[]>([start]);
  const req = stack[stack.length - 1];
  const [wik, setWik] = useState<Wik>({ state: "loading" });
  const [cl, setCl] = useState<Cl>({ state: "idle" });
  const [sel, setSel] = useState(0);
  const [other, setOther] = useState(false);
  const [all, setAll] = useState<Set<string>>(new Set());
  const [edit, setEdit] = useState<Opt | null>(null);
  const [msg, setMsg] = useState<Msg | null>(null);
  const [busy, setBusy] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const asked = useRef<AbortController | null>(null);

  useEffect(() => { root.current?.focus(); }, []);

  // Wiktionary for each word shown; Claude at once when translating English into a language Wiktionary didn't find
  useEffect(() => {
    const ac = new AbortController();
    setWik({ state: "loading" }); setCl({ state: "idle" }); setSel(0); setEdit(null); setOther(false); setAll(new Set());
    lookupWiktionary(req.word, ac.signal).then(
      (r) => setWik({ state: "done", ...r }),
      (e: unknown) => { if (!ac.signal.aborted) setWik({ state: "error", text: e instanceof LookupError ? e.message : "Wiktionary didn't answer." }); },
    );
    return () => { ac.abort(); asked.current?.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [req]);

  async function askClaude() {
    asked.current?.abort();
    const ac = new AbortController();
    asked.current = ac;
    setCl({ state: "busy" });
    try {
      const r = await host.ask(req);
      if (ac.signal.aborted) return;
      setCl({ state: "done", ...r });
      setSel(0);
    } catch (e) {
      if (!ac.signal.aborted) setCl({ state: "error", text: e instanceof Error ? e.message : "Claude didn't answer" });
    }
  }

  const word = wik.state === "done" ? wik.word : req.word;
  const groups = useMemo(() => wik.state === "done" ? byLanguage(wik.entries, start.langs, req.to ? "en" : req.lang) : [], [wik, start.langs, req]);
  const mine = groups.filter((g) => g.mine);
  const rest = groups.filter((g) => !g.mine);
  const shownGroups = mine.length && !other ? mine : groups;

  // every card on screen, in order: Claude's first, then Wiktionary's senses
  const { opts, claudeOpts, senseOpt } = useMemo(() => {
    const opts: Opt[] = [];
    const claudeOpts: number[] = [];
    if (cl.state === "done") {
      cl.words.forEach((w, i) => { claudeOpts.push(opts.length); opts.push({ key: `c${i}`, code: w.lang, front: wordFront(w.word, w.lang, w.pos), back: claudeBack(w) }); });
    }
    const senseOpt = new Map<string, number>();
    for (const g of shownGroups) {
      g.entries.forEach((e, ei) => {
        const k = `${g.code}|${ei}`;
        const senses = all.has(k) ? e.senses : e.senses.slice(0, SHOWN);
        senses.forEach((s, si) => {
          senseOpt.set(`${k}|${si}`, opts.length);
          opts.push({ key: `${k}|${si}`, code: g.code, front: wordFront(word, g.code, e.pos), back: senseBack(s) });
        });
      });
    }
    return { opts, claudeOpts, senseOpt };
  }, [cl, shownGroups, all, word]);

  useEffect(() => { body.current?.querySelector(`[data-opt="${sel}"]`)?.scrollIntoView({ block: "nearest" }); }, [sel]);

  const cur = opts[sel];
  const sayCode = cur?.code ?? req.lang ?? groups[0]?.code ?? "en";
  const sayText = cur && cl.state === "done" && claudeOpts.includes(sel) ? cl.words[claudeOpts.indexOf(sel)].word : word;

  async function save(o: Opt | undefined) {
    if (!o || busy) return;
    setBusy(true);
    const r = await host.save(o.code, o.front, o.back);
    setBusy(false);
    setEdit(null);
    setMsg(r.ok ? { text: r.text ?? "Saved", undo: r.undo } : { text: r.text ?? "That didn't work", error: true });
    root.current?.focus();
  }

  async function undo() {
    const ok = await host.undo();
    setMsg({ text: ok ? "Undone" : "Nothing to undo" });
  }

  const goTo = (w: string, lang?: string) => { setStack((s) => [...s, { word: w, lang }]); setMsg(null); };
  const back = () => { if (stack.length > 1) { setStack((s) => s.slice(0, -1)); setMsg(null); } else onBack(); };

  function onKey(e: KeyboardEvent) {
    if (edit) return; // the edit form has its own keys
    const cmd = e.metaKey || e.ctrlKey;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const d = e.key === "ArrowDown" ? 1 : -1;
      setSel((s) => Math.max(0, Math.min(opts.length - 1, cmd ? (d > 0 ? opts.length - 1 : 0) : s + d)));
    } else if (e.key === "Enter" && cmd) { e.preventDefault(); void askClaude(); }
    else if (e.key === "Enter") { e.preventDefault(); void save(cur); }
    else if (e.key === "Tab" && !e.shiftKey && cur) { e.preventDefault(); setEdit({ ...cur }); }
    else if (cmd && e.key.toLowerCase() === "z" && msg?.undo) { e.preventDefault(); void undo(); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); back(); }
    else if (e.key === " " && canSay()) { e.preventDefault(); sayWord(sayText, sayCode); }
  }

  const optRow = (i: number, children: ReactNode) => (
    <li key={opts[i].key} data-opt={i} role="option" aria-selected={i === sel} className="word-sense"
      onMouseMove={() => { if (i !== sel) setSel(i); }} onClick={() => setSel(i)}>
      <div className="word-sense-text" dir="auto">{children}</div>
      {i === sel && (
        <div className="word-sense-acts">
          <button type="button" className="btn primary sm" disabled={busy} onClick={(e) => { e.stopPropagation(); void save(opts[i]); }}>Save card</button>
          <button type="button" className="btn ghost sm" onClick={(e) => { e.stopPropagation(); setEdit({ ...opts[i] }); }}>Edit</button>
        </div>
      )}
    </li>
  );

  return (
    <div ref={root} className="word-view" tabIndex={-1} onKeyDown={onKey} aria-label={`The word ${word}`}>
      <div className="word-head">
        <button type="button" className="icon-btn" aria-label={stack.length > 1 ? "Back to the last word" : "Back to the search"} onClick={back}><IconBack /></button>
        <h2 dir="auto">{word}</h2>
        {canSay() && <button type="button" className="icon-btn" aria-label={`Say it (${langName(sayCode)})`} title="Say it (Space)" onClick={() => sayWord(sayText, sayCode)}><IconListen /></button>}
        {req.to && <span className="muted small">into {langName(req.to)}</span>}
        <span className="grow" />
        <button type="button" className="btn ghost sm" disabled={cl.state === "busy"} onClick={() => void askClaude()}>
          {cl.state === "busy" ? "Asking Claude…" : cl.state === "done" ? "Ask Claude again" : "More with Claude"}
        </button>
      </div>

      <div ref={body} className="word-body" role="listbox" aria-label="Meanings">
        {cl.state === "error" && <p className="form-error pad">{cl.text}</p>}
        {cl.state === "done" && (
          <section className="word-group">
            <h3>Claude <span className="muted small">· {cl.model.includes("haiku") ? "Haiku" : cl.model.includes("opus") ? "Opus" : "Sonnet"}</span></h3>
            {cl.words.length === 0 ? <p className="muted pad">Claude had nothing for it.</p> : (
              <ol className="word-senses">
                {cl.words.map((w, i) => optRow(claudeOpts[i], <>
                  <b dir="auto">{w.word}</b> <span className="muted small">{langName(w.lang)} · {w.pos}{w.gender ? ` · ${w.gender}` : ""}{w.forms ? ` · ${w.forms}` : ""}</span>
                  <div>{w.meaning}</div>
                  {w.example && <div className="word-ex" dir="auto">{w.example}{w.exampleTranslation && <span className="muted"> — {w.exampleTranslation}</span>}</div>}
                </>))}
              </ol>
            )}
          </section>
        )}

        {/* translating is Claude's, and only when asked: Wiktionary lists many English words as loanwords elsewhere
            ("house" in Spanish, Polish…), glossed in English, which isn't the translation */}
        {req.to && cl.state === "idle" && (
          <p className="word-hint pad">
            To translate “{req.word}” into {langName(req.to)}, <button type="button" className="text-btn" onClick={() => void askClaude()}>ask Claude</button>. Below, Wiktionary's meanings.
          </p>
        )}
        {wik.state === "loading" && <p className="muted pad">Looking up “{req.word}” in Wiktionary…</p>}
        {wik.state === "error" && <p className="form-error pad">{wik.text}</p>}
        {wik.state === "done" && !groups.length && cl.state !== "done" && (
          <p className="muted pad">Wiktionary has no entry for “{req.word}”. {cl.state !== "busy" && !req.to && <button type="button" className="text-btn" onClick={() => void askClaude()}>Ask Claude</button>}</p>
        )}
        {shownGroups.map((g) => (
          <section key={g.code} className="word-group">
            <h3>{g.lang}</h3>
            {g.entries.map((e, ei) => {
              const k = `${g.code}|${ei}`;
              const senses = all.has(k) ? e.senses : e.senses.slice(0, SHOWN);
              return (
                <div key={k} className="word-entry">
                  {e.pos && <div className="word-pos">{e.pos}</div>}
                  <ol className="word-senses">
                    {senses.map((s, si) => optRow(senseOpt.get(`${k}|${si}`)!, <>
                      {s.text}
                      {s.of && s.of !== word && <> <button type="button" className="text-btn" onClick={(ev) => { ev.stopPropagation(); goTo(s.of!, g.code); }}>Look up {s.of}</button></>}
                      {s.example && <div className="word-ex" dir="auto">{s.example.text}{s.example.translation && <span className="muted"> — {s.example.translation}</span>}</div>}
                    </>))}
                  </ol>
                  {e.senses.length > SHOWN && !all.has(k) && (
                    <button type="button" className="text-btn small" onClick={() => setAll((a) => new Set(a).add(k))}>Show all {e.senses.length}</button>
                  )}
                </div>
              );
            })}
          </section>
        ))}
        {mine.length > 0 && rest.length > 0 && (
          <button type="button" className="text-btn small pad" onClick={() => setOther((o) => !o)}>
            {other ? "Only my languages" : `Other languages (${rest.length}): ${rest.slice(0, 4).map((g) => g.lang).join(", ")}${rest.length > 4 ? "…" : ""}`}
          </button>
        )}
        {wik.state === "done" && groups.length > 0 && (
          <p className="muted small pad word-credit">From <a href={wiktionaryPage(word)} target="_blank" rel="noopener noreferrer">Wiktionary</a> (CC BY-SA)</p>
        )}
      </div>

      {edit ? (
        <form className="word-edit" onSubmit={(e) => { e.preventDefault(); void save(edit); }}
          onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setEdit(null); root.current?.focus(); } }}>
          <label><span className="muted small">Front</span>
            <input className="text-input" dir="auto" value={edit.front} onChange={(e) => setEdit({ ...edit, front: e.target.value })} /></label>
          <label><span className="muted small">Back</span>
            <input className="text-input" dir="auto" autoFocus value={edit.back} onChange={(e) => setEdit({ ...edit, back: e.target.value })} /></label>
          <div className="word-edit-acts">
            <span className="muted small grow">Goes to {langName(edit.code)} words</span>
            <button type="button" className="btn ghost sm" onClick={() => { setEdit(null); root.current?.focus(); }}>Cancel</button>
            <button type="submit" className="btn primary sm" disabled={busy}>Save card</button>
          </div>
        </form>
      ) : (
        <div className="word-foot">
          {msg ? (
            <span className={msg.error ? "form-error" : "launcher-msg"} role="status">{msg.text}{msg.undo && <> · <button type="button" className="text-btn" onClick={() => void undo()}>Undo</button> <kbd>⌘Z</kbd></>}</span>
          ) : (
            <span className="muted">↩ Save card · Tab edit · ⌘↩ Claude · Space say it · Esc back</span>
          )}
        </div>
      )}
    </div>
  );
}
