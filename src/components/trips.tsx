/* Pieces of the trip pages (PLAN.md §34): a trip's row, where it is from today, a stop with its leg, a booking. */
import type { DragEvent, ReactNode } from "react";
import type { Doc } from "../../shared/index.ts";
import {
  bookingKind, daysBetween, placeKind, shortDay, tripDates, tripLength, tripPhase,
  nextBooking, type Booking, type Place, type TripInfo, type TripSummary,
} from "../../shared/trips.ts";
import { todayISO } from "../../shared/vault.ts";
import { docHref } from "../lib/route";
import { showToast } from "../lib/toast";
import { IconCopy, IconExternal } from "./Icons";
import { Glyph, LineIcon } from "./LineIcons";


/** Where a trip is from today, in words: "In 12 days", "Tomorrow", "Day 2 of 5", "Idea", "Past". */
export function tripWhen(t: TripInfo, today = todayISO()): string {
  const phase = tripPhase(t, today);
  if (phase === "idea") return "Idea";
  if (phase === "past") return "Past";
  if (phase === "now") return `Day ${daysBetween(t.start!, today) + 1} of ${tripLength(t)}`;
  const n = daysBetween(today, t.start!);
  return n === 1 ? "Tomorrow" : `In ${n} days`;
}

/** "18 places · 3 of 4 days planned · 2 bookings" */
export function tripCounts(s?: TripSummary): string {
  if (!s) return "";
  return [
    s.places ? `${s.places} ${s.places === 1 ? "place" : "places"}` : "",
    s.days ? `${s.planned} of ${s.days} ${s.days === 1 ? "day" : "days"} planned` : "",
    s.bookings ? `${s.bookings} ${s.bookings === 1 ? "booking" : "bookings"}` : "",
  ].filter(Boolean).join(" · ");
}

/** "Tomorrow 06:10 · TLV → LIS", after the booking's icon (drawn as a line icon) */
export function nextBookingText(s?: TripSummary, today = todayISO()): string {
  const b = nextBooking(s, today);
  if (!b?.date) return "";
  const n = daysBetween(today, b.date);
  const day = n === 0 ? "Today" : n === 1 ? "Tomorrow" : shortDay(b.date);
  return `${day}${b.time ? " " + b.time : ""}${b.what || b.place ? " · " + (b.what || b.place) : ""}`;
}

/** The trip's next booking as a line: "Next:", its icon, when and what. */
export function NextBooking({ s, today = todayISO() }: { s?: TripSummary; today?: string }) {
  const text = nextBookingText(s, today);
  if (!text) return null;
  return <p className="small trip-next" dir="auto">Next: <Glyph value={nextBooking(s, today)!.icon} size={14} className="inline-glyph" />{text}</p>;
}

export function TripRow({ d }: { d: Doc }) {
  const t = d.trip!;
  const when = tripWhen(t);
  const sub = [tripDates(t), t.cities.join(", ")].filter(Boolean).join(" · ");
  return (
    <li>
      <a className="trip-row" href={docHref(d.path)}>
        <span className="trip-emoji" aria-hidden="true"><LineIcon name="trip" size={22} /></span>
        <span className="grow">
          <span className="trip-row-head"><b dir="auto" className="clamp1">{d.title}</b><span className={`trip-when${tripPhase(t, todayISO()) === "now" ? " now" : ""}`}>{when}</span></span>
          {sub && <span className="muted small clamp1" dir="auto">{sub}</span>}
          {tripCounts(d.tripSum) && <span className="muted small">{tripCounts(d.tripSum)}</span>}
        </span>
        <span className="chev" aria-hidden="true">›</span>
      </a>
    </li>
  );
}

/** A stop (or a place not on a day yet): the box (been there), its kind, time, name and note; under it the leg to the
    next stop. A tap opens its sheet; with a mouse it can be dragged to another day or place in the list. */
