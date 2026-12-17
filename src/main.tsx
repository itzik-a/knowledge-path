/* The entry: this device's secrets and passphrase keys are opened first (PLAN.md §43, milestone 169), then the app
   itself is loaded (src/boot.tsx), so every module that reads a secret when it loads finds it already open. */
import { loadSecrets } from "./lib/secrets";
import { loadPassphrase } from "./lib/passphrase";

void loadSecrets()
  .then(loadPassphrase)
  .catch((e) => console.error(e))
  .finally(() => { void import("./boot"); });
