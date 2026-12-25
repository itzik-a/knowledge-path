/* The floating scratch note (PLAN.md §28): the Mac app's small window over everything (⌃⌥N unless changed), editing
   `Scratchpad.md` through the main window (it holds no vault of its own, like the launcher). Saved as you type; a
   change from another device shows when you aren't typing. ⌘↩ saves it as a note and empties it, Esc hides it.

   Both can change the note at once, and the main window reloads itself onto new versions, so what's typed goes one
   message at a time, each saying what it was typed on from, and counts as saved only once it's answered; the main window
   puts it on the note as it is then (`ontoNote`, src/state/scratch.ts). Until 2026-12-25 it was sent without waiting:
   a change that came in while I typed was written over by the next key, and what was typed while the main window
   reloaded was gone, though the window said Saved. */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { mac, scratchHide, scratchLoad, scratchSave, scratchToNote, scratchUndo } from "../lib/native";
import { newVersionOut } from "../lib/update";

interface Msg { text: string; undo?: boolean; error?: boolean }

const SAVE_MS = 350;
/** a change from elsewhere shows once nothing has been typed for this long */
const QUIET_MS = 3000;

export function Scratchpad() {
  const [text, setText] = useState("");
  const [ready, setReady] = useState(false);
  const [locked, setLocked] = useState(false);
  const [late, setLate] = useState(false);
  const [msg, setMsg] = useState<Msg | null>(null);
  const [state, setState] = useState<"saved" | "saving" | "waiting">("saved");
  const area = useRef<HTMLTextAreaElement>(null);
  /** the text in the window; as it was when it last agreed with the note; and the note's, as last heard */
  const shown = useRef(""), agreed = useRef(""), note = useRef("");
  const timer = useRef(0), quiet = useRef(0);
  const typedAt = useRef(0), composing = useRef(false);
  const caret = useRef<number | null>(null);
  const turn = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => { document.documentElement.classList.add("scratch-page"); }, []);

  const put = (t: string) => { shown.current = t; setText(t); };
  /** One message to the main window at a time: each is typed on from what the last one left. */
  const inTurn = <T,>(f: () => Promise<T>): Promise<T> => {
    const p = turn.current.then(f);
    turn.current = p.catch(() => {});
    return p;
  };

  /** The note's text into the window, when all that was typed is saved and the typing has paused. */
  const settle = useCallback(() => {
    clearTimeout(quiet.current);
    const was = shown.current, to = note.current;
    if (was !== agreed.current || was === to) return;
    const left = QUIET_MS - (Date.now() - typedAt.current);
    if (left > 0 || composing.current) { quiet.current = window.setTimeout(settle, Math.max(left, 300)); return; }
    const at = area.current?.selectionStart ?? was.length;
    caret.current = to.startsWith(was.slice(0, at)) ? at : to.endsWith(was.slice(at)) ? to.length - (was.length - at) : Math.min(at, to.length);
    agreed.current = to;
    put(to);
  }, []);
  useLayoutEffect(() => {
    if (caret.current != null) area.current?.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  }, [text]);

  const save = useCallback((): void => {
    clearTimeout(timer.current);
    void inTurn(async () => {
      const t = shown.current;
      if (t === agreed.current) { settle(); return; }
      const again = (ms: number) => { clearTimeout(timer.current); timer.current = window.setTimeout(save, ms); };
      const r = await scratchSave(t, agreed.current);
      if (r && !r.ok) { setMsg({ text: r.text, error: true }); return; }
      if (r) { agreed.current = t; note.current = r.text; }
      else {
        // no answer: did it get there?
        const now = await scratchLoad();
        if (now) note.current = now.text;
        if (now?.text === t) agreed.current = t;
        else { setState(now ? "saving" : "waiting"); again(now ? 0 : 1000); return; }
      }
      if (shown.current !== agreed.current) { again(0); return; }
      setState("saved");
      settle();
    });
  }, [settle]);

  const hear = useCallback((r: { text: string; locked?: boolean }) => {
    setLocked(!!r.locked);
    note.current = r.text;
    settle();
  }, [settle]);

  const load = useCallback(async () => {
    // the main window may still be loading (the app just started): ask again for a while
    for (let i = 0; i < 6; i++) {
      const r = await scratchLoad();
      if (r) {
        setLate(false);
        hear(r);
        setReady(true);
        return;
      }
      setLate(true);
    }
  }, [hear]);

  useEffect(() => {
    void load();
    const offs: (() => void)[] = [];
    void mac().then(async ({ listen }) => {
      offs.push(await listen("kp:scratch-shown", () => {
        void load();
        area.current?.focus();
        // a new deploy: this window is only hidden and shown, so it reloads itself onto it when nothing waits to be saved
        void newVersionOut(60_000).then((n) => { if (n && shown.current === agreed.current) location.reload(); });
      }));
      offs.push(await listen<{ text: string; locked?: boolean }>("kp:scratch-changed", hear));
    });
    window.addEventListener("blur", save);
    window.addEventListener("pagehide", save);
    return () => {
      offs.forEach((f) => f());
      window.removeEventListener("blur", save); window.removeEventListener("pagehide", save);
      clearTimeout(timer.current); clearTimeout(quiet.current);
    };
  }, [load, save, hear]);

  function change(t: string) {
    put(t);
    setMsg(null);
    setState((s) => (t === agreed.current ? "saved" : s === "waiting" ? s : "saving"));
    typedAt.current = Date.now();
    clearTimeout(timer.current);
    timer.current = window.setTimeout(save, SAVE_MS);
  }

  async function toNote() {
    clearTimeout(timer.current);
    let sent = "";
    const r = await inTurn(() => { sent = shown.current; return scratchToNote(sent, agreed.current); });
    if (!r.ok) { setMsg({ text: r.text, error: true }); save(); return; }
    typedAt.current = 0;
    note.current = agreed.current = "";
    put(shown.current.startsWith(sent) ? shown.current.slice(sent.length) : ""); // typed on since ⌘↩
    setMsg({ text: r.text, undo: true });
    setState("saved");
    save();
  }

  async function undo() {
    const ok = await inTurn(scratchUndo);
    setMsg({ text: ok ? "Undone" : "Nothing to undo" });
    if (ok) { typedAt.current = 0; void load(); }
  }

  function onKey(e: KeyboardEvent) {
    const cmd = e.metaKey || e.ctrlKey;
    if (e.key === "Escape") { e.preventDefault(); save(); void scratchHide(); }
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
          aria-label="Scratchpad" onChange={(e) => change(e.target.value)} onKeyDown={onKey}
          onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; }} />
      )}
      <div className="scratch-foot">
        {msg ? (
          <span className={msg.error ? "form-error" : "launcher-msg"} role="status">{msg.text}{msg.undo && <> · <button type="button" className="text-btn" onClick={() => void undo()}>Undo</button></>}</span>
        ) : state === "waiting" ? (
          <span className="form-error" role="status">Not saved yet: trying again…</span>
        ) : (
          <span className="muted">{state === "saved" ? "Saved" : "Saving…"} · ⌘↩ save as a note · Esc hides</span>
        )}
        <button type="button" className="text-btn" disabled={!text.trim() || locked} onClick={() => void toNote()}>Save as note</button>
      </div>
    </main>
  );
}
