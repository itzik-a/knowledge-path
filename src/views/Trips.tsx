/* #trips: trips under way, coming up, ideas, and past ones folded; and one trip's page (#doc/Trips/<name>.md, PLAN.md
   §34): its bookings, the places not on a day yet, the days with their stops and legs, and packing. */
import { splitItems } from "../../shared/shopping.ts";
import { versionsItem } from "../components/versionsItem";
import { Suspense, useMemo, useRef, useState, type DragEvent, type FormEvent, type ReactNode } from "react";
import { lazyPart } from "../lib/lazy";
import { Boundary } from "../components/Boundary";
import type { MapDay } from "../components/TripMap";
import type { Doc, Index } from "../../shared/index.ts";
import { alertsOf, alertText, bookingAt, dayDate, isAlertFor, daysBetween, hasGeo, shortDay, tripDates, tripLength, tripPhase, type Day, type Place, type Trip } from "../../shared/trips.ts";
import { directionsUrl, distanceKm, kmText, minText, modeFor, walkMinutes } from "../../shared/geo.ts";
import { todayISO } from "../../shared/vault.ts";
import { BookingRow, NextBooking, StopRow, TripRow, tripWhen } from "../components/trips";
import { LineIcon } from "../components/LineIcons";
import { IconBack, IconDirections, IconEdit, IconMore, IconPlus } from "../components/Icons";
import { Menu, Seg, useMedia, useSessionState } from "../components/ui";
import { NoteBody } from "../components/NoteBody";
import { LockedBody } from "../components/PrivateNotes";
import { back } from "../lib/route";
import { openSheet } from "../lib/sheets";
import { deleteDocs, pinItem } from "../state/actions";
import { useIndex } from "../state/store";
import {
  addTripDay, addTripPacking, moveTripPlace, orderTripDay, packTripItem, removeTripDay, removeTripLine, tickTripPlace, tripsOf, useTrip,
} from "../state/trips";
import { DocTags, LinkedFrom, TitleInput, togglePrivate } from "./DocPage";
import { ReminderLine, remindItem } from "../components/NoteRemind";

// the map is MapLibre: loaded only when a map is shown (src/lib/lazy.ts)
const TripMap = lazyPart(() => import("../components/TripMap"));

const byStart = (a: Doc, b: Doc) => (a.trip!.start ?? "").localeCompare(b.trip!.start ?? "") || a.title.localeCompare(b.title);

export function Trips() {
  const ix = useIndex();
  const today = todayISO();
  const all = useMemo(() => tripsOf(ix), [ix]);
  const by = (ph: string) => all.filter((d) => tripPhase(d.trip!, today) === ph);
  const now = by("now").sort(byStart), upcoming = by("upcoming").sort(byStart), ideas = by("idea").sort((a, b) => a.title.localeCompare(b.title));
  const past = by("past").sort((a, b) => -byStart(a, b));
  const add = () => openSheet({ kind: "trip" });
  return (
    <>
      <div className="page-head row-head">
        <div>
          <h1 className="display">Trips</h1>
          {all.length > 0 && <p className="muted">{[upcoming.length + now.length ? `${upcoming.length + now.length} coming up` : "", ideas.length ? `${ideas.length} ${ideas.length === 1 ? "idea" : "ideas"}` : ""].filter(Boolean).join(" · ") || `${all.length} past`}</p>}
        </div>
        <div className="head-actions">
          {all.length > 0 && <button type="button" className="icon-btn subtle" title="New trip" aria-label="New trip" onClick={add}><IconPlus /></button>}
        </div>
      </div>
      {all.length === 0 ? (
        <section className="card empty">
          <h2>No trips yet</h2>
          <p className="muted">Plan one: the places you want to see, a day for each, how to get between them, your bookings and what to pack.</p>
          <p className="muted small">Each trip is a note in <code>Trips/</code>, plain Markdown; its places show on a map in Obsidian too.</p>
          <div className="btn-row"><button type="button" className="btn primary" onClick={add}><IconPlus /> Plan a trip</button></div>
        </section>
      ) : (
        <>
          {now.length > 0 && <TripList title="Under way" trips={now} />}
          {upcoming.length > 0 && <TripList title="Coming up" trips={upcoming} />}
          {ideas.length > 0 && <TripList title="Ideas" trips={ideas} />}
          {past.length > 0 && <TripList title="Past" trips={past} />}
        </>
      )}
    </>
  );
}

