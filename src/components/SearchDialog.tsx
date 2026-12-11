/* Search everything (⌘K, or the magnifier): the launcher's rows (src/state/launch.ts, PLAN.md §26): topics, every
   file by title, author, tags and text, pages and things to do by name, things to make from what's typed, Ask
   Claude and a web search; with nothing typed, today's journal, what's going on and what I use most. */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { LaunchItem } from "../../shared/launch.ts";
import { launchItems, runLaunch, undoLaunch } from "../state/launch";
import { askWord } from "../state/words";
import { WordView, type WordHost, type WordStart } from "./WordView";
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
  useEffect(() => { setSel(0); }, [q]);
  useEffect(() => { list.current?.querySelector(`#sr-${sel}`)?.scrollIntoView({ block: "nearest" }); }, [sel]);

  // close first, so a page or sheet it opens isn't under the dialog
  const open = (h?: LaunchItem) => {
    if (!h) return;
    // a word opens here, in place of the rows
    if (h.id === "word:look") { setWord(JSON.parse(h.arg ?? "{}") as WordStart); return; }
    if (h.id.startsWith("layout:")) { setQ(h.arg ?? ""); input.current?.focus(); return; }
    if (isAnswer(h)) { if (h.arg != null) void copy(h.arg); return; }
    ref.current?.close();
    runLaunch(h, undefined, CTX);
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
    // A search field takes Esc for itself (clearing it), so the dialog never sees it: close here.
    else if (e.key === "Escape") { e.preventDefault(); ref.current?.close(); }
  }

  return (
    <dialog ref={ref} className="dlg search-dlg" aria-label="Search" onClose={onClose} {...backdropClose(ref)}
      onCancel={(e) => { if (word) e.preventDefault(); }}>
      {word ? (
        <WordView start={word} host={wordHost} onBack={() => { setWord(null); requestAnimationFrame(() => input.current?.focus()); }} />
      ) : (
      <div className="search-dlg-body">
        <label className="search big">
          <IconSearch />
          <input ref={input} type="search" dir="auto" placeholder="Search, go to, or type to add…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey}
            aria-label="Search" aria-controls="search-results" aria-activedescendant={hits[sel] ? `sr-${sel}` : undefined} enterKeyHint="go" />
          <button type="button" className="btn ghost sm" onClick={() => ref.current?.close()}>Cancel</button>
        </label>
        <ul ref={list} id="search-results" className="search-results" role="listbox">
          {hits.map((h, i) => <LaunchRow key={h.id} item={h} i={i} sel={i === sel} prefix="sr" onPick={open} onHover={setSel} />)}
        </ul>
        <p className="muted small pad search-foot">↩ opens · ⌘↩ asks Claude · “buy milk”, “def kot”, “12*3”, “100 usd in ils”, “yt …” work too</p>
      </div>
      )}
    </dialog>
  );
}
