/* Finance opening and locking (src/finance/state/lock.ts): the sealed state is read, recurring items and loan payments
   that came due are added, the dollar rate refreshed and the gist synced; locking clears them from memory.
   Imported by everything that shows Finance (Finance.tsx, the Home card), so the hooks are always in place. */
import { refreshRate } from "../lib/fx";
import { applyRecurring } from "./actions";
import { lockState, onClose, onOpen } from "./lock";
import { closeState, openState } from "./store";
import { closeSync, openSync, startSync } from "./sync";

onOpen(async (init) => {
  await openState(init);
  applyRecurring();
  startSync();
  openSync();
  void refreshRate();
});
onClose(() => { closeSync(); closeState(); });

// due today, when the app was left open overnight or comes back from the background
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && lockState() === "open") { applyRecurring(); void refreshRate(); }
});

export {};