function TripList({ title, trips }: { title: string; trips: Doc[] }) {
  return (
    <section className="card">
      <h2>{title}</h2>
      <ul className="item-list trip-list">{trips.map((d) => <TripRow key={d.path} d={d} />)}</ul>
    </section>
  );
}

type Tab = "plan" | "map" | "bookings" | "packing";

export function TripPage({ d, ix }: { d: Doc; ix: Index }) {
  const t = d.trip!;
  const trip = useTrip(d);
  const [tabRaw, setTab] = useSessionState<Tab>(`knowledgePath.trip.tab.${d.path}`, "plan");
  const [mapDay, setMapDay] = useSessionState<MapDay>(`knowledgePath.trip.mapDay.${d.path}`, "all");
  // wide enough, the map sits beside the plan instead of being a tab
  const wide = useMedia("(min-width: 1280px)");
  const tab: Tab = wide && tabRaw === "map" ? "plan" : tabRaw;
  const [editing, setEditing] = useState(false);
  const today = todayISO();
  const phase = tripPhase(t, today);
  const len = tripLength(t);
  const facts = [tripDates(t), len && len > 1 ? `${len} days` : "", t.cities.join(", "), t.with.length ? `with ${t.with.join(", ")}` : ""].filter(Boolean).join(" · ");
  const packed = trip.packing.filter((p) => p.done).length;

  return (
    <>
      <button type="button" className="back link-row" onClick={() => back("#trips")}><IconBack /> Trips</button>
      <section className="card res-head">
        <div className="res-top">
          <span className="res-emoji" aria-hidden="true"><LineIcon name="trip" size={30} /></span>
          <div className="res-title">
            <span className="eyebrow">{phase === "idea" ? "Trip idea" : phase === "past" ? "Past trip" : `Trip · ${tripWhen(t, today)}`}</span>
            <TitleInput d={d} />
            {facts && <p className="muted small" dir="auto">{facts}</p>}
            {(phase === "upcoming" || phase === "now") && <NextBooking s={d.tripSum} today={today} />}
            <ReminderLine d={d} />
          </div>
          <Menu label="More" icon={<IconMore />} items={[
            { label: "Edit details", run: () => openSheet({ kind: "trip", path: d.path }) },
            !d.sealed && { label: editing ? "Done editing" : "Edit as text", run: () => setEditing((x) => !x) },
            "-",
            pinItem(d),
            versionsItem(d.path),
            remindItem(d),
            !d.sealed && { label: d.private ? "Unlock…" : "Lock", run: () => void togglePrivate(d.path, !!d.private) },
            "-",
            { label: "Delete", danger: true, run: async () => { if (await deleteDocs([d.path])) back("#trips"); } },
          ]} />
        </div>
        {!d.sealed && (
          <div className="btn-row">
            <button type="button" className="btn primary sm" onClick={() => openSheet({ kind: "place", path: d.path, day: null })}><IconPlus /> Place</button>
            <button type="button" className="btn sm" onClick={() => openSheet({ kind: "trip", path: d.path })}>Details</button>
            <button type="button" className="btn ghost sm" onClick={() => setEditing((x) => !x)}><IconEdit /> {editing ? "Done" : "Edit as text"}</button>
          </div>
        )}
      </section>

      {d.sealed ? <section className="card"><LockedBody /></section>
        : editing ? (
          <section className="card">
            <div className="card-head">
              <h2>Edit as text</h2>
              <button type="button" className="btn ghost sm" onClick={() => setEditing(false)}>Done</button>
            </div>
            <p className="muted small">A place is a line like <code>- [ ] 09:30 [Name](geo:38.69,-9.21) tag:see · a note</code>, under <code>## Places</code> or a <code>## Day 1</code> heading; an indented <code>- 🚶 12 min</code> under it is the way to the next stop.</p>
            <NoteBody path={d.path} body={d.body} />
          </section>
        ) : (
          <>
            {trip.intro && <section className="card"><p className="small" dir="auto">{trip.intro}</p></section>}
            <Seg<Tab> className="trip-tabs" label="Show" value={tab} onChange={setTab} options={[
              { id: "plan", label: "Plan" },
              ...(wide ? [] : [{ id: "map" as const, label: "Map" }]),
              { id: "bookings", label: trip.bookings.length ? `Bookings · ${trip.bookings.length}` : "Bookings" },
              { id: "packing", label: trip.packing.length ? `Packing · ${packed}/${trip.packing.length}` : "Packing" },
            ]} />
            {(() => {
              const body = tab === "plan" ? <PlanTab d={d} trip={trip} />
                : tab === "map" ? <MapPart d={d} trip={trip} show={mapDay} onShow={setMapDay} />
                : tab === "bookings" ? <BookingsTab d={d} trip={trip} />
                : <PackingTab d={d} trip={trip} />;
              return wide ? (
                <div className="trip-cols">
                  <div className="trip-col">{body}</div>
                  <aside className="trip-map-col"><MapPart d={d} trip={trip} show={mapDay} onShow={setMapDay} /></aside>
                </div>
              ) : body;
            })()}
          </>
        )}
      <LinkedFrom ix={ix} path={d.path} />
      <DocTags d={d} />
    </>
  );
}

