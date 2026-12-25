/* The entry: this device's secrets and passphrase keys are opened first (PLAN.md §43, milestone 169), then the app
   itself is loaded (src/boot.tsx), so every module that reads a secret when it loads finds it already open. */
import { isCaptureWindow, isScratchWindow } from "./lib/native";
import { loadSecrets } from "./lib/secrets";
import { loadPassphrase } from "./lib/passphrase";

// The Mac app's launcher and scratch windows hold no secrets (the main window does what needs one), and looking for
// them makes a device key, for which WebKit wants the Keychain: after a new build of the app macOS may ask about it
// first, and until that's answered the page stands still.
const none = isCaptureWindow() || isScratchWindow();
void (none ? Promise.resolve() : loadSecrets().then(loadPassphrase))
  .catch((e) => console.error(e))
  .finally(() => { void import("./boot"); });