export function StopRow({ p, n, onOpen, onTick, leg, drag, tools }: {
  p: Place; n?: number; onOpen: () => void; onTick: () => void; leg?: ReactNode;
  drag?: { onDragStart: (e: DragEvent) => void; onDragOver: (e: DragEvent) => void; onDrop: (e: DragEvent) => void };
  tools?: ReactNode;
}) {
  const k = placeKind(p.kind);
  return (
    <li className={`stop${p.done ? " done" : ""}`} draggable={!!drag} {...drag}>
      <div className="stop-main">
        <button type="button" className="stop-box" role="checkbox" aria-checked={p.done} aria-label={p.done ? `Been to ${p.name}: untick` : `Tick ${p.name}: been there`} onClick={onTick}>
          {p.done ? "✓" : ""}
        </button>
        <button type="button" className="stop-open" onClick={onOpen}>
          {n != null && <span className={`stop-n k-${p.kind}`} aria-hidden="true">{n}</span>}
          <span className="stop-kind" aria-hidden="true" title={k.label}><Glyph value={k.icon} size={17} /></span>
          <span className="grow stop-text" dir="auto">
            <span className="stop-name" dir="auto">{p.time && <span className="stop-time">{p.time}</span>}<span className="stop-label">{p.name}</span>{p.lat == null && <span className="muted small"> · no location</span>}</span>
            {p.note && <span className="muted small clamp1" dir="auto">{p.note}</span>}
            {p.sub.length > 0 && <span className="muted small clamp1" dir="auto">{p.sub.map((s) => s.text).join(" · ")}</span>}
          </span>
        </button>
        {tools}
      </div>
      {leg}
    </li>
  );
}

const when = (b: Booking) => {
  if (!b.date) return "";
  const a = `${shortDay(b.date)}${b.time ? " " + b.time : ""}`;
  if (!b.endDate && !b.endTime) return a;
  if (b.endDate && b.endDate !== b.date) return `${a} → ${shortDay(b.endDate)}${b.endTime ? " " + b.endTime : ""}`;
  return `${a}–${b.endTime}`;
};

/** A booking: its kind, when, what, its ref (copied with a tap), price and link. `alert` is its reminder, when it has one ("The evening before (Wed 23 Dec 18:00)"). */
export function BookingRow({ b, past, alert, onOpen }: { b: Booking; past?: boolean; alert?: string; onOpen?: () => void }) {
  const k = bookingKind(b.kind);
  const title = b.what || b.place?.name || k.label;
  const copy = () => void navigator.clipboard?.writeText(b.ref!).then(() => showToast(`Copied ${b.ref}`), () => showToast("Couldn't copy"));
  return (
    <li className={`booking${past ? " past" : ""}`}>
      <span className="booking-icon" aria-hidden="true"><Glyph value={b.icon || k.icon} size={20} /></span>
      <span className="grow">
        {onOpen ? <button type="button" className="booking-open" onClick={onOpen}><b dir="auto">{title}</b></button> : <b dir="auto">{title}</b>}
        <span className="muted small" dir="auto">{[when(b), b.what && b.place ? b.place.name : "", ...b.extra, b.price].filter(Boolean).join(" · ")}</span>
        {b.note && <span className="muted small" dir="auto">{b.note}</span>}
        {alert && !past && <span className="muted small booking-alert"><LineIcon name="bell" size={13} className="inline-glyph" /> {alert}</span>}
      </span>
      <span className="booking-tools">
        {b.ref && <button type="button" className="ref-chip" onClick={copy} aria-label={`Copy the reference ${b.ref}`} title="Copy"><span>{b.ref}</span><IconCopy width={14} height={14} /></button>}
        {b.url && <a className="icon-btn subtle" href={b.url} target="_blank" rel="noopener" aria-label={b.urlLabel ? `Open ${b.urlLabel}` : "Open the booking"} title={b.urlLabel || "Open the booking"}><IconExternal /></a>}
      </span>
    </li>
  );
}
