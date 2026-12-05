import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { Boundary } from "./components/Boundary";
import { trackHistory } from "./lib/route";
import { init } from "./state/store";
import { startSync } from "./state/sync";
import { migrateLocked } from "./state/privacy";
import { startAppearance } from "./state/appearance";
import "./lib/theme";
import "./lib/reading";
import "./styles.css";
import { startPdfs } from "./state/pdfs";
import { startAttachments } from "./state/attachments";
import { startFeed } from "./state/feed";
import { startExternalLinks } from "./lib/externalLinks";
import { startReminders } from "./state/reminders";
import { watchViewport } from "./lib/kbbar";
import { isCaptureWindow } from "./lib/native";
import { startNative } from "./state/mac";
import { QuickCapture } from "./components/QuickCapture";

// The Mac app's quick capture window (src-tauri/, `?capture=mac`): only the form; no vault, sync or service worker of
// its own, so the main window stays the one copy of the store that writes.
if (isCaptureWindow()) {
  createRoot(document.getElementById("root")!).render(<StrictMode><QuickCapture /></StrictMode>);
} else {
  startApp();
}

function startApp() {
  trackHistory();
  startExternalLinks();
  watchViewport();
  void init().then(async () => {
    startAppearance(); try { await migrateLocked(); } catch (e) { console.error(e); } startSync(); startPdfs(); startAttachments(); void startFeed(); startReminders();
    void startNative().catch((e) => console.error(e)); // the Mac app's menus, menu bar and capture window; nothing elsewhere
    // the Garmin watch's files, on a device with Workout Path's gist token (src/workout/state/watchSync.ts)
    if (localStorage.getItem("knowledgePath.watchGist")) void import("./workout/state/watchSync").then((m) => m.startWatchSync()).catch(() => { /* offline: next launch */ });
  });
  // Fetch the editor's, cook mode's, the session timer's, the drawing sheet's and Training's code once the app is idle, so they
  // work offline from the first launch and still open in an app left running across a deploy (src/lib/lazy.ts).
  // The PDF reader (pdf.js, large) loads when it's needed.
  setTimeout(() => {
    for (const load of [() => import("./components/Editor"), () => import("./components/CookMode"), () => import("./components/SitMode"), () => import("./components/SketchSheet"), () => import("./workout/Training"), () => import("./finance/Finance"), () => import("./views/Nutrition"), () => import("./components/nutrition/sheets")]) {
      void load().catch(() => { /* offline, or a newer version is out: loaded when opened */ });
    }
  }, 4000);

  // Offline launch from the Home Screen. Production only, so dev reloads stay fresh.
  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    window.addEventListener("load", () => { navigator.serviceWorker.register("./sw.js").catch(() => {}); });
  }

  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <Boundary>
        <App />
      </Boundary>
    </StrictMode>,
  );
}
