/* Service worker: lets the home-screen app open offline.
   - Page (navigation): network first, so a new deploy shows up on the next
     launch; falls back to the cached copy if offline or slow (3 s).
   - Same-origin files (hashed JS/CSS, icons): cache first. Hashed names
     change on every build, so a cached file is never stale. A built file that's gone comes back from the site
     as its page (200): that's answered with a 404 and never kept.
   - Map tiles from OpenFreeMap (a trip's map, PLAN.md §34): network first, the copy kept for when there's no
     network (on a trip), at most MAP_MAX of them, the oldest dropped first.
   - Same-origin requests with a query (the update check, src/lib/update.ts: `./?v=<time>`): the network only,
     never kept (each one used to stay in the cache under its own address, forever).
   - Cleaning up, at most once a day after the page loads: built files (assets/) no page has asked for in KEEP_MS
     go (a deploy leaves the old version's files behind, and nothing else removes them), and so does anything
     with a query an older version kept. When a file was last used is the `x-kp-used` header of its cached copy.
   - Anything else (the sync service, YouTube, images on other sites) is not touched. */
const CACHE = "knowledge-path-v1";
const MAP_CACHE = "knowledge-path-map";
const MAP_MAX = 6000;
const PAGE = new URL("./", self.registration.scope).href;

/* What a built file needs to start: the files it imports at its top (`from"./x.js"`, `import"./x.js"`; not `import("./x.js")`,
   the parts loaded on first use), and the app itself (boot-*.js and .css), which the entry loads once the secrets are open
   (src/main.tsx). */
const NEEDS = /\b(?:from|import)\s*["'`]\.\/([\w.-]+\.js)["'`]|["'`]\.\/(boot-[\w-]+\.(?:js|css))["'`]/g;

/* On install, cache the current page and every file the app needs to start, so it opens offline even if it was only
   ever loaded once: the page's own files, then what those need, and so on. One that can't be had doesn't stop the rest. */
