/* Vault & settings → Mac app (only inside the Mac app, src-tauri/, PLAN.md §7): the quick capture shortcut, taking
   the link from the front browser tab, launch at login. These are this Mac's own (the app keeps them in its prefs
   file and macOS's login items), not the vault's. */
import { useEffect, useState, type KeyboardEvent } from "react";
import { autostartOn, macInfo, setAutostart, setBrowserLink, setShortcut, shortcutLabel, shortcutOf, tryBrowserLink, type MacInfo } from "../lib/native";
import { showToast } from "../lib/toast";
import { Switch } from "./ui";

export function MacSection() {
  const [info, setInfo] = useState<MacInfo | null>(null);
  const [login, setLogin] = useState<boolean | null>(null);
  const [recording, setRecording] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    void macInfo().then(setInfo).catch(() => setErr("The app didn't answer: update it from the Releases page."));
    void autostartOn().then(setLogin).catch(() => setLogin(null));
  }, []);

  const record = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (!recording) return;
    e.preventDefault();
    if (e.key === "Escape") { setRecording(false); return; }
    const s = shortcutOf(e.nativeEvent);
    if (!s) return;
    setRecording(false);
    void setShortcut(s).then((label) => {
      setInfo((i) => (i ? { ...i, shortcut: s, shortcutLabel: label } : i));
      setErr("");
      showToast(`Quick capture: ${label}`);
    }).catch((x) => setErr(`${shortcutLabel(s)} can't be used (${String(x)}). Another app may hold it: try another.`));
  };

  const toggleLogin = (on: boolean) => {
    setLogin(on);
    void setAutostart(on).catch(() => { setLogin(!on); showToast("macOS didn't allow it"); });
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
        <span className="field-label">Quick capture shortcut</span>
        <button type="button" className={`btn ghost shortcut-btn${recording ? " on" : ""}`} onClick={() => setRecording((r) => !r)} onKeyDown={record} onBlur={() => setRecording(false)}>
          {recording ? "Press the new shortcut… (Esc cancels)" : info?.shortcutLabel ?? "…"}
        </button>
        <span className="muted small">Opens a small window over any app to save a link or a note. It needs at least one of ⌃ ⌥ ⇧ ⌘. Alfred and Raycast use ⌥Space and ⌘Space.</span>
      </div>
      <label className="switch-row"><Switch on={!!info?.browserLink} onChange={toggleBrowser} label="Take the link from the tab in front" /> Take the link from the tab in front</label>
      <p className="muted small">When Safari or Chrome is in front, quick capture starts with its page and title instead of the clipboard. macOS asks once whether Knowledge Hub may read the browser's tab.</p>
      <label className="switch-row"><Switch on={!!login} onChange={toggleLogin} label="Open at login" /> Open at login</label>
      <p className="muted small">The app starts with the Mac, so the shortcut and the menu bar icon are always there. Closing the window (⌘W) keeps it running; ⌘Q quits.</p>
      {err && <p className="form-error" role="alert">{err}</p>}
      {info && <p className="muted small">Knowledge Hub for Mac {info.version}. The app shows the live site, so updates arrive by themselves; the app itself changes only for new Mac features.</p>}
    </section>
  );
}
