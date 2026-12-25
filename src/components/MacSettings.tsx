/* Vault & settings → Mac app (only inside the Mac app, src-tauri/, PLAN.md §7): the launcher's and the scratch note's
   shortcuts (PLAN.md §28), taking the link from the front browser tab, the launcher always there (PLAN.md §52). These
   are this Mac's own (the app keeps them in its prefs file and macOS's login items), not the vault's. */
import { useEffect, useState } from "react";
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

  // heard on the window, not on the button: WebKit (the Mac app, Safari) doesn't give a clicked button the focus, so
  // the keys never reached it
  useEffect(() => {
    if (!recording) return;
    const which = recording;
    const key = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation(); // Esc only cancels this, it doesn't close the sheet
      if (e.key === "Escape") { setRecording(null); return; }
      const s = shortcutOf(e);
      if (!s) return;
      setRecording(null);
      void setShortcut(s, which === "scratch" ? "scratch" : undefined).then((label) => {
        setInfo((i) => (i ? (which === "scratch" ? { ...i, scratchShortcut: s, scratchShortcutLabel: label } : { ...i, shortcut: s, shortcutLabel: label }) : i));
        setErr("");
        showToast(`${which === "scratch" ? "Scratchpad" : "Search & capture"}: ${label}`);
      }).catch((x) => setErr(`${shortcutLabel(s)} can't be used (${String(x)}). Another app may hold it: try another.`));
    };
    const press = (e: PointerEvent) => { if (!(e.target as Element | null)?.closest?.(".shortcut-btn")) setRecording(null); };
    // the keys belong to another app, which opened instead
    const away = () => { setRecording(null); setErr("Another app came to the front, so nothing was recorded. If your keys opened it, change its shortcut first, then try again."); };
    window.addEventListener("keydown", key, true);
    window.addEventListener("pointerdown", press, true);
    window.addEventListener("blur", away);
    return () => {
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("pointerdown", press, true);
      window.removeEventListener("blur", away);
    };
  }, [recording]);

  const record = (which: "launcher" | "scratch") => { setErr(""); setRecording((r) => (r === which ? null : which)); };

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
        <button type="button" className={`btn ghost shortcut-btn${recording === "launcher" ? " on" : ""}`} onClick={() => record("launcher")}>
          {recording === "launcher" ? "Press the new shortcut… (Esc cancels)" : info?.shortcutLabel ?? "…"}
        </button>
        <span className="muted small">Opens the launcher over any app: search, open an app, save a link or a note, sums, time zones, an expense, Claude on the clipboard. It needs at least one of ⌃ ⌥ ⇧ ⌘. To take keys another app uses (⌘Space: Raycast or Spotlight), change them there first.</span>
      </div>
      {info?.scratchShortcutLabel && (
        <div className="field">
          <span className="field-label">Scratchpad shortcut</span>
          <button type="button" className={`btn ghost shortcut-btn${recording === "scratch" ? " on" : ""}`} onClick={() => record("scratch")}>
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