self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    try {
      const cache = await caches.open(CACHE);
      const res = await fetch(PAGE, { cache: "no-store" });
      if (res.ok) {
        const html = await res.clone().text();
        await cache.put(PAGE, res);
        let next = [...new Set([...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map((m) => new URL(m[1], PAGE).href))];
        const seen = new Set(next);
        const keep = async (u) => {
          const file = await fetch(u).catch(() => null);
          if (!file || !file.ok || isPage(file)) return [];
          const js = u.endsWith(".js") ? await file.clone().text() : "";
          await cache.put(u, file);
          return [...js.matchAll(NEEDS)].map((m) => new URL(m[1] || m[2], u).href);
        };
        while (next.length) {
          const needed = (await Promise.all(next.map(keep))).flat();
          next = [...new Set(needed)].filter((u) => !seen.has(u));
          next.forEach((u) => seen.add(u));
        }
      }
    } catch { /* offline during install: runtime caching fills in later */ }
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE && k !== MAP_CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function page(req) {
  const cache = await caches.open(CACHE);
  const network = fetch(req).then((res) => {
    // only the app's page: a file opened by its own address (the icon, the manifest) is a navigation too, and kept
    // here it would be what opens offline
    if (res.ok && isPage(res)) cache.put(PAGE, res.clone());
    return res;
  });
  const timeout = new Promise((resolve) => setTimeout(resolve, 3000));
  try {
    const res = await Promise.race([network, timeout]);
    if (res) return res;
  } catch { /* offline */ }
  return (await cache.match(PAGE)) || network;
}

const DAY_MS = 864e5;
const KEEP_MS = 30 * DAY_MS;
const usedAt = (res) => Number(res.headers.get("x-kp-used")) || Date.parse(res.headers.get("date") || "") || 0;
/** A copy of a response marked as used now. */
function stamped(res) {
  const headers = new Headers(res.headers);
  headers.set("x-kp-used", String(Date.now()));
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

/** The site answers a file that's gone (an older version's, asked for by an app left open across a deploy) with its
    page, status 200. Under assets/ a page is never the file: */
const isBuilt = (req) => new URL(req.url).pathname.includes("/assets/");
const isPage = (res) => (res.headers.get("content-type") || "").includes("text/html");
const gone = () => new Response("Not found: this version's file is gone", { status: 404, headers: { "content-type": "text/plain" } });

async function asset(req) {
  if (new URL(req.url).search) return fetch(req);
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit && isBuilt(req) && isPage(hit)) await cache.delete(req); // kept by an older service worker
  else if (hit) {
    // marked again at most once a day, so a file in use is never cleaned up
    if (Date.now() - usedAt(hit) > DAY_MS) cache.put(req, stamped(hit.clone())).catch(() => {});
    return hit;
  }
  const res = await fetch(req);
  // a 404, not the page: the import fails at once and the app reloads onto the new version (src/lib/lazy.ts)
  if (isBuilt(req) && isPage(res)) return gone();
  if (res.ok) cache.put(req, stamped(res.clone())).catch(() => {});
  return res;
}

let cleanedAt = 0;
async function cleanUp() {
  if (Date.now() - cleanedAt < DAY_MS) return;
  cleanedAt = Date.now();
  const cache = await caches.open(CACHE);
  for (const req of await cache.keys()) {
    const u = new URL(req.url);
    if (u.href === PAGE) continue;
    if (u.search) { await cache.delete(req); continue; }
    if (!u.pathname.includes("/assets/")) continue;
    const res = await cache.match(req);
    if (res && Date.now() - usedAt(res) > KEEP_MS) await cache.delete(req);
  }
}

let mapPuts = 0;
async function mapTile(req) {
  const cache = await caches.open(MAP_CACHE);
  try {
    const res = await fetch(req);
    if (res.ok) {
      await cache.put(req, res.clone());
      // now and then, drop the oldest beyond the limit (keys come oldest first)
      if (++mapPuts % 200 === 0) {
        const keys = await cache.keys();
        for (const k of keys.slice(0, Math.max(0, keys.length - MAP_MAX))) await cache.delete(k);
      }
    }
    return res;
  } catch (err) {
    const hit = await cache.match(req);
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method === "GET" && new URL(req.url).hostname === "tiles.openfreemap.org") { e.respondWith(mapTile(req)); return; }
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === "navigate") {
    e.respondWith(page(req));
    e.waitUntil(cleanUp().catch(() => {}));
  } else e.respondWith(asset(req));
});

/* Reminders by Web Push (PLAN.md §17). The payload is sealed for this device and opened by the browser; it's
   Declarative Web Push JSON ({ web_push: 8030, notification: { title, body, navigate, tag, app_badge } }), which
   Safari can show without this code; Chrome and Firefox come here. Every push shows a notification (iOS ends a
   subscription whose pushes show none). A tap opens the app at the reminder's route, never another site. */
const ICON = new URL("./icons/icon-crimson-192.png", self.registration.scope).href;
const inApp = (url) => typeof url === "string" && url.startsWith(PAGE);

self.addEventListener("push", (e) => {
  e.waitUntil((async () => {
    let n = null;
    try { n = e.data ? JSON.parse(e.data.text()).notification : null; } catch { /* not ours: still show one */ }
    const title = n && typeof n.title === "string" && n.title ? n.title : "Knowledge Hub";
    await self.registration.showNotification(title, {
      body: n && typeof n.body === "string" ? n.body : "",
      tag: n && typeof n.tag === "string" ? n.tag : undefined,
      dir: "auto",
      icon: ICON,
      data: { navigate: n && inApp(n.navigate) ? n.navigate : PAGE },
    });
    const badge = n && n.app_badge != null ? Number(n.app_badge) : NaN;
    if (Number.isFinite(badge) && "setAppBadge" in self.navigator) {
      try { if (badge > 0) await self.navigator.setAppBadge(badge); else await self.navigator.clearAppBadge(); } catch { /* not allowed */ }
    }
  })());
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = inApp(e.notification.data && e.notification.data.navigate) ? e.notification.data.navigate : PAGE;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const app = wins.find((c) => c.url.startsWith(PAGE));
    if (app) {
      // the open app follows the route itself (src/lib/push.ts listens), so nothing reloads
      app.postMessage({ kind: "open", url });
      await app.focus();
      return;
    }
    await self.clients.openWindow(url);
  })());
});
