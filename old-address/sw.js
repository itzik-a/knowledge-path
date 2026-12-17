// The old address's last service worker (PLAN.md §43): takes over from the app's, removes its caches, unregisters
// itself and reloads open pages, so they get index.html, which clears this browser's old copy.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("knowledge-path")) await caches.delete(k);
  await self.registration.unregister();
  for (const c of await self.clients.matchAll({ type: "window" })) c.navigate(c.url);
})()));
