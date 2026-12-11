/* The floating scratch note (PLAN.md §28): the Mac app's small window over everything (⌃⌥N unless changed), editing
   `Scratchpad.md` through the main window (it holds no vault of its own, like the launcher). Saved as you type; a
   change from another device shows when you aren't typing. ⌘↩ saves it as a note and empties it, Esc hides it. */
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { mac, scratchHide, scratchLoad, scratchSave, scratchToNote, scratchUndo } from "../lib/native";
import { newVersionOut } from "../lib/update";

interface Msg { text: string; undo?: boolean; error?: boolean }

const SAVE_MS = 350;
/** typing within this long keeps a change from elsewhere from replacing the text */
const QUIET_MS = 3000;

export function Scratchpad() {
  const [text, setText] = useState("");
  const [ready, setReady] = useState(false);
  const [locked, setLocked] = useState(false);
  const [late, setLate] = useState(false);
  const [msg, setMsg] = useState<Msg | null>(null);
  const [saved, setSaved] = useState(true);
  const area = useRef<HTMLTextAreaElement>(null);
  const pending = useRef<string | null>(null);
  const timer = useRef(0);
  const typedAt = useRef(0);

  useEffect(() => { document.documentElement.classList.add("scratch-page"); }, []);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    if (pending.current == null) return;
    const t = pending.current;
    pending.current = null;
    void scratchSave(t).then(() => setSaved(true));
  }, []);

  const load = useCallback(async () => {
    // the main window may still be loading (the app just started): ask again for a while
    for (let i = 0; i < 6; i++) {
      const r = await scratchLoad();
      if (r) {
        setLate(false);
        setLocked(!!r.locked);
        if (pending.current == null && Date.now() - typedAt.current > QUIET_MS) setText(r.text);
        setReady(true);
        return;
      }
      setLate(true);
    }
  }, []);

  useEffect(() => {
    void load();
    const offs: (() => void)[] = [];
    void mac().then(async ({ listen }) => {
      offs.push(await listen("kp:scratch-shown", () => {
        void load();
        area.current?.focus();
        // a new deploy: this window is only hidden and shown, so it reloads itself onto it when nothing waits to be saved
        void newVersionOut(60_000).then((n) => { if (n && pending.current == null) location.reload(); });
      }));
      offs.push(await listen<{ text: string; locked?: boolean }>("kp:scratch-changed", (r) => {
        if (pending.current != null || Date.now() - typedAt.current < QUIET_MS) return;
        setLocked(!!r.locked);
        setText(r.text);
      }));
    });
    const leave = () => flush();
    window.addEventListener("blur", leave);
    window.addEventListener("pagehide", leave);
    return () => { offs.forEach((f) => f()); window.removeEventListener("blur", leave); window.removeEventListener("pagehide", leave); };
  }, [load, flush]);

  function change(t: string) {
    setText(t);
    setMsg(null);
    setSaved(false);
    typedAt.current = Date.now();
    pending.current = t;
    clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, SAVE_MS);
  }

  async function toNote() {
    flush();
    const r = await scratchToNote(text);
    if (!r.ok) { setMsg({ text: r.text, error: true }); return; }
    pending.current = null;
    typedAt.current = 0;
    setText("");
    setMsg({ text: r.text, undo: true });
  }

  async function undo() {
    const ok = await scratchUndo();
    setMsg({ text: ok ? "Undone" : "Nothing to undo" });
    if (ok) { typedAt.current = 0; void load(); }
  }

  function onKey(e: KeyboardEvent) {
    const cmd = e.metaKey || e.ctrlKey;
    if (e.key === "Escape") { e.preventDefault(); flush(); void scratchHide(); }
    else if (cmd && e.key === "Enter") { e.preventDefault(); void toNote(); }
    // ⌘Z is the text's own undo, except right after Save as note, with nothing typed since
    else if (cmd && e.key.toLowerCase() === "z" && msg?.undo && !text) { e.preventDefault(); void undo(); }
  }

  return (
    <main className="scratch">
      {locked ? (
        <p className="muted pad">The scratchpad is a locked note: open it in the app to read it.</p>
      ) : (
        <textarea ref={area} className="scratch-text" dir="auto" autoFocus spellCheck value={text} disabled={!ready}
          placeholder={ready ? "Jot something down…" : late ? "The app's window isn't answering yet (still loading?)" : ""}
          aria-label="Scratchpad" onChange={(e) => change(e.target.value)} onKeyDown={onKey} />
      )}
      <div className="scratch-foot">
        {msg ? (
          <span className={msg.error ? "form-error" : "launcher-msg"} role="status">{msg.text}{msg.undo && <> · <button type="button" className="text-btn" onClick={() => void undo()}>Undo</button></>}</span>
        ) : (
          <span className="muted">{saved ? "Saved" : "Saving…"} · ⌘↩ save as a note · Esc hides</span>
        )}
        <button type="button" className="text-btn" disabled={!text.trim() || locked} onClick={() => void toNote()}>Save as note</button>
      </div>
    </main>
  );
}
