/* Search everything (⌘K, or the magnifier): the launcher's rows (src/state/launch.ts, PLAN.md §26): topics, every
   file by title, author, tags and text, pages and things to do by name, things to make from what's typed, Ask
   Claude and a web search; with nothing typed, today's journal, what's going on and what I use most. */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { LaunchItem } from "../../shared/launch.ts";
import { launchItems, runLaunch } from "../state/launch";
import { useIndex } from "../state/store";
import { IconSearch } from "./Icons";
import { LaunchRow } from "./LaunchRow";
import { backdropClose } from "../lib/backdrop";

const CTX = { mac: false };

export function SearchDialog({ onClose }: { onClose: () => void }) {
  const ix = useIndex();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const ref = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    ref.current?.showModal();
    input.current?.focus();
    document.documentElement.classList.add("sheet-open");
    return () => document.documentElement.classList.remove("sheet-open");
  }, []);

  const hits = useMemo(() => launchItems(ix, q, CTX), [ix, q]);
  useEffect(() => { setSel(0); }, [q]);
  useEffect(() => { list.current?.querySelector(`#sr-${sel}`)?.scrollIntoView({ block: "nearest" }); }, [sel]);

  // close first, so a page or sheet it opens isn't under the dialog
  const open = (h?: LaunchItem) => { if (!h) return; ref.current?.close(); runLaunch(h, undefined, CTX); };
  function onKey(e: KeyboardEvent) {
    if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(hits.length - 1, s + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
    else if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && q.trim()) { e.preventDefault(); open(hits.find((h) => h.id === "ask")); }
    else if (e.key === "Enter") { e.preventDefault(); open(hits[sel]); }
    // A search field takes Esc for itself (clearing it), so the dialog never sees it: close here.
    else if (e.key === "Escape") { e.preventDefault(); ref.current?.close(); }
  }

  return (
    <dialog ref={ref} className="dlg search-dlg" aria-label="Search" onClose={onClose} {...backdropClose(ref)}>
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
        <p className="muted small pad search-foot">↩ opens · ⌘↩ asks Claude · “buy milk”, “j …”, “remind …”, “yt …” work too</p>
      </div>
    </dialog>
  );
}
