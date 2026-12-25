import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { Boundary } from "./components/Boundary";
import { trackHistory } from "./lib/route";
import { flush, init, mendNames, onSaveTrouble } from "./state/store";
import { showToast } from "./lib/toast";
import { onSynced, startSync } from "./state/sync";
import { startNoteLock } from "./state/privacy";
import { startAppearance } from "./state/appearance";
import "./lib/theme";
import "./lib/reading";
import "./styles.css";
import { startPdfs } from "./state/pdfs";
import { startAttachments } from "./state/attachments";
import { startImages } from "./state/images";
import { startFeed } from "./state/feed";
import { startJobs } from "./jobs/start";
import { startEpubs } from "./state/epubjobs";
import { startExternalLinks } from "./lib/externalLinks";
import { startReminders } from "./state/reminders";
import { watchViewport } from "./lib/kbbar";
import { isCaptureWindow, isScratchWindow } from "./lib/native";
import { startNative } from "./state/mac";
import { startBooks } from "./state/books";
import { Launcher } from "./components/Launcher";
import { Scratchpad } from "./components/Scratchpad";
import { getSecret } from "./lib/secrets";
import { reloadOnStaleParts } from "./lib/lazy";
import { openOffline } from "./lib/offline";

// a part of the app that's gone since a deploy (an app left open): reload onto the new version
reloadOnStaleParts();

// The Mac app's launcher window (src-tauri/, `?capture=mac`, PLAN.md §26): only the launcher; no vault, sync or service
// worker of its own, so the main window stays the one copy of the store that writes.
if (isCaptureWindow()) {
  createRoot(document.getElementById("root")!).render(<StrictMode><Launcher /></StrictMode>);
} else if (isScratchWindow()) {
  // the floating scratch note (PLAN.md §28): the same, for one note
  createRoot(document.getElementById("root")!).render(<StrictMode><Scratchpad /></StrictMode>);
} else {
  startApp();
}

function startApp() {
  // the Mac app's window without a title bar (src-tauri/src/lib.rs build_main): room for the traffic lights
  if ((window as { __kpOverlay?: boolean }).__kpOverlay) document.documentElement.classList.add("mac-overlay");
  trackHistory();
  startExternalLinks();
  watchViewport();
  let warned = false;
  onSaveTrouble((e) => {
    if (e && !warned) { warned = true; showToast("Couldn't save on this device yet: keep the app open", { label: "Try now", run: () => void flush() }); }
    if (!e && warned) { warned = false; showToast("Saved on this device again"); }
  });
  void init().then(async (ok) => {
    if (!ok) return; // the notes kept here couldn't be read: App says so, and nothing syncs over them
    await startNoteLock(); // before anything is written or synced
    mendNames(); // names cut in the middle of an emoji by an older version, here or on another device
    onSynced(mendNames);
    startAppearance(); startSync(); startPdfs(); startAttachments(); startImages(); void startFeed(); startReminders(); startJobs(); startEpubs();
    void startNative().catch((e) => console.error(e)); // the Mac app's menus, menu bar and capture window; nothing elsewhere
    startBooks(); // the Mac app: Apple Books and Kindle sync again once the vault has synced (PLAN.md §38)
    // the Garmin watch's files, on a device with Workout Path's gist token (src/workout/state/watchSync.ts)
    if (getSecret("knowledgePath.watchGist")) void import("./workout/state/watchSync").then((m) => m.startWatchSync()).catch(() => { /* offline: next launch */ });
  });
  // Fetch the editor's, cook mode's, the session timer's, the drawing sheet's and Training's code once the app is idle, so they
  // work offline from the first launch and still open in an app left running across a deploy (src/lib/lazy.ts).
  // The PDF reader (pdf.js, large) loads when it's needed.
  setTimeout(() => {
    for (const load of [() => import("./components/Editor"), () => import("./components/CookMode"), () => import("./components/SitMode"), () => import("./components/SketchSheet"), () => import("./workout/Training"), () => import("./finance/Finance"), () => import("./views/Nutrition"), () => import("./components/nutrition/sheets"), () => import("./components/ShortcutsSheet")]) {
      void load().catch(() => { /* offline, or a newer version is out: loaded when opened */ });
    }
  }, 4000);

  // Offline launch from the Home Screen. Production only, so dev reloads stay fresh.
  if (import.meta.env.PROD) openOffline();

  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <Boundary>
        <App />
      </Boundary>
    </StrictMode>,
  );
}