function MapPart({ d, trip, show, onShow }: { d: Doc; trip: Trip; show: MapDay; onShow: (v: MapDay) => void }) {
  return (
    <Boundary quiet>
      <Suspense fallback={<div className="trip-map loading" />}>
        <TripMap path={d.path} trip={trip} show={show} onShow={onShow} />
      </Suspense>
    </Boundary>
  );
}

// ── Plan ──────────────────────────────────────────────────────

type Dragged = { line: number; key: string };
const DRAG_TYPE = "application/x-kp-place";

function PlanTab({ d, trip }: { d: Doc; trip: Trip }) {
  const t = d.trip!;
  const fine = useMedia("(pointer: fine)");
  const today = todayISO();
  const all = [...trip.places, ...trip.days.flatMap((x) => x.places)];
  const find = (g: Dragged) => all.find((p) => p.line === g.line && p.key === g.key);
  const dragged = useRef<Dragged | null>(null);
  const dragProps = (p: Place, day: number | null, index: number) => !fine ? undefined : {
    onDragStart: (e: DragEvent) => { dragged.current = { line: p.line, key: p.key }; e.dataTransfer.setData(DRAG_TYPE, p.key); e.dataTransfer.effectAllowed = "move"; },
    onDragOver: (e: DragEvent) => { if (dragged.current) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; } },
    onDrop: (e: DragEvent) => {
      e.preventDefault(); e.stopPropagation();
      const g = dragged.current; dragged.current = null;
      const q = g && find(g);
      if (!q || q === p) return;
      // dropped on a stop: it goes before it (after it, when it came from above in the same list)
      const from = q.day === day ? (day == null ? trip.places : trip.days.find((x) => x.n === day)!.places).indexOf(q) : -1;
      moveTripPlace(d.path, q, day, from >= 0 && from < index ? index - 1 : index);
    },
  };
  const dropOn = (day: number | null) => !fine ? {} : {
    onDragOver: (e: DragEvent) => { if (dragged.current) e.preventDefault(); },
    onDrop: (e: DragEvent) => { e.preventDefault(); const g = dragged.current; dragged.current = null; const q = g && find(g); if (q) moveTripPlace(d.path, q, day); },
  };
  const open = (p: Place) => openSheet({ kind: "place", path: d.path, line: p.line, key: p.key });
  const move = (p: Place, list: Place[], by: number) => {
    const i = list.indexOf(p) + by;
    if (i >= 0 && i < list.length) moveTripPlace(d.path, p, p.day, i, true);
  };
  const tools = (p: Place, list: Place[]) => (
    <Menu label={`More for ${p.name}`} icon={<IconMore />} items={[
      { label: "Edit", run: () => open(p) },
      list.indexOf(p) > 0 && { label: "Move up", run: () => move(p, list, -1) },
      list.indexOf(p) < list.length - 1 && { label: "Move down", run: () => move(p, list, 1) },
      "-",
      p.day != null && list.indexOf(p) < list.length - 1 && { label: "How do I get there? (Claude)", run: () => openSheet({ kind: "legs", path: d.path, day: p.day!, from: list.indexOf(p) }) },
      "-",
      p.day != null && { label: "Back to Places", run: () => moveTripPlace(d.path, p, null) },
      ...trip.days.filter((x) => x.n !== p.day).slice(0, 8).map((x) => ({ label: `To day ${x.n}${x.title ? ` · ${x.title}` : ""}`, run: () => moveTripPlace(d.path, p, x.n) })),
    ]} />
  );

  if (!all.length && !trip.days.length) {
    return (
      <section className="card empty">
        <h2>Where do you want to go?</h2>
        <p className="muted">Add the places you want to see. Put them on days when you know when, and order each day.</p>
        <div className="btn-row">
          <button type="button" className="btn primary" onClick={() => openSheet({ kind: "place", path: d.path, day: null })}><IconPlus /> Add a place</button>
          <button type="button" className="btn" onClick={() => addTripDay(d.path)}><IconPlus /> Add a day</button>
        </div>
      </section>
    );
  }
  return (
    <>
      <section className="card trip-pool" {...dropOn(null)}>
        <div className="card-head">
          <h2>Places {trip.places.length > 0 && <span className="muted">· {trip.places.length}</span>}</h2>
          <button type="button" className="btn ghost sm" onClick={() => openSheet({ kind: "place", path: d.path, day: null })}><IconPlus /> Place</button>
        </div>
        {trip.places.length
          ? <ul className="stops">{trip.places.map((p, i) => <StopRow key={p.line} p={p} onOpen={() => open(p)} onTick={() => tickTripPlace(d.path, p)} drag={dragProps(p, null, i)} tools={tools(p, trip.places)} />)}</ul>
          : <p className="muted small">{trip.days.length ? "Every place is on a day." : "None yet."}{fine && trip.days.length ? " Drag a stop here to take it off its day." : ""}</p>}
      </section>
      {trip.days.map((day) => (
        <DayCard key={day.line} d={d} day={day} date={dayDate(t.start, day.n)} today={today} dropOn={dropOn(day.n)}
          rows={day.places.map((p, i) => (
            <StopRow key={p.line} p={p} n={i + 1} onOpen={() => open(p)} onTick={() => tickTripPlace(d.path, p)} drag={dragProps(p, day.n, i)} tools={tools(p, day.places)}
              leg={i < day.places.length - 1 || p.leg ? <LegLine p={p} next={day.places[i + 1]} onOpen={() => open(p)} /> : undefined} />
          ))} />
      ))}
      <button type="button" className="btn trip-add-day" onClick={() => addTripDay(d.path)}><IconPlus /> Add a day</button>
    </>
  );
}

