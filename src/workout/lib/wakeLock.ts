/* Keep the screen on during a workout. The lock drops when the page is hidden,
   so it's taken again on return. Needs a tap the first time on iOS. */
let sentinel: WakeLockSentinel | null = null;
let want = false, asking = false;

export async function keepAwake(on: boolean) {
  want = on;
  if (!on) {
    const s = sentinel;
    sentinel = null;
    try { await s?.release(); } catch { /* already released */ }
    return;
  }
  if (sentinel || asking || !("wakeLock" in navigator) || document.visibilityState !== "visible") return;
  asking = true;
  try {
    const s = await navigator.wakeLock.request("screen");
    if (!want) { void s.release().catch(() => {}); return; } // the workout ended meanwhile
    sentinel = s;
    s.addEventListener("release", () => { if (sentinel === s) sentinel = null; });
  } catch { /* not allowed right now */ }
  finally { asking = false; }
}

document.addEventListener("visibilitychange", () => {
  if (want && document.visibilityState === "visible") void keepAwake(true);
});
