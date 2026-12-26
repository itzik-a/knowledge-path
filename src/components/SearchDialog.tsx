/* Search everything (⌘K, or the magnifier): the launcher's rows (src/state/launch.ts, PLAN.md §26): topics, every
   file by title, author, tags and text, pages and things to do by name, things to make from what's typed, Ask
   Claude and a web search; with nothing typed, today's journal, what's going on and what I use most. */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { LaunchItem } from "../../shared/launch.ts";
import { launchItems, runLaunch, undoLaunch } from "../state/launch";
import { askWord } from "../state/words";
import { WordView, type WordHost, type WordStart } from "./WordView";
import { ExpenseView, type ExpenseHost } from "./ExpenseView";
import { ClipView, type ClipHost, type ClipStart } from "./ClipView";
import type { ClipReq } from "../../shared/clip.ts";
import { askClip } from "../state/clip";
import { canPreview, PreviewPane, usePreviewPref } from "./LaunchPreview";
import { useMedia } from "../lib/media";
import { previewOf } from "../state/preview";
import type { ExpenseQuery } from "../../shared/expense.ts";
import { go } from "../lib/route";
import { hideToast } from "../lib/toast";
import { useIndex } from "../state/store";
import { IconSearch } from "./Icons";
import { LaunchRow } from "./LaunchRow";
import { backdropClose } from "../lib/backdrop";
import { isAnswer, useAnswer } from "../lib/answers";
import { showToast } from "../lib/toast";

const CTX = { mac: false };

