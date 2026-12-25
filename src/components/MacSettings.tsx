/* Vault & settings → Mac app (only inside the Mac app, src-tauri/, PLAN.md §7): the launcher's and the scratch note's
   shortcuts (PLAN.md §28), taking the link from the front browser tab, the launcher always there (PLAN.md §52). These
   are this Mac's own (the app keeps them in its prefs file and macOS's login items), not the vault's. */
import { useEffect, useState, type KeyboardEvent } from "react";
import { macInfo, setAlways, setBrowserLink, setShortcut, shortcutLabel, shortcutOf, tryBrowserLink, type MacInfo } from "../lib/native";
import { showToast } from "../lib/toast";
import { Switch } from "./ui";

export function MacSection() {
  const [info, setInfo] = useState<MacInfo | null>(null);
  const [recording, setRecording] = useState<"launcher" | "scratch" | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    void macInfo().then(setInfo).catch(() => setErr("The app didn't answer: update it from the Releases page."));
  }, []);

  const record = (e: KeyboardEvent<HTMLButtonElement>) => {
    const which = recording;
    if (!which) return;
    e.preventDefault();
    if (e.key === "Escape") { setRecording(null); return; }
    const s = shortcutOf(e.nativeEvent);
    if (!s) return;
    setRecording(null);
    void setShortcut(s, which === "scratch" ? "scratch" : undefined).then((label) => {
      setInfo((i) => (i ? (which === "scratch" ? { ...i, scratchShortcut: s, scratchShortcutLabel: label } : { ...i, shortcut: s, shortcutLabel: label }) : i));
      setErr("");
      showToast(`${which === "scratch" ? "Scratchpad" : "Search & capture"}: ${label}`);
    }).catch((x) => setErr(`${shortcutLabel(s)} can't be used (${String(x)}). Another app may hold it: try another.`));
  };

  const toggleAlways = (on: boolean) => {
    const show = (always: boolean) => setInfo((i) => (i ? { ...i, always } : i));
    show(on);
    void setAlways(on).catch(() => { show(!on); showToast("macOS didn't allow it"); });
  };

  const toggleBrowser = (on: boolean) => {
    setInfo((i) => (i ? { ...i, browserLink: on } : i));
    void setBrowserLink(on);
    // ask now, so macOS's permission prompt comes up here rather than over another app
    if (on) void tryBrowserLink().then((u) => { if (!u) showToast("Open a page in Chrome or Safari, and allow Knowledge Hub when macOS asks"); });
  };

  return (
    <section className="dlg-section" aria-labelledby="mac-title">
      <h3 id="mac-title">Mac app</h3>
      <div className="field">
        <span className="field-label">Search & capture shortcut</span>
        <button type="button" className={`btn ghost shortcut-btn${recording === "launcher" ? " on" : ""}`} onClick={() => setRecording((r) => (r === "launcher" ? null : "launcher"))} onKeyDown={record} onBlur={() => setRecording(null)}>
          {recording === "launcher" ? "Press the new shortcut… (Esc cancels)" : info?.shortcutLabel ?? "…"}
        </button>
        <span className="muted small">Opens the launcher over any app: search, save a link or a note, sums, time zones, an expense, Claude on the clipboard. It needs at least one of ⌃ ⌥ ⇧ ⌘. Alfred and Raycast use ⌥Space and ⌘Space.</span>
      </div>
      {info?.scratchShortcutLabel && (
        <div className="field">
          <span className="field-label">Scratchpad shortcut</span>
          <button type="button" className={`btn ghost shortcut-btn${recording === "scratch" ? " on" : ""}`} onClick={() => setRecording((r) => (r === "scratch" ? null : "scratch"))} onKeyDown={record} onBlur={() => setRecording(null)}>
            {recording === "scratch" ? "Press the new shortcut… (Esc cancels)" : info.scratchShortcutLabel}
          </button>
          <span className="muted small">Opens and hides a small note that floats over every app, on every Space. It's the note Scratchpad at the top of the vault, so it's on your other devices too.</span>
        </div>
      )}
      <label className="switch-row"><Switch on={!!info?.browserLink} onChange={toggleBrowser} label="Take the link from the tab in front" /> Take the link from the tab in front</label>
      <p className="muted small">When Safari or Chrome is in front, quick capture starts with its page and title instead of the clipboard. macOS asks once whether Knowledge Hub may read the browser's tab.</p>
      {info?.always !== undefined && <>
        <label className="switch-row"><Switch on={info.always} onChange={toggleAlways} label="Launcher always available" /> Launcher always available</label>
        <p className="muted small">{info.always
          ? "The launcher, the Scratchpad and the menu bar icon start with the Mac, with no window. ⌘W and ⌘Q close the app's window and leave them running; Quit Completely in the menu bar icon's menu ends them too."
          : "The launcher works only while the app is open: it doesn't start with the Mac, and ⌘Q ends it. ⌘W closes the window and keeps it running."}</p>
      </>}
      {err && <p className="form-error" role="alert">{err}</p>}
      {info && <p className="muted small">Knowledge Hub for Mac {info.version}. The app shows the live site, so updates arrive by themselves; the app itself changes only for new Mac features.</p>}
    </section>
  );
}