/** The way from a stop to the next: what the leg says (or a nudge), how far it is with a walking time, and Google
    Maps' directions (the leg's way of getting about; else walking when it's close, public transport when not). */
function LegLine({ p, next, onOpen }: { p: Place; next?: Place; onOpen: () => void }) {
  const km = next && hasGeo(p) && hasGeo(next) ? distanceKm(p, next) : undefined;
  const far = km != null ? `${kmText(km)} · ${minText(walkMinutes(km))} on foot` : "";
  return (
    <div className={`leg${p.leg ? "" : " empty"}`}>
      <span className="leg-rail" aria-hidden="true" />
      <button type="button" className="leg-text" onClick={onOpen}>
        <span className="small" dir="auto">{p.leg ? p.leg.text : next ? "How do you get to the next stop?" : ""}</span>
        {far && <span className="leg-far muted small">{far}</span>}
      </button>
      {next && (
        <a className="icon-btn subtle leg-go" href={directionsUrl(p, next, p.leg?.mode?.google ?? modeFor(km))} target="_blank" rel="noopener"
          aria-label={`Directions to ${next.name} in Google Maps`} title="Directions in Google Maps"><IconDirections /></a>
      )}
    </div>
  );
}

function DayCard({ d, day, date, today, rows, dropOn }: { d: Doc; day: Day; date?: string; today: string; rows: ReactNode[]; dropOn: object }) {
  const isToday = date === today;
  // worth ordering: 2 located stops without a time that could swap, and a third place to measure from (a stop with a
  // time, or the stay that night)
  const free = day.places.filter((p) => hasGeo(p) && !p.time).length;
  const canOrder = free >= 2 && (free >= 3 || day.places.some((p) => hasGeo(p) && p.time) || !!d.trip?.start);
  const ago = date ? daysBetween(date, today) : undefined;
  return (
    <section className={`card trip-day${isToday ? " today" : ""}`} {...dropOn}>
      <div className="card-head">
        <h2>
          <span>Day {day.n}</span>
          {date && <span className="muted"> · {shortDay(date)}</span>}
          {day.title && <span dir="auto"> · {day.title}</span>}
          {isToday && <span className="today-chip">Today</span>}
        </h2>
        <span className="row-tools">
          <button type="button" className="icon-btn subtle" aria-label={`Add a place to day ${day.n}`} title="Add a place" onClick={() => openSheet({ kind: "place", path: d.path, day: day.n })}><IconPlus /></button>
          <Menu label={`More for day ${day.n}`} icon={<IconMore />} items={[
            { label: "Add a place", run: () => openSheet({ kind: "place", path: d.path, day: day.n }) },
            { label: day.title ? "Rename the day" : "Name the day", run: () => openSheet({ kind: "tripDay", path: d.path, day: day.n }) },
            "-",
            canOrder && { label: "Order the day (shortest way)", run: () => orderTripDay(d.path, day.n) },
            day.places.length > 1 && { label: "Plan the legs with Claude", run: () => openSheet({ kind: "legs", path: d.path, day: day.n }) },
            "-",
            { label: "Remove the day", danger: true, run: () => removeTripDay(d.path, day.n) },
          ]} />
        </span>
      </div>
      {rows.length ? <ol className="stops">{rows}</ol> : <p className="muted small">{ago != null && ago > 0 ? "Nothing planned that day." : "Nothing planned yet: add a place, or move one here from Places."}</p>}
      {day.text && <p className="muted small day-text" dir="auto">{day.text}</p>}
    </section>
  );
}

