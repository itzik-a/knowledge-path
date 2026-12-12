/* Places on the map (PLAN.md §34): reading a Google Maps (or Apple Maps, or geo:) link or typed coordinates into a
   name and a location, distances, and the links that open Google Maps. No DOM or Node APIs. */

export interface LatLng { lat: number; lng: number }
export interface LinkRead {
  name?: string;
  lat?: number;
  lng?: number;
  /** a short link (maps.app.goo.gl): it says nothing until it's followed */
  short?: boolean;
}

const ok = (lat: number, lng: number) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
const NUM = "(-?\\d{1,3}(?:\\.\\d+)?)";
const PAIR = new RegExp(`^\\s*${NUM}\\s*,\\s*${NUM}\\s*$`);
const plus = (s: string) => { try { return decodeURIComponent(s.replace(/\+/g, " ")).trim(); } catch { return s.replace(/\+/g, " ").trim(); } };

/** "38.6916, -9.2160" typed or pasted. */
export function readCoords(text: string): LatLng | undefined {
  const m = PAIR.exec(text);
  if (!m) return undefined;
  const lat = Number(m[1]), lng = Number(m[2]);
  return ok(lat, lng) ? { lat, lng } : undefined;
}

export const isShortMapLink = (url: string) => /^https?:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs)\//i.test(url.trim());

/** What a pasted map link says: a place's name and where it is. Undefined when it isn't one. */
export function readMapLink(text: string): LinkRead | undefined {
  const s = text.trim();
  const c = readCoords(s);
  if (c) return c;
  let m = /^geo:\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)/i.exec(s);
  if (m && ok(Number(m[1]), Number(m[2]))) return { lat: Number(m[1]), lng: Number(m[2]) };
  if (isShortMapLink(s)) return { short: true };
  let u: URL;
  try { u = new URL(s); } catch { return undefined; }
  const host = u.hostname.replace(/^www\./, "");
  const out: LinkRead = {};
  const setPair = (v?: string | null) => {
    const p = v ? readCoords(plus(v)) : undefined;
    if (p && out.lat == null) { out.lat = p.lat; out.lng = p.lng; return true; }
    return false;
  };
  if (/^(google\.[a-z.]+|maps\.google\.[a-z.]+)$/.test(host) && (u.pathname.startsWith("/maps") || host.startsWith("maps."))) {
    // the place's own pin (!3d lat !4d lng) is better than where the map was looking (@lat,lng)
    m = /!3d(-?[\d.]+)!4d(-?[\d.]+)/.exec(u.pathname + u.search);
    if (m && ok(Number(m[1]), Number(m[2]))) { out.lat = Number(m[1]); out.lng = Number(m[2]); }
    const place = /\/maps\/place\/([^/@]+)/.exec(u.pathname);
    if (place) { const n = plus(place[1]); if (!readCoords(n)) out.name = n; else setPair(n); }
    for (const k of ["query", "q", "destination", "daddr", "ll", "center"]) {
      const v = u.searchParams.get(k);
      if (!v) continue;
      if (!setPair(v) && !out.name && (k === "query" || k === "q" || k === "destination")) out.name = plus(v);
    }
    m = /@(-?[\d.]+),(-?[\d.]+)/.exec(u.pathname);
    if (m && out.lat == null && ok(Number(m[1]), Number(m[2]))) { out.lat = Number(m[1]); out.lng = Number(m[2]); }
    return out.name || out.lat != null ? out : undefined;
  }
  if (host === "maps.apple.com") {
    setPair(u.searchParams.get("ll")) || setPair(u.searchParams.get("coordinate")) || setPair(u.searchParams.get("sll"));
    const q = u.searchParams.get("q") ?? u.searchParams.get("name");
    if (q && !setPair(q)) out.name = plus(q);
    return out.name || out.lat != null ? out : undefined;
  }
  if (/openstreetmap\.org$/.test(host)) {
    m = /map=\d+\/(-?[\d.]+)\/(-?[\d.]+)/.exec(u.hash) ?? null;
    const mlat = u.searchParams.get("mlat"), mlon = u.searchParams.get("mlon");
    if (mlat && mlon && ok(Number(mlat), Number(mlon))) return { lat: Number(mlat), lng: Number(mlon) };
    if (m && ok(Number(m[1]), Number(m[2]))) return { lat: Number(m[1]), lng: Number(m[2]) };
  }
  return undefined;
}

// ── Distances ─────────────────────────────────────────────────

