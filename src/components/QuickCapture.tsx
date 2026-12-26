/* The Mac app's capture form (PLAN.md §7, milestone 21), inside the launcher (components/Launcher.tsx, PLAN.md §26):
   Tab or "Choose a topic…" opens it with the link (the clipboard's or the front browser tab's) or what's typed. A link
   or a note, a topic, and for a link its status; ↩ saves (⌘↩ in the note), Esc goes back to the search (a second one,
   when that would lose something typed). It holds no vault: the topics come from the main window and what's saved goes
   to it (src/lib/native.ts), which writes it like the + sheet does. */
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { isHttpUrl, STATUSES, titleFromUrl, type Status } from "../../shared/vault.ts";
import { mac, sendCapture, type TopicOption } from "../lib/native";
import { STATUS_LABEL } from "../lib/status";
import { Seg, Select } from "./ui";

type Mode = "link" | "note";

/** What the form starts with: the launcher's link or text. `sent`: from a knowledgehub:// link, so it's nowhere else
    (text typed in the search is still there when I go back). */
export interface CaptureStart { mode: Mode; url?: string; title?: string; note?: string; from?: "clip" | "tab" | null; sent?: boolean }

export function QuickCapture({ start, kept, next, onTyped, onBack, onSaved }: {
  start: CaptureStart; onBack: () => void; onSaved: (text: string) => void;
  /** still here from before the window was put away; a link that came meanwhile waits for it */
  kept?: boolean; next?: boolean;
  /** whether there's something of mine in it, for the launcher to keep it */
  onTyped?: (yes: boolean) => void;
}) {
  const [mode, setMode] = useState<Mode>(start.mode);
  const [url, setUrl] = useState(start.url ?? "");
  const [title, setTitle] = useState(start.title ?? "");
  const [note, setNote] = useState(start.note ?? "");
  const [topic, setTopic] = useState("");
  const [status, setStatus] = useState<Status>("saved");
  const [topics, setTopics] = useState<TopicOption[] | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [from, setFrom] = useState(start.from ?? null);
  const first = useRef<HTMLInputElement>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  const [sure, setSure] = useState(false);

  const some = !!(url.trim() || title.trim() || note.trim());
  const changed = url !== (start.url ?? "") || title !== (start.title ?? "") || note !== (start.note ?? "");
  const mine = some && (changed || !start.from);
  useEffect(() => { onTyped?.(mine); return () => onTyped?.(false); }, [mine]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setSure(false), [url, title, note]);
  /** Back to the search: what only this form has goes the second time. */
  const leave = () => { if (some && (changed || start.sent) && !sure) setSure(true); else onBack(); };

  // the topics come from the main window
  useEffect(() => {
    let off: (() => void) | undefined;
    void mac().then(async ({ listen, emitTo }) => {
      off = await listen<TopicOption[]>("kp:topics", (t) => setTopics(t));
      void emitTo("main", "kp:capture-topics");
    });
    requestAnimationFrame(() => (start.mode === "link" ? first.current : text.current)?.focus());
    return () => off?.();
  }, [start]);

  const openApp = () => void mac().then(({ invoke }) => invoke("capture_open_app"));

  async function save(e?: FormEvent) {
    e?.preventDefault();
    if (busy) return;
    if (mode === "link" && url.trim() && !isHttpUrl(url)) { setErr("That doesn't look like a web address (it should start with https://)."); return; }
    if (mode === "link" && !url.trim() && !title.trim()) { setErr("Give it a title or a link."); return; }
    if (mode === "note" && !note.trim() && !title.trim()) { setErr("Write something first."); return; }
    setBusy(true);
    const r = await sendCapture({ mode, url: url.trim() || undefined, title: title.trim() || undefined, note: note.trim() || undefined, topics: topic ? [topic] : [], status });
    setBusy(false);
    if (!r.ok) { setErr(r.text); return; }
    onSaved(r.text);
  }

  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); leave(); }
    else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void save(); }
  };

  return (
    <main className="qc" onKeyDown={keys}>
      <form className="form-grid" onSubmit={save}>
        <div className="qc-head">
          <Seg label="What to add" value={mode} onChange={(m) => { setMode(m); setErr(""); requestAnimationFrame(() => (m === "link" ? first.current : text.current)?.focus()); }}
            options={[{ id: "link", label: "Link" }, { id: "note", label: "Note" }]} />
          <span className="qc-head-end">
            <button type="button" className="text-btn" onClick={leave}>Back to search</button>
            <button type="button" className="text-btn" onClick={openApp}>Open the app</button>
          </span>
        </div>
        {mode === "link" && (
          <>
            <label className="field">
              <span className="field-label">Link{from === "clip" ? " (from the clipboard)" : from === "tab" ? " (the tab in front)" : ""}</span>
              <input ref={first} className="text-input" type="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder="https://…"
                value={url} onChange={(e) => { setUrl(e.target.value); setErr(""); setFrom(null); }} />
            </label>
            <label className="field">
              <span className="field-label">Title</span>
              <input className="text-input" dir="auto" placeholder={isHttpUrl(url) ? `${titleFromUrl(url)} (filled in after the sync)` : "Optional"} value={title} onChange={(e) => setTitle(e.target.value)} />
            </label>
          </>
        )}
        {mode === "note" && (
          <label className="field">
            <span className="field-label">Title</span>
            <input ref={first} className="text-input" dir="auto" placeholder="Optional: else the first line" value={title} onChange={(e) => { setTitle(e.target.value); setErr(""); }} />
          </label>
        )}
        <label className="field">
          <span className="field-label">Note</span>
          <textarea ref={text} className="text-input" dir="auto" rows={mode === "note" ? 5 : 2} placeholder={mode === "link" ? "Optional" : "Write it down… (⌘↩ saves)"}
            value={note} onChange={(e) => { setNote(e.target.value); setErr(""); }} />
        </label>
        <div className="qc-row">
          <label className="field">
            <span className="field-label">Topic</span>
            <Select label="Topic" value={topic} onChange={setTopic}
              options={[{ id: "", label: topics ? "None: the Inbox" : "Loading…" }, ...(topics ?? []).map((t) => ({ id: t.id, label: t.label }))]} />
          </label>
          {mode === "link" && (
            <label className="field">
              <span className="field-label">Status</span>
              <Select label="Status" value={status} onChange={(v) => setStatus(v as Status)} options={STATUSES.map((s) => ({ id: s, label: STATUS_LABEL[s] }))} />
            </label>
          )}
        </div>
        {err && <p className="form-error" role="alert">{err}</p>}
        <div className="qc-actions">
          <span className="muted small" role="status">{sure ? `Not saved yet: ${mode === "note" ? "⌘↩" : "↩"} saves it, Esc again discards it`
            : kept ? `Kept from before, not saved yet${next ? ". What you just sent comes after it" : ""}`
            : `${mode === "note" ? "⌘↩" : "↩"} saves · Esc goes back`}</span>
          <button type="button" className="btn ghost" onClick={leave}>{sure ? "Discard" : "Back"}</button>
          <button type="submit" className="btn primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </main>
  );
}
