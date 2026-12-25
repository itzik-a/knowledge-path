/* The Mac app's launcher (PLAN.md §26): the global shortcut (⌃⌥Space unless changed) opens it over whatever app is
   in front. A search field and rows, which the main window builds (src/state/launch.ts) and runs: what's found,
   pages and things to do by name, things to make from what's typed, Ask Claude and a web search; with nothing typed,
   the link on the clipboard or in the front browser tab, what's going on and what I use most. The Mac's apps are found
   and opened here, without the main window (PLAN.md §53). ↑ ↓ choose, ↩ runs,
   ⌘↩ asks Claude, ⌘K lists a row's other actions, Tab opens the capture form (components/QuickCapture.tsx), Esc
   closes; after a change, ⌘Z undoes it. It holds no vault: only the main window writes. */
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { LaunchCtx, LaunchItem } from "../../shared/launch.ts";
import { isHttpUrl } from "../../shared/vault.ts";
import { clipAsk, finRequest, isPanel, scratchShow, launchPreview, launchQuery, launchRun, launchUndo, mac, wordAsk, writeClipboard, type CaptureOpen } from "../lib/native";
import { ExpenseView, type ExpenseHost } from "./ExpenseView";
import { ClipView, type ClipHost, type ClipStart } from "./ClipView";
import type { ClipReq } from "../../shared/clip.ts";
import { canPreview, PreviewPane, useMedia, usePreviewPref } from "./LaunchPreview";
import type { LaunchPreview } from "../../shared/launch.ts";
import type { ExpenseQuery } from "../../shared/expense.ts";
import type { LaunchResult } from "../../shared/launch.ts";
import type { QuickState } from "../finance/quick";
import { IconSearch } from "./Icons";
import { LaunchRow } from "./LaunchRow";
import { QuickCapture, type CaptureStart } from "./QuickCapture";
import { newVersionOut } from "../lib/update";
import { isAnswer, useAnswer } from "../lib/answers";
import { appPath, appRows, withApps, type MacApp } from "../../shared/apps.ts";
import { appDo, macApps, recentApps } from "../lib/apps";
import { WordView, type WordHost, type WordStart } from "./WordView";

interface Msg { text: string; undo?: boolean; error?: boolean }

