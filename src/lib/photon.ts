/* Searching for a place by name (PLAN.md §34): Photon, komoot's free geocoder over OpenStreetMap, made for search as
   you type (Nominatim's rules forbid that). No key. It sees what's typed and, to rank what's near first, the middle
   of the trip's places; nothing else. Names in English where OpenStreetMap has one. */
import type { PlaceKind } from "../../shared/trips.ts";
import type { LatLng } from "../../shared/geo.ts";

export interface PlaceHit {
  name: string;
  lat: number;
  lng: number;
  /** street, city, country */
  sub: string;
  kind: PlaceKind;
  /** OpenStreetMap's id, for React keys */
  id: string;
}

interface Feature {
  geometry: { coordinates: [number, number] };
  properties: Record<string, string | undefined> & { osm_key?: string; osm_value?: string; osm_type?: string; osm_id?: number | string };
}

const SEE = /^(museum|attraction|viewpoint|artwork|gallery|monument|memorial|castle|ruins|archaeological_site|place_of_worship|zoo|aquarium|theme_park)$/;
/** OpenStreetMap's tag → the kind of place. */
export function kindFromOsm(key = "", value = ""): PlaceKind {
  if (key === "historic" || (key === "tourism" && SEE.test(value)) || (key === "amenity" && /^(place_of_worship|theatre|arts_centre)$/.test(value)) || key === "building" && /^(church|cathedral)$/.test(value)) return "see";
  if (key === "amenity" && /^(restaurant|fast_food|food_court|ice_cream)$/.test(value)) return "eat";
  if (key === "amenity" && /^(cafe|bar|pub|biergarten)$/.test(value)) return "drink";
  if (key === "shop" || (key === "amenity" && value === "marketplace")) return "shop";
  if (key === "tourism" && /^(hotel|hostel|guest_house|apartment|motel|camp_site|chalet)$/.test(value)) return "stay";
  if (key === "leisure" || key === "natural" || (key === "tourism" && value === "picnic_site")) return "do";
  return "other";
}

export function hitOf(f: Feature): PlaceHit | undefined {
  const p = f.properties, [lng, lat] = f.geometry.coordinates;
  const name = p.name || [p.street, p.housenumber].filter(Boolean).join(" ") || p.city;
  if (!name || !Number.isFinite(lat) || !Number.isFinite(lng)) return undefined;
  const sub = [p.name ? [p.street, p.housenumber].filter(Boolean).join(" ") : "", p.city ?? p.county, p.country].filter((x) => x && x !== name).join(", ");
  return { name, lat, lng, sub, kind: kindFromOsm(p.osm_key, p.osm_value), id: `${p.osm_type ?? ""}${p.osm_id ?? `${lat},${lng}`}` };
}

const URL_BASE = "https://photon.komoot.io/api/";

/** Places matching `q`, those near `near` first. */
export async function searchPlaces(q: string, near?: LatLng, signal?: AbortSignal): Promise<PlaceHit[]> {
  const p = new URLSearchParams({ q, limit: "8", lang: "en" });
  if (near) { p.set("lat", String(near.lat)); p.set("lon", String(near.lng)); }
  const r = await fetch(`${URL_BASE}?${p}`, { signal });
  if (!r.ok) throw new Error(`Place search failed (${r.status})`);
  const j = await r.json() as { features?: Feature[] };
  const seen = new Set<string>();
  return (j.features ?? []).map(hitOf).filter((h): h is PlaceHit => !!h && !seen.has(h.id) && !!seen.add(h.id));
}

/** What's at a dropped pin: the nearest named place, for the name. */
export async function placeAt(at: LatLng): Promise<PlaceHit | undefined> {
  const p = new URLSearchParams({ lat: String(at.lat), lon: String(at.lng), lang: "en", limit: "1" });
  const r = await fetch(`https://photon.komoot.io/reverse?${p}`);
  if (!r.ok) return undefined;
  const f = ((await r.json()) as { features?: Feature[] }).features?.[0];
  return f ? hitOf(f) : undefined;
}

/** Where a city is, for searching near it before the trip has any places with a location (kept for the session). */
export async function cityCenter(city: string): Promise<LatLng | undefined> {
  const key = `knowledgePath.city.${city.toLowerCase()}`;
  const had = sessionStorage.getItem(key);
  if (had) { try { return JSON.parse(had) as LatLng; } catch { /* fetch again */ } }
  const p = new URLSearchParams({ q: city, limit: "1", lang: "en", osm_tag: "place" });
  const r = await fetch(`${URL_BASE}?${p}`);
  if (!r.ok) return undefined;
  const f = ((await r.json()) as { features?: Feature[] }).features?.[0];
  if (!f) return undefined;
  const c = { lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] };
  sessionStorage.setItem(key, JSON.stringify(c));
  return c;
}