// ── Bookings ──────────────────────────────────────────────────

function BookingsTab({ d, trip }: { d: Doc; trip: Trip }) {
  const today = todayISO();
  const list = [...trip.bookings].sort((a, b) => (bookingAt(a) || "9").localeCompare(bookingAt(b) || "9"));
  const add = () => openSheet({ kind: "booking", path: d.path });
  const alerts = alertsOf(d.fm);
  return (
    <section className="card">
      <div className="card-head">
        <h2>Bookings</h2>
        <button type="button" className="btn ghost sm" onClick={add}><IconPlus /> Booking</button>
      </div>
      {list.length
        ? <ul className="bookings">{list.map((b) => {
            const a = alerts.find((x) => isAlertFor(x, b));
            return <BookingRow key={b.line} b={b} past={!!b.date && (b.endDate ?? b.date) < today} alert={a && alertText(a)} onOpen={() => openSheet({ kind: "booking", path: d.path, line: b.line })} />;
          })}</ul>
        : <p className="muted small">Flights, trains, where you stay, tickets and tables: when, the reference and the link, in one place.</p>}
    </section>
  );
}

// ── Packing ───────────────────────────────────────────────────

function PackingTab({ d, trip }: { d: Doc; trip: Trip }) {
  const [v, setV] = useState("");
  const add = (e: FormEvent) => {
    e.preventDefault();
    const items = splitItems(v);
    if (items.length) addTripPacking(d.path, items);
    setV("");
  };
  const list = [...trip.packing].sort((a, b) => Number(a.done) - Number(b.done));
  return (
    <section className="card">
      <h2>Packing</h2>
      <form className="pack-add" onSubmit={add}>
        <input className="text-input" dir="auto" placeholder="Add things to pack (commas split)" value={v} onChange={(e) => setV(e.target.value)} aria-label="Add to the packing list" />
        <button type="submit" className="btn sm" disabled={!v.trim()}>Add</button>
      </form>
      {list.length > 0 && (
        <ul className="pack-list">
          {list.map((p) => (
            <li key={p.line} className={p.done ? "done" : undefined}>
              <label>
                <input type="checkbox" checked={p.done} onChange={(e) => packTripItem(d.path, p.line, e.target.checked)} />
                <span dir="auto">{p.text}</span>
              </label>
              <button type="button" className="icon-btn subtle pack-x" aria-label={`Remove ${p.text}`} onClick={() => removeTripLine(d.path, p.line, p.text)}>×</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
