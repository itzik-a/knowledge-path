/* A trip's map (PLAN.md §34), loaded on first use (`lazyPart`): MapLibre GL with OpenFreeMap's tiles (free, no key).
   Each day's stops are numbered in the day's colour and joined in order; places not on a day show their kind; a
   stay with a location (from Bookings) is 🏠. Show all days or one. A tap on a marker shows its card (open it, Google
   Maps); a long press on the map (a right-click with a mouse) drops a pin there and opens the Add a place sheet.
   "Where I am" asks for the location only when tapped. Tiles already seen stay in the service worker's cache, so the
   map works on the trip with what was looked at before. */
import { useEffect, useMemo, useRef, useState } from "react";
import maplibregl, { type Map as MlMap, type Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { hasGeo, placeKind, type Booking, type Place, type Trip } from "../../shared/trips.ts";
import { directionsUrl, placeUrl, type LatLng } from "../../shared/geo.ts";
import { openSheet } from "../lib/sheets";
import { IconClose, IconExternal } from "./Icons";

const STYLE = (dark: boolean) => `https://tiles.openfreemap.org/styles/${dark ? "dark" : "positron"}`;
const isDark = () => document.documentElement.dataset.theme === "dark";
/** Day n's colour: the categorical series, round and round. */
export const dayColorVar = (n: number) => `--s${((n - 1) % 8) + 1}`;
const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888";

export type MapDay = "all" | "places" | number;

interface Pin { key: string; place?: Place; stay?: Booking; at: LatLng; day: number | null; n?: number }

function pinsOf(trip: Trip, show: MapDay): Pin[] {
  const out: Pin[] = [];
  if (show === "all" || show === "places") for (const p of trip.places) if (hasGeo(p)) out.push({ key: `p${p.line}`, place: p, at: { lat: p.lat, lng: p.lng }, day: null });
  for (const d of trip.days) {
    if (show !== "all" && show !== d.n) continue;
    d.places.forEach((p, i) => { if (hasGeo(p)) out.push({ key: `d${p.line}`, place: p, at: { lat: p.lat, lng: p.lng }, day: d.n, n: i + 1 }); });
  }
  for (const b of trip.bookings) if (b.kind === "stay" && b.place && hasGeo(b.place)) out.push({ key: `s${b.line}`, stay: b, at: { lat: b.place.lat, lng: b.place.lng }, day: null });
  return out;
}

export default function TripMap({ path, trip, show, onShow, tall }: { path: string; trip: Trip; show: MapDay; onShow: (d: MapDay) => void; tall?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const [ready, setReady] = useState(false);
  const [sel, setSel] = useState<Pin | null>(null);
  const [failed, setFailed] = useState(false);
  const pins = useMemo(() => pinsOf(trip, show), [trip, show]);
  const located = useMemo(() => [...trip.places, ...trip.days.flatMap((d) => d.places)].filter(hasGeo).length, [trip]);
  const where = `${show}|${pins.map((p) => `${p.key}:${p.at.lat},${p.at.lng}`).join("|")}`;
  const sig = pins.map((p) => `${p.key}:${p.at.lat},${p.at.lng}:${p.n ?? ""}:${p.place?.done ? 1 : 0}:${p.place?.kind ?? ""}:${p.place?.name ?? p.stay?.place?.name ?? ""}`).join("|");
  const fitted = useRef("");

  // the map, once
  useEffect(() => {
    if (!box.current) return;
    let m: MlMap;
    try {
      m = new maplibregl.Map({
        container: box.current, style: STYLE(isDark()), center: [0, 20], zoom: 1.5,
        attributionControl: { compact: true }, cooperativeGestures: false, dragRotate: false, pitchWithRotate: false,
      });
    } catch { setFailed(true); return; }
    m.touchZoomRotate.disableRotation();
    if (matchMedia("(pointer: fine)").matches) m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    m.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true }), "top-right");
    m.on("load", () => setReady(true));
    m.on("error", (e) => { if (/style|Failed to fetch/i.test(String(e.error?.message ?? ""))) setFailed(!m.loaded()); });
    // a long press (touch) or a right-click drops a pin
    let hold: ReturnType<typeof setTimeout> | undefined;
    const drop = (at: LatLng) => openSheet({ kind: "place", path, day: null, at });
    m.on("contextmenu", (e) => drop({ lat: e.lngLat.lat, lng: e.lngLat.lng }));
    m.on("touchstart", (e) => {
      if (e.originalEvent.touches.length !== 1) return;
      const at = { lat: e.lngLat.lat, lng: e.lngLat.lng };
      hold = setTimeout(() => drop(at), 650);
    });
    for (const ev of ["touchend", "touchmove", "touchcancel", "movestart"] as const) m.on(ev, () => clearTimeout(hold));
    map.current = m;
    // the theme changes: the other style (markers are elements, the lines are added again on style.load)
    const mo = new MutationObserver(() => m.setStyle(STYLE(isDark())));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(box.current);
    return () => { clearTimeout(hold); mo.disconnect(); ro.disconnect(); m.remove(); map.current = null; };
  }, [path]);

  // the markers, the day lines and the view
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    for (const mk of markers.current) mk.remove();
    markers.current = pins.map((pin) => {
      const el = document.createElement("button");
      el.type = "button";
      const p = pin.place;
      el.className = `map-pin${pin.day != null ? " day" : pin.stay ? " stay" : " pool"}${p?.done ? " done" : ""}`;
      if (pin.day != null) { el.style.setProperty("--pin", `var(${dayColorVar(pin.day)})`); el.textContent = String(pin.n); }
      else el.textContent = pin.stay ? "🏠" : placeKind(p!.kind).icon;
      el.setAttribute("aria-label", pin.stay ? `Stay: ${pin.stay.place!.name}` : `${p!.name}${pin.day != null ? `, day ${pin.day} stop ${pin.n}` : ""}`);
      el.addEventListener("click", (e) => { e.stopPropagation(); setSel(pin); });
      return new maplibregl.Marker({ element: el }).setLngLat([pin.at.lng, pin.at.lat]).addTo(m);
    });
    const lines = () => {
      const features = trip.days.filter((d) => show === "all" || show === d.n).map((d) => ({
        type: "Feature" as const, properties: { color: cssVar(dayColorVar(d.n)) },
        geometry: { type: "LineString" as const, coordinates: d.places.filter(hasGeo).map((p) => [p.lng!, p.lat!]) },
      })).filter((f) => f.geometry.coordinates.length > 1);
      const data = { type: "FeatureCollection" as const, features };
      const src = m.getSource("days") as maplibregl.GeoJSONSource | undefined;
      if (src) src.setData(data);
      else {
        m.addSource("days", { type: "geojson", data });
        m.addLayer({ id: "days", type: "line", source: "days", paint: { "line-color": ["get", "color"], "line-width": 3, "line-opacity": .75, "line-dasharray": [2, 1.5] }, layout: { "line-cap": "round", "line-join": "round" } });
      }
    };
    lines();
    m.on("style.load", lines);
    // the view only moves when the places do, not when one is ticked or renamed
    if (pins.length && fitted.current !== where) {
      fitted.current = where;
      const b = new maplibregl.LngLatBounds();
      for (const p of pins) b.extend([p.at.lng, p.at.lat]);
      m.fitBounds(b, { padding: 48, maxZoom: 15, duration: 0 });
    }
    return () => { m.off("style.load", lines); };
  }, [sig, ready, show]); // eslint-disable-line react-hooks/exhaustive-deps

  // the selected pin as it is now; gone with its place
  useEffect(() => { if (sel) setSel(pins.find((p) => p.key === sel.key) ?? null); }, [pins]); // eslint-disable-line react-hooks/exhaustive-deps

  const p = sel?.place;
  return (
    <div className={`trip-map${tall ? " tall" : ""}`}>
      <div className="chips map-days" role="group" aria-label="Show on the map">
        <button type="button" className="chip" aria-pressed={show === "all"} onClick={() => onShow("all")}>All</button>
        {trip.places.length > 0 && <button type="button" className="chip" aria-pressed={show === "places"} onClick={() => onShow("places")}>Places</button>}
        {trip.days.map((d) => (
          <button key={d.n} type="button" className="chip" aria-pressed={show === d.n} onClick={() => onShow(d.n)}>
            <span className="day-dot" style={{ background: `var(${dayColorVar(d.n)})` }} aria-hidden="true" /> Day {d.n}
          </button>
        ))}
      </div>
      <div className="map-box">
        <div ref={box} className="map-canvas" />
        {failed && <p className="map-note muted small">The map can't load right now (offline?). Places you've already looked at show when the map has been seen before.</p>}
        {!failed && ready && !located && <p className="map-note muted small">No place has a location yet: add one with a search or a Google Maps link, or long-press the map to drop a pin.</p>}
        {sel && (
          <div className="map-card card" role="dialog" aria-label={p?.name ?? sel.stay?.place?.name}>
            <div className="map-card-head">
              <span aria-hidden="true">{sel.stay ? "🏠" : placeKind(p!.kind).icon}</span>
              <b className="grow" dir="auto">{p?.name ?? sel.stay!.place!.name}</b>
              <button type="button" className="icon-btn subtle" aria-label="Close" onClick={() => setSel(null)}><IconClose width={18} height={18} /></button>
            </div>
            <p className="muted small" dir="auto">{[sel.day != null ? `Day ${sel.day} · stop ${sel.n}` : sel.stay ? "Where you stay" : "Not on a day yet", p?.time, p?.note].filter(Boolean).join(" · ")}</p>
            <div className="btn-row">
              {p && <button type="button" className="btn sm" onClick={() => openSheet({ kind: "place", path, line: p.line, key: p.key })}>Open</button>}
              <a className="btn sm ghost" href={directionsUrl(undefined, { name: p?.name ?? sel.stay!.place!.name, ...sel.at })} target="_blank" rel="noopener">Directions <IconExternal /></a>
              <a className="btn sm ghost" href={placeUrl(p ?? { name: sel.stay!.place!.name, ...sel.at })} target="_blank" rel="noopener">Google Maps <IconExternal /></a>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