/** Straight-line distance in km. */
export function distanceKm(a: LatLng, b: LatLng): number {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Streets wind: a walk is about this much longer than the straight line. */
export const STREET_FACTOR = 1.3;
export const WALK_KMH = 4.8;
/** Minutes on foot, from the straight line. */
export const walkMinutes = (km: number) => Math.max(1, Math.round((km * STREET_FACTOR / WALK_KMH) * 60));

/** "900 m", "2.4 km", "38 km" */
export function kmText(km: number): string {
  if (km < 1) return `${Math.max(50, Math.round(km * 1000 / 50) * 50)} m`;
  return km < 10 ? `${(Math.round(km * 10) / 10).toString()} km` : `${Math.round(km)} km`;
}

/** "12 min", "1 h 05 min" */
export function minText(min: number): string {
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h${min % 60 ? ` ${String(min % 60).padStart(2, "0")} min` : ""}`;
}

/** The middle of some points (for searching near a trip's places). */
export function centerOf(points: LatLng[]): LatLng | undefined {
  if (!points.length) return undefined;
  return { lat: points.reduce((s, p) => s + p.lat, 0) / points.length, lng: points.reduce((s, p) => s + p.lng, 0) / points.length };
}

// ── Google Maps ───────────────────────────────────────────────

export type TravelMode = "transit" | "walking" | "driving" | "bicycling";
const where = (p: { name?: string; lat?: number; lng?: number }) => (p.lat != null && p.lng != null ? `${p.lat},${p.lng}` : p.name ?? "");

/** Directions from one stop to the next in Google Maps (opens the app on a phone); without `from`, from where I am. */
export function directionsUrl(from: { name?: string; lat?: number; lng?: number } | undefined, to: { name?: string; lat?: number; lng?: number }, mode: TravelMode = "transit"): string {
  // no origin: Google starts from where the phone is
  const p = new URLSearchParams({ api: "1", ...(from ? { origin: where(from) } : {}), destination: where(to), travelmode: mode });
  return `https://www.google.com/maps/dir/?${p}`;
}

/** A place in Google Maps: its pin, or a search for its name. */
export function placeUrl(p: { name?: string; lat?: number; lng?: number; url?: string }): string {
  if (p.url && /google\.[a-z.]+\/maps|maps\.app\.goo\.gl/.test(p.url)) return p.url;
  const q = new URLSearchParams({ api: "1", query: where(p) || p.name || "" });
  return `https://www.google.com/maps/search/?${q}`;
}

/** Walk it when it's this close, else public transport (the Directions link when a leg doesn't say). */
export const WALK_UP_TO_KM = 1.5;
export const modeFor = (km: number | undefined): TravelMode => (km != null && km <= WALK_UP_TO_KM ? "walking" : "transit");

// ── Ordering a day ────────────────────────────────────────────

/** How far, stop to stop, from `from` (when given) through `pts` to `to` (when given). */
export function pathKm(pts: LatLng[], from?: LatLng, to?: LatLng): number {
  const all = [...(from ? [from] : []), ...pts, ...(to ? [to] : [])];
  let km = 0;
  for (let i = 1; i < all.length; i++) km += distanceKm(all[i - 1], all[i]);
  return km;
}

/** The shortest-looking way through `pts` between fixed ends: nearest first, then 2-opt (reverse a stretch while
    that shortens it). Without `from`, each point is tried as the start. Returns indices into `pts`. */
export function shortestPath(pts: LatLng[], from?: LatLng, to?: LatLng): number[] {
  if (pts.length < 2) return pts.map((_, i) => i);
  const nearest = (first: number | undefined) => {
    const left = new Set(pts.map((_, i) => i));
    const out: number[] = [];
    let cur = from;
    if (first != null) { out.push(first); left.delete(first); cur = pts[first]; }
    while (left.size) {
      let best = -1, bd = Infinity;
      for (const i of left) { const dd = cur ? distanceKm(cur, pts[i]) : 0; if (dd < bd) { bd = dd; best = i; } }
      out.push(best); left.delete(best); cur = pts[best];
    }
    return out;
  };
  const cost = (o: number[]) => pathKm(o.map((i) => pts[i]), from, to);
  const twoOpt = (o: number[]) => {
    let improved = true;
    for (let pass = 0; improved && pass < 50; pass++) {
      improved = false;
      for (let i = 0; i < o.length - 1; i++) {
        for (let j = i + 1; j < o.length; j++) {
          const next = [...o.slice(0, i), ...o.slice(i, j + 1).reverse(), ...o.slice(j + 1)];
          if (cost(next) < cost(o) - 1e-9) { o = next; improved = true; }
        }
      }
    }
    return o;
  };
  if (from) return twoOpt(nearest(undefined));
  let best: number[] = [], bc = Infinity;
  for (let s = 0; s < pts.length; s++) { const o = twoOpt(nearest(s)); const c = cost(o); if (c < bc - 1e-9) { bc = c; best = o; } }
  return best;
}

/** A day's new order: stops that are `fixed` (a time written, or no location) keep their places and split the day
    into stretches, each put in its shortest order between its ends (the first starts at `start`, the stay).
    Returns indices into `stops`. */
export function orderStops(stops: { at?: LatLng; fixed?: boolean }[], start?: LatLng): number[] {
  const out = stops.map((_, i) => i);
  let prev = start;
  let run: number[] = [];
  const flush = (end?: LatLng) => {
    if (run.length > 1) {
      const o = shortestPath(run.map((i) => stops[i].at!), prev, end);
      const slots = [...run];
      o.forEach((k, n) => { out[slots[n]] = run[k]; });
    }
    run = [];
  };
  stops.forEach((s, i) => {
    if (s.at && !s.fixed) { run.push(i); return; }
    flush(s.at);
    if (s.at) prev = s.at;
  });
  flush();
  return out;
}
