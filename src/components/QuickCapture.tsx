/* The Mac app's quick capture window (PLAN.md §7, milestone 21): the global shortcut (⌃⌥Space unless changed)
   opens it over whatever app is in front. A link (filled in from the clipboard when it holds one, or from the front
   Safari or Chrome tab when that's on) or a note, a topic, and for a link its status; ↩ saves and closes (⌘↩ in the
   note), Esc closes, and the focus goes back to the app I was in. It holds no vault: the topics come from the main
   window and what's saved goes to it (src/lib/native.ts), which writes it like the + sheet does. */
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { isHttpUrl, STATUSES, titleFromUrl, type Status } from "../../shared/vault.ts";
import { mac, sendCapture, type CaptureOpen, type TopicOption } from "../lib/native";
import { STATUS_LABEL } from "./bits";
import { Seg, Select } from "./ui";

type Mode = "link" | "note";
const firstUrl = (s: string) => s.match(/https?:\/\/[^\s<>"]+/)?.[0];

export function QuickCapture() {
  const [mode, setMode] = useState<Mode>("note");
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [topic, setTopic] = useState("");
  const [status, setStatus] = useState<Status>("saved");
  const [topics, setTopics] = useState<TopicOption[] | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [from, setFrom] = useState<"clip" | "tab" | null>(null);
  const first = useRef<HTMLInputElement>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  const applied = useRef(0);

  // each time the window opens: start again from the clipboard (or the front tab), and ask for the topics
  const fill = useCallback(async () => {
    const { invoke, emitTo } = await mac();
    const o = await invoke<CaptureOpen | null>("capture_take");
    void emitTo("main", "kp:capture-topics");
    if (!o || o.seq === applied.current) { requestAnimationFrame(() => text.current?.focus()); return; }
    applied.current = o.seq;
    const link = o.pageUrl ?? (o.clip ? firstUrl(o.clip) : undefined);
    const onlyLink = !!o.clip && o.clip.trim() === link;
    setMode(link ? "link" : "note");
    setUrl(link ?? "");
    setTitle(o.pageUrl ? o.pageTitle ?? "" : "");
    setNote("");
    setStatus("saved");
    setErr("");
    setBusy(false);
    setFrom(o.pageUrl ? "tab" : link && onlyLink ? "clip" : null);
    requestAnimationFrame(() => (link ? first.current : text.current)?.focus());
  }, []);

  useEffect(() => {
    let offs: (() => void)[] = [];
    void mac().then(async ({ listen }) => {
      offs = await Promise.all([
        listen("kp:capture", () => void fill()),
        listen<TopicOption[]>("kp:topics", (t) => setTopics(t)),
      ]);
    });
    void fill();
    return () => offs.forEach((o) => o());
  }, [fill]);

  const close = () => void mac().then(({ invoke }) => invoke("capture_done"));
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
    close();
  }

  const keys = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); close(); }
    else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void save(); }
  };

  return (
    <main className="qc" onKeyDown={keys}>
      <form className="form-grid" onSubmit={save}>
        <div className="qc-head">
          <Seg label="What to add" value={mode} onChange={(m) => { setMode(m); setErr(""); requestAnimationFrame(() => (m === "link" ? first.current : text.current)?.focus()); }}
            options={[{ id: "link", label: "Link" }, { id: "note", label: "Note" }]} />
          <button type="button" className="text-btn" onClick={openApp}>Open the app</button>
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
          <span className="muted small">{mode === "note" ? "⌘↩" : "↩"} saves · Esc closes</span>
          <button type="button" className="btn ghost" onClick={close}>Cancel</button>
          <button type="submit" className="btn primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </main>
  );
}
