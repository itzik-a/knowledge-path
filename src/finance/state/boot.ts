/* Finance opening and locking (src/finance/state/lock.ts): the sealed state is read, recurring items and loan payments
   that came due are added, the dollar rate refreshed, the gist synced and market prices read and refreshed
   (state/market.ts); locking clears them from memory.
   Imported by everything that shows Finance (Finance.tsx, the Home card), so the hooks are always in place. */
import { refreshRate } from "../lib/fx";
import { applyRecurring } from "./actions";
import { lockState, onClose, onOpen } from "./lock";
import { closeMarket, openMarket, refreshMarket } from "./market";
import { closeState, openState, subscribe } from "./store";
import { closeSync, openSync, startSync } from "./sync";

onOpen(async (init) => {
  await openState(init);
  applyRecurring();
  startSync();
  openSync();
  void refreshRate();
  await openMarket();
  void refreshMarket();
});
onClose(() => { closeMarket(); closeSync(); closeState(); });

// due today, when the app was left open overnight or comes back from the background
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && lockState() === "open") { applyRecurring(); void refreshRate(); void refreshMarket(); }
});

// market prices: new symbols or balances (here or from the sync) soon after they come, stale prices while open
let soon: ReturnType<typeof setTimeout> | undefined;
subscribe(() => {
  clearTimeout(soon);
  soon = setTimeout(() => { if (lockState() === "open") void refreshMarket(); }, 1500);
});
setInterval(() => { if (document.visibilityState === "visible" && lockState() === "open") void refreshMarket(); }, 60_000);

export {};