/** `word`: open on a word straight away (the Mac launcher hands one over, PLAN.md §27). */
export function SearchDialog({ onClose, word: startWord }: { onClose: () => void; word?: WordStart }) {
  const ix = useIndex();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const [word, setWord] = useState<WordStart | null>(startWord ?? null);
  const [expense, setExpense] = useState<ExpenseQuery | null>(null);
  const [clip, setClip] = useState<ClipStart | null>(null);
  const expUndo = useRef<(() => void) | null>(null);
  const ref = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    ref.current?.showModal();
    input.current?.focus();
    document.documentElement.classList.add("sheet-open");
    return () => document.documentElement.classList.remove("sheet-open");
  }, []);

  const found = useMemo(() => launchItems(ix, q, CTX), [ix, q]);
  // a sum, a unit, a currency: the first row (PLAN.md §28)
  const answer = useAnswer(q);
  const hits = useMemo(() => (answer ? [answer, ...found] : found), [answer, found]);
  // the preview pane (PLAN.md §28), on a wide screen
  const [previewOn, togglePreview] = usePreviewPref();
  const wide = useMedia("(min-width: 1000px) and (pointer: fine)");
  const pane = previewOn && wide;
  const cur = hits[sel];
  const preview = useMemo(() => (pane && canPreview(cur) ? previewOf(ix, cur!.id) : null), [pane, cur, ix]);
  useEffect(() => { setSel(0); }, [q]);
  useEffect(() => { list.current?.querySelector(`#sr-${sel}`)?.scrollIntoView({ block: "nearest" }); }, [sel]);

  // close first, so a page or sheet it opens isn't under the dialog
  const open = (h?: LaunchItem) => {
    if (!h) return;
    // a word opens here, in place of the rows
    if (h.id === "word:look") { setWord(JSON.parse(h.arg ?? "{}") as WordStart); return; }
    if (h.id.startsWith("clip:")) {
      // read inside the key press or tap, which the browser asks for
      const req = JSON.parse(h.arg ?? "{}") as ClipReq;
      navigator.clipboard.readText().then(
        (t) => { if (t.trim()) setClip({ req, text: t.trim() }); else showToast("The clipboard has no text"); },
        () => showToast("Couldn't read the clipboard (the browser didn't allow it)"),
      );
      return;
    }
    if (h.id === "fin:expense") { setExpense(JSON.parse(h.arg ?? "{}") as ExpenseQuery); return; }
    if (h.id.startsWith("layout:")) { setQ(h.arg ?? ""); input.current?.focus(); return; }
    if (isAnswer(h)) { if (h.arg != null) void copy(h.arg); return; }
    ref.current?.close();
    runLaunch(h, undefined, CTX);
  };
  // a quick expense (PLAN.md §28): Finance's code is loaded only now
  const fin = () => import("../finance/quick");
  const expenseHost: ExpenseHost = {
    state: async () => (await fin()).quickState(),
    unlock: async (pin) => (await fin()).quickUnlock(pin),
    add: async (e) => {
      const r = (await fin()).quickAdd(e);
      if (r.ok && r.undo) {
        const u = r.undo;
        expUndo.current = u;
        showToast(r.text, { label: "Undo", run: () => { expUndo.current = null; u(); } });
      }
      return { ok: r.ok, text: r.text, undo: !!r.undo };
    },
    undo: async () => { const u = expUndo.current; expUndo.current = null; if (!u) return false; hideToast(); u(); return true; },
    openFinance: () => { ref.current?.close(); go("#finance"); },
  };

  const clipHost: ClipHost = {
    ask: askClip,
    save: async (req, text, answer, model) => runLaunch({ id: "clip:save", icon: "", title: "", arg: JSON.stringify({ req, text, answer, model }) }, undefined, CTX),
    copy: (t) => navigator.clipboard.writeText(t),
    undo: async () => undoLaunch(),
  };

  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); showToast(`Copied ${text}`); ref.current?.close(); }
    catch { showToast("Couldn't copy"); }
  }
  const wordHost: WordHost = {
    save: async (code, front, back) => runLaunch({ id: "word:save", icon: "", title: "", arg: JSON.stringify({ code, front, back }) }, undefined, CTX),
    undo: async () => undoLaunch(),
    ask: askWord,
  };
  function onKey(e: KeyboardEvent) {
    if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(hits.length - 1, s + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
    else if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && q.trim()) { e.preventDefault(); open(hits.find((h) => h.id === "ask")); }
    else if (e.key === "Enter") { e.preventDefault(); open(hits[sel]); }
    else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "p") { e.preventDefault(); togglePreview(); }
    // A search field takes Esc for itself (clearing it), so the dialog never sees it: close here.
    else if (e.key === "Escape") { e.preventDefault(); ref.current?.close(); }
  }

  return (
    <dialog ref={ref} className={`dlg search-dlg${pane && !word && !expense && !clip ? " has-preview" : ""}`} aria-label="Search" onClose={onClose} {...backdropClose(ref)}
      onCancel={(e) => { if (word || expense || clip) e.preventDefault(); }}>
      {clip ? (
        <ClipView start={clip} host={clipHost} onBack={() => { setClip(null); requestAnimationFrame(() => input.current?.focus()); }}
          onDone={(ms) => setTimeout(() => ref.current?.close(), Math.min(ms, 1200))} />
      ) : expense ? (
        <ExpenseView start={expense} host={expenseHost} onBack={() => { setExpense(null); requestAnimationFrame(() => input.current?.focus()); }}
          onDone={(ms) => setTimeout(() => ref.current?.close(), Math.min(ms, 1200))} />
      ) : word ? (
        <WordView start={word} host={wordHost} onBack={() => { setWord(null); requestAnimationFrame(() => input.current?.focus()); }} />
      ) : (
      <div className="search-dlg-body">
        <label className="search big">
          <IconSearch />
          <input ref={input} type="search" dir="auto" placeholder="Search, go to, or type to add…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey}
            aria-label="Search" aria-controls="search-results" aria-activedescendant={hits[sel] ? `sr-${sel}` : undefined} enterKeyHint="go" />
          <button type="button" className="btn ghost sm" onClick={() => ref.current?.close()}>Cancel</button>
        </label>
        <div className={`launcher-split${pane ? " on" : ""}`}>
          <ul ref={list} id="search-results" className="search-results" role="listbox">
            {hits.map((h, i) => <LaunchRow key={h.id} item={h} i={i} sel={i === sel} prefix="sr" onPick={open} onHover={setSel} />)}
          </ul>
          {pane && <PreviewPane item={cur} preview={preview} />}
        </div>
        <p className="muted small pad search-foot">↩ opens · ⌘↩ asks Claude{wide ? " · ⌘P preview" : ""} · “buy milk”, “def kot”, “12*3”, “100 usd in ils”, “yt …” work too</p>
      </div>
      )}
    </dialog>
  );
}
