/* Opening offline from the Home Screen: registers the service worker (public/sw.js), once the page has loaded, so it
   doesn't compete with it. The app starts after the device's secrets are open (src/main.tsx), mostly later than the
   page's "load" event: waiting for an event that has been would never register it (2026-12-17 to 2026-12-24).
   On a device's first launch the service worker takes over partway: the files the page got before that (Home's cards,
   the parts boot.tsx fetches ahead, on a slow network) are asked for once more, through it, so it keeps them too. */

type Win = Pick<Window & typeof globalThis, "document" | "navigator" | "addEventListener" | "fetch" | "PerformanceObserver">;

export function openOffline(w: Win = window) {
  const sw = w.navigator.serviceWorker as ServiceWorkerContainer | undefined;
  if (!sw) return;
  const first = !sw.controller;
  const start = () => {
    sw.register("./sw.js").catch(() => { /* not offered here, or offline: next launch */ });
    if (first) keepLoaded(w, sw);
  };
  if (w.document.readyState === "complete") start();
  else w.addEventListener("load", start, { once: true });
}

function keepLoaded(w: Win, sw: ServiceWorkerContainer) {
  if (!w.PerformanceObserver) return;
  const assets = new URL("./assets/", w.document.baseURI).href;
  const asked = new Set<string>();
  const watch = () => new w.PerformanceObserver((list) => {
    for (const { name } of list.getEntries()) {
      if (!name.startsWith(assets) || asked.has(name)) continue;
      asked.add(name);
      w.fetch(name).then((r) => r.arrayBuffer()).catch(() => { /* offline by now: kept when it's next used */ });
    }
  }).observe({ type: "resource", buffered: true });
  if (sw.controller) watch();
  else sw.addEventListener("controllerchange", watch, { once: true });
}