export function Launcher() {
  const [ctx, setCtx] = useState<LaunchCtx>({ mac: true });
  const [q, setQ] = useState("");
  const [items, setItems] = useState<LaunchItem[] | null>(null);
  const [late, setLate] = useState(false);
  const [sel, setSel] = useState(0);
  const [menu, setMenu] = useState<number | null>(null);
  const [form, setForm] = useState<CaptureStart | null>(null);
  const [word, setWord] = useState<WordStart | null>(null);
  const [expense, setExpense] = useState<ExpenseQuery | null>(null);
  const [clip, setClip] = useState<ClipStart | null>(null);
  const [msg, setMsg] = useState<Msg | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const applied = useRef(0);
  const asked = useRef(0);
  const closer = useRef(0);
  const panel = isPanel();
  // a sum, a unit, a currency: worked out here, the first row (PLAN.md §28)
  const answer = useAnswer(q);
  // the Mac's apps, listed again at each opening (PLAN.md §53): here before the main window answers
  const [apps, setApps] = useState<MacApp[]>([]);
  const found = useMemo(() => appRows(q, apps, recentApps(), Date.now()), [q, apps]);
  const named = withApps(items, found);
  const rows = answer ? [answer, ...(named ?? [])] : named;
  // the preview pane (PLAN.md §28): only in a window wide enough for it (an app build since §28)
  const [previewOn, togglePreview] = usePreviewPref();
  const wide = useMedia("(min-width: 800px)");
  const pane = previewOn && wide;
  const [preview, setPreview] = useState<LaunchPreview | null | undefined>(undefined);
  const previews = useRef(new Map<string, LaunchPreview | null>());

  useEffect(() => {
    document.documentElement.classList.add("launcher-page");
    if (panel) document.documentElement.classList.add("launcher-panel");
  }, [panel]);

  const focus = () => requestAnimationFrame(() => { input.current?.focus(); input.current?.select(); });

  // each time the window opens: start again, with the clipboard and the front tab
  const fill = useCallback(async () => {
    const { invoke } = await mac();
    void macApps().then(setApps);
    const o = await invoke<CaptureOpen | null>("capture_take");
    if (!o || o.seq === applied.current) { focus(); return; }
    applied.current = o.seq;
    previews.current.clear();
    clearTimeout(closer.current);
    const c: LaunchCtx = { mac: true, clip: o.clip ?? null, pageUrl: o.pageUrl ?? null, pageTitle: o.pageTitle ?? null };
    setCtx(c);
    setQ(""); setForm(null); setWord(null); setExpense(null); setClip(null); setMsg(null); setMenu(null); setSel(0); setBusy(false);
    focus();
    if (o.intent) follow(o.intent);
    else checkUpdate();
  }, []);

  // a new deploy: this window is only ever hidden and shown, so it reloads itself onto it (when nothing's typed
  // yet; the reloaded page takes the same opening from Rust) and asks the main window to look too
  function checkUpdate() {
    void mac().then(({ emitTo }) => emitTo("main", "kp:update-check", {}));
    void newVersionOut(60_000).then((n) => { if (n && !input.current?.value && !document.querySelector(".word-view, .qc")) location.reload(); });
  }

  // a knowledgehub:// link: search for it, open the form with it, or save it at once
  function follow({ kind, params: p }: { kind: string; params: Record<string, string> }) {
    const text = p.text ?? p.q ?? "";
    if (kind === "search") { setQ(p.q ?? p.text ?? ""); return; }
    if (kind === "capture") { setForm(p.url ? { mode: "link", url: p.url, title: p.title, note: p.text } : { mode: "note", title: p.title, note: text }); return; }
    if (!text.trim()) { setQ(""); return; }
    // any web page can open a knowledgehub:// link, so what it brings waits for ↩ here instead of going straight
    // into the vault: a note in the note form, a journal line or shopping items as the typed command
    if (kind === "note") { setForm({ mode: "note", title: p.title, note: text }); return; }
    const word = kind === "journal" ? "journal" : kind === "shop" ? "buy" : null;
    if (!word) { setQ(text); return; }
    setQ(`${word} ${text.replace(/\s+/g, " ").trim()}`);
    setMsg({ text: "From a knowledgehub:// link: ↩ saves it" });
  }

  useEffect(() => {
    let off: (() => void) | undefined;
    void mac().then(async ({ listen }) => { off = await listen("kp:capture", () => void fill()); });
    void fill();
    return () => off?.();
  }, [fill]);

  // the rows, from the main window
  useEffect(() => {
    const my = ++asked.current;
    // no answer: the main window may be loading (a reload onto a new version), so ask again for a while
    const ask = (tries: number) => void launchQuery(q, ctx).then((r) => {
      if (my !== asked.current) return;
      setLate(r == null);
      if (r) { setItems(r); setSel(0); setMenu(null); }
      else if (tries > 0) setTimeout(() => { if (my === asked.current) ask(tries - 1); }, 500);
    });
    ask(6);
  }, [q, ctx]);

  useEffect(() => { list.current?.querySelector(`#lr-${sel}`)?.scrollIntoView({ block: "nearest" }); }, [sel]);

  const close = () => { clearTimeout(closer.current); void mac().then(({ invoke }) => invoke("capture_done")); };
  const openApp = () => void mac().then(({ invoke }) => invoke("capture_open_app"));
  const closeSoon = (ms: number) => { clearTimeout(closer.current); closer.current = window.setTimeout(close, ms); };
  const say = (m: Msg, ms?: number) => { setMsg(m); if (ms) closeSoon(ms); };

  function formFor(it?: LaunchItem): CaptureStart {
    if (it?.id === "cap:link") return { mode: "link", url: it.arg, title: ctx.pageUrl === it.arg ? ctx.pageTitle ?? "" : "", from: ctx.pageUrl === it.arg ? "tab" : "clip" };
    const s = q.trim();
    if (isHttpUrl(s)) return { mode: "link", url: s };
    if (s) return { mode: "note", note: s };
    const link = items?.find((x) => x.id === "cap:link");
    return link ? formFor(link) : { mode: "note" };
  }

  async function run(it: LaunchItem | undefined, action?: string) {
    if (!it || busy) return;
    setMenu(null);
    const act = it.actions?.find((a) => a.id === action);
    if (act?.copy != null) {
      // here, inside the key press: the clipboard wants it so
      try { await writeClipboard(act.copy); say({ text: "Copied" }, 900); } catch { say({ text: "Couldn't copy", error: true }); }
      return;
    }
    const app = appPath(it);
    if (app) {
      const how = action ?? "open";
      setBusy(true);
      setMsg({ text: how === "quit" ? `Asking ${it.title} to quit…` : `Opening ${it.title}…` });
      const err = await appDo(app, how);
      setBusy(false);
      // opened or shown in Finder: the Mac's side has put this window away
      if (err) say({ text: err, error: true });
      else if (how === "quit") say({ text: `Asked ${it.title} to quit` }, 900);
      return;
    }
    if (it.id === "cap:link" && action === "form") { setForm(formFor(it)); return; }
    if (it.id === "word:look") { setMsg(null); setWord(JSON.parse(it.arg ?? "{}") as WordStart); return; }
    // the floating scratch note (PLAN.md §28); an app built before it opens the note in the main window
    if (it.id === "go:scratch" && !action) { if (await scratchShow()) { close(); return; } }
    if (it.id.startsWith("clip:")) {
      if (!ctx.clip?.trim()) { say({ text: "The clipboard has no text", error: true }); return; }
      setMsg(null); setClip({ req: JSON.parse(it.arg ?? "{}") as ClipReq, text: ctx.clip.trim() }); return;
    }
    if (it.id === "fin:expense") { setMsg(null); setExpense(JSON.parse(it.arg ?? "{}") as ExpenseQuery); return; }
    if (it.id.startsWith("layout:")) { setQ(it.arg ?? ""); setMsg(null); focus(); return; }
    if (isAnswer(it)) {
      if (it.arg == null) return;
      try { await writeClipboard(it.arg); say({ text: `Copied ${it.arg}` }, 900); } catch { say({ text: "Couldn't copy", error: true }); }
      return;
    }
    setBusy(true);
    const r = await launchRun(it, action, ctx);
    setBusy(false);
    if (!r.ok) { say({ text: r.text ?? "That didn't work", error: true }); return; }
    if (r.copy != null) { try { await writeClipboard(r.copy); } catch { say({ text: "Couldn't copy", error: true }); return; } }
    if (r.open) { openApp(); return; }
    say({ text: r.text ?? "Done", undo: r.undo }, r.undo ? 2600 : 1100);
  }

  async function undo() {
    clearTimeout(closer.current);
    const ok = await launchUndo();
    say({ text: ok ? "Undone" : "Nothing to undo" }, 800);
  }

  // the word view saves and asks Claude through the main window
  const wordHost: WordHost = {
    save: (code, front, back) => launchRun({ id: "word:save", icon: "", title: "", arg: JSON.stringify({ code, front, back }) }, undefined, ctx),
    undo: launchUndo,
    ask: wordAsk,
  };

  // a quick expense goes to Finance in the main window (PLAN.md §28)
  const expenseHost: ExpenseHost = {
    state: () => finRequest<QuickState>("state"),
    unlock: (pin) => finRequest<{ ok: boolean; text?: string; state?: QuickState }>("unlock", { pin }),
    add: (e) => finRequest<LaunchResult>("add", { expense: e }),
    undo: launchUndo,
    openFinance: () => void launchRun({ id: "go:finance", icon: "", title: "", href: "#finance" }, undefined, ctx).then(openApp),
  };

  // Claude on the clipboard: asked by the main window, which has the key (PLAN.md §28)
  const clipHost: ClipHost = {
    ask: clipAsk,
    save: (req, text, answer, model) => launchRun({ id: "clip:save", icon: "", title: "", arg: JSON.stringify({ req, text, answer, model }) }, undefined, ctx),
    copy: writeClipboard,
    undo: launchUndo,
  };

  const cur = rows?.[sel];

  useEffect(() => {
    if (!pane || !cur || !canPreview(cur)) { setPreview(null); return; }
    const id = cur.id;
    const have = previews.current.get(id);
    if (have !== undefined) { setPreview(have); return; }
    setPreview(undefined);
    let on = true;
    const t = setTimeout(() => void launchPreview(id).then((p) => { previews.current.set(id, p); if (on) setPreview(p); }), 60);
    return () => { on = false; clearTimeout(t); };
  }, [pane, cur?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const actions = cur?.actions ?? [];

  function onKey(e: KeyboardEvent) {
    const cmd = e.metaKey || e.ctrlKey;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const d = e.key === "ArrowDown" ? 1 : -1;
      if (menu != null) setMenu((m) => Math.max(0, Math.min(actions.length - 1, (m ?? 0) + d)));
      else if (cmd) setSel(d > 0 ? (rows?.length ?? 1) - 1 : 0);
      else setSel((s) => Math.max(0, Math.min((rows?.length ?? 1) - 1, s + d)));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (menu != null) void run(cur, actions[menu]?.id);
      else if (cmd) void run(items?.find((x) => x.id === "ask"));
      else void run(cur);
    } else if (cmd && e.key.toLowerCase() === "p") {
      e.preventDefault();
      togglePreview();
    } else if (cmd && e.key.toLowerCase() === "k") {
      e.preventDefault();
      setMenu((m) => (m != null || !actions.length ? null : 0));
    } else if (cmd && e.key.toLowerCase() === "z" && msg?.undo && !q) {
      e.preventDefault();
      void undo();
    } else if (e.key === "Tab" && !e.shiftKey) {
      e.preventDefault();
      setForm(formFor(cur?.id === "cap:link" ? cur : undefined));
    } else if (e.key === "Escape") {
      e.preventDefault();
      if (menu != null) setMenu(null); else close();
    }
  }

  return (
    <main className={`launcher${panel ? " panel" : ""}`} onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className={`launcher-box${pane && !word && !form && !expense && !clip ? "" : " narrow"}`}>
        {clip ? (
          <ClipView start={clip} host={clipHost} onBack={() => { setClip(null); focus(); }} onDone={closeSoon} />
        ) : expense ? (
          <ExpenseView start={expense} host={expenseHost} onBack={() => { setExpense(null); focus(); }} onDone={closeSoon} />
        ) : word ? (
          <WordView start={word} host={wordHost} onBack={() => { setWord(null); focus(); }} />
        ) : form ? (
          <QuickCapture start={form} onBack={() => { setForm(null); focus(); }} onSaved={(t) => { setForm(null); say({ text: t }, 1100); }} />
        ) : (
          <>
            <label className="launcher-search">
              <IconSearch />
              <input ref={input} type="text" dir="auto" autoCapitalize="off" autoCorrect="off" spellCheck={false}
                placeholder={apps.length ? "Search, open an app, or type to add…" : "Search, go to, or type to add…"} aria-label="Search" value={q}
                aria-controls="launcher-results" aria-activedescendant={cur ? `lr-${sel}` : undefined}
                onChange={(e) => { setQ(e.target.value); setSel(0); setMenu(null); if (msg) { clearTimeout(closer.current); setMsg(null); } }} onKeyDown={onKey} />
            </label>
            <div className={`launcher-split${pane ? " on" : ""}`}>
              <ul ref={list} id="launcher-results" className="search-results launcher-results" role="listbox">
                {rows?.map((it, i) => <LaunchRow key={it.id} item={it} i={i} sel={i === sel} prefix="lr" onPick={(x) => void run(x)} onHover={setSel} />)}
                {late && <li className="muted pad">The app's window isn't answering yet (still loading?).</li>}
              </ul>
              {pane && <PreviewPane item={cur} preview={preview} />}
            </div>
            {menu != null && actions.length > 0 && (
              <ul className="launcher-menu" role="menu" aria-label={`Actions for ${cur?.title}`}>
                {actions.map((a, i) => (
                  <li key={a.id} role="menuitem" aria-selected={i === menu} onMouseMove={() => setMenu(i)}
                    onMouseDown={(e) => { e.preventDefault(); void run(cur, a.id); }}>{a.label}</li>
                ))}
              </ul>
            )}
            <div className="launcher-foot">
              {msg ? (
                <span className={msg.error ? "form-error" : "launcher-msg"} role="status">{msg.text}{msg.undo && <> · <kbd>⌘Z</kbd> Undo</>}</span>
              ) : (
                <span className="muted">↩ {cur?.verb ?? "Open"}{actions.length ? " · ⌘K actions" : ""} · Tab capture form{wide ? ` · ⌘P ${pane ? "hide" : "show"} preview` : ""} · Esc closes</span>
              )}
              <button type="button" className="text-btn" onClick={openApp}>Open the app</button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
