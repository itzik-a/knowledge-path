/* The trip sheets (PLAN.md §34): a trip's details (new or edit), a place (add or edit: name, kind, day, time, note,
   the way to the next stop), a day's name, and a booking. */
import { useRef, useState, type FormEvent } from "react";
import {
  BOOKING_KINDS, bookingKind, dayDate, MODES, parseTrip, PLACE_KINDS, shortDay,
  type Booking, type BookingKind, type PlaceKind,
} from "../../shared/trips.ts";
import { docHref, go } from "../lib/route";
import { useIndex } from "../state/store";
import {
  addTripBooking, addTripPlace, createTrip, editTripBooking, nameTripDay, removeTripBooking, removeTripPlace, saveTripPlace,
  setTripDetails, type TripFields,
} from "../state/trips";
import { Field, Select, Sheet, closeSheet } from "./ui";

/** The ways offered as buttons for a leg (any other can be typed). */
const LEG_MODES = ["Walk", "Tram", "Bus", "Metro", "Train", "Ferry", "Car"];
const csv = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

// ── The trip ──────────────────────────────────────────────────

export function TripSheet({ path, onClose }: { path?: string; onClose: () => void }) {
  const ix = useIndex();
  const d = path ? ix.docs.get(path) : undefined;
  const t = d?.trip;
  const [title, setTitle] = useState(d?.title ?? "");
  const [start, setStart] = useState(t?.start ?? "");
  const [end, setEnd] = useState(t?.end ?? "");
  const [cities, setCities] = useState(t?.cities.join(", ") ?? "");
  const [who, setWho] = useState(t?.with.join(", ") ?? "");
  const [done, setDone] = useState(t?.status === "done");
  const [err, setErr] = useState("");
  const form = useRef<HTMLFormElement>(null);

  function save(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) { setErr("Give it a name: where, or what for."); return; }
    if (start && end && end < start) { setErr("The trip ends before it starts."); return; }
    const f: TripFields = { title: title.trim(), start: start || undefined, end: end || undefined, cities: csv(cities), with: csv(who), status: done ? "done" : undefined };
    if (d) {
      const next = setTripDetails(d.path, f);
      closeSheet(form.current);
      if (next !== d.path) { history.replaceState(history.state, "", docHref(next)); window.dispatchEvent(new HashChangeEvent("hashchange")); }
    } else {
      const p = createTrip(f);
      closeSheet(form.current);
      go(docHref(p));
    }
  }

  return (
    <Sheet title={d ? "Trip details" : "New trip"} onClose={onClose}>
      <form ref={form} className="form-grid" onSubmit={save}>
        <Field label="Name">
          <input className="text-input" dir="auto" data-autofocus={!d || undefined} value={title} onChange={(e) => { setTitle(e.target.value); setErr(""); }} placeholder="e.g. Lisbon 2027" />
        </Field>
        <div className="form-row">
          <Field label="From">
            <input className="text-input" type="date" value={start} onChange={(e) => { setStart(e.target.value); if (!end || e.target.value > end) setEnd(e.target.value); setErr(""); }} />
          </Field>
          <Field label="To">
            <input className="text-input" type="date" value={end} min={start || undefined} onChange={(e) => { setEnd(e.target.value); setErr(""); }} disabled={!start} />
          </Field>
        </div>
        <p className="muted small">{start ? "Each day gets its own list; changing the dates moves the days with them." : "No dates yet: it's an idea. Add them when you know."}</p>
        <Field label="Cities">
          <input className="text-input" dir="auto" value={cities} onChange={(e) => setCities(e.target.value)} placeholder="Lisbon, Sintra" />
        </Field>
        <Field label="With">
          <input className="text-input" dir="auto" value={who} onChange={(e) => setWho(e.target.value)} placeholder="Optional" />
        </Field>
        {d && t?.start && (
          <label className="check-row"><input type="checkbox" checked={done} onChange={(e) => setDone(e.target.checked)} /> Done: it's in the past</label>
        )}
        {err && <p className="form-error" role="alert">{err}</p>}
        <button className="btn primary" type="submit">{d ? "Save" : "Plan it"}</button>
      </form>
    </Sheet>
  );
}

// ── A place ───────────────────────────────────────────────────

/** Add a place (`day`: where it goes, null = not on a day yet) or edit one (`line` + `key`). */
export function PlaceSheet({ path, line, keyOf, day: startDay, onClose }: { path: string; line?: number; keyOf?: string; day?: number | null; onClose: () => void }) {
  const ix = useIndex();
  const d = ix.docs.get(path);
  const trip = parseTrip(d?.body ?? "");
  const all = [...trip.places, ...trip.days.flatMap((x) => x.places)];
  const p = line != null ? all.find((x) => x.line === line && x.key === keyOf) ?? all.find((x) => x.key === keyOf) : undefined;
  const [name, setName] = useState(p?.name ?? "");
  const [kind, setKind] = useState<PlaceKind>(p?.kind ?? "see");
  const [day, setDay] = useState<string>(p ? (p.day == null ? "" : String(p.day)) : startDay == null ? "" : String(startDay));
  const [time, setTime] = useState(p?.time ?? "");
  const [note, setNote] = useState(p?.note ?? "");
  const [leg, setLeg] = useState(p?.leg?.text ?? "");
  const [err, setErr] = useState("");
  const form = useRef<HTMLFormElement>(null);
  if (!d) return null;
  const start = d.trip?.start;
  const dayOptions = [{ id: "", label: "Not on a day yet" }, ...trip.days.map((x) => ({ id: String(x.n), label: [`Day ${x.n}`, dayDate(start, x.n) ? shortDay(dayDate(start, x.n)!) : "", x.title].filter(Boolean).join(" · ") }))];
  const editing = !!p;

  function save(e: FormEvent) {
    e.preventDefault();
    const n = name.trim();
    if (!n) { setErr("Give it a name."); return; }
    const to = day === "" ? null : Number(day);
    // the kind is the first tag; other tags I wrote stay
    const tags = [kind === "other" && !p?.tags.length ? [] : [kind], ...(p?.tags.slice(1) ?? [])].flat().filter((x, i, a) => a.indexOf(x) === i);
    if (p) saveTripPlace(path, p, { name: n, tags: p.kind === kind ? p.tags : tags, time: time || undefined, note: note.trim() || undefined }, to == null ? p.leg?.text ?? "" : leg, to);
    else if (!addTripPlace(path, { name: n, tags: kind === "other" ? [] : [kind], time: time || undefined, note: note.trim() || undefined }, to, to == null ? "" : leg)) return;
    closeSheet(form.current);
  }

  return (
    <Sheet title={editing ? "Place" : "Add a place"} onClose={onClose}>
      <form ref={form} className="form-grid" onSubmit={save}>
        <Field label="Name">
          <input className="text-input" dir="auto" data-autofocus={!editing || undefined} value={name} onChange={(e) => { setName(e.target.value); setErr(""); }} placeholder="e.g. Belém Tower" />
        </Field>
        {p && <p className="muted small place-geo">{p.lat != null ? `📍 ${p.lat}, ${p.lng}` : "No location yet."}</p>}
        <div className="field">
          <span className="field-label">Kind</span>
          <div className="chips" role="radiogroup" aria-label="Kind">
            {PLACE_KINDS.map((k) => (
              <button key={k.id} type="button" className="chip" role="radio" aria-checked={kind === k.id} aria-pressed={kind === k.id} onClick={() => setKind(k.id)}>{k.icon} {k.label}</button>
            ))}
          </div>
        </div>
        <div className="form-row place-when">
          <Field label="Day">
            <Select<string> label="Day" value={day} onChange={setDay} options={dayOptions} />
          </Field>
          <Field label="Time">
            <input className="text-input" type="time" value={time.split("–")[0]} onChange={(e) => setTime(e.target.value)} disabled={day === ""} />
          </Field>
        </div>
        <Field label="Note">
          <input className="text-input" dir="auto" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Hours, price, why go" />
        </Field>
        {day !== "" && (
          <div className="field">
            <span className="field-label">To the next stop</span>
            <div className="chips mode-chips" role="group" aria-label="How">
              {MODES.filter((m) => LEG_MODES.includes(m.label)).map((m) => (
                <button key={m.icon} type="button" className="chip" aria-label={m.label} title={m.label} aria-pressed={leg.startsWith(m.icon)}
                  onClick={() => setLeg((l) => `${m.icon} ${l.replace(/^\p{Extended_Pictographic}️?\s*/u, "")}`.trimEnd() + " ")}>{m.icon}</button>
              ))}
            </div>
            <input className="text-input" dir="auto" value={leg} onChange={(e) => setLeg(e.target.value)} placeholder="🚋 tram 15E · 25 min · €3" aria-label="How to get to the next stop" />
          </div>
        )}
        {err && <p className="form-error" role="alert">{err}</p>}
        <div className="btn-row">
          <button className="btn primary" type="submit">{editing ? "Save" : "Add"}</button>
          {p && <button type="button" className="btn ghost danger-text" onClick={() => { removeTripPlace(path, p); closeSheet(form.current); }}>Remove</button>}
        </div>
      </form>
    </Sheet>
  );
}

// ── A day's name ──────────────────────────────────────────────

export function TripDaySheet({ path, day, onClose }: { path: string; day: number; onClose: () => void }) {
  const ix = useIndex();
  const d = ix.docs.get(path);
  const it = parseTrip(d?.body ?? "").days.find((x) => x.n === day);
  const [title, setTitle] = useState(it?.title ?? "");
  const form = useRef<HTMLFormElement>(null);
  if (!d || !it) return null;
  const save = (e: FormEvent) => { e.preventDefault(); nameTripDay(path, day, title); closeSheet(form.current); };
  return (
    <Sheet title={`Day ${day}`} onClose={onClose}>
      <form ref={form} className="form-grid" onSubmit={save}>
        <Field label="What the day is" hint="Where you'll be, or what for.">
          <input className="text-input" dir="auto" data-autofocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Belém" />
        </Field>
        <button className="btn primary" type="submit">Save</button>
      </form>
    </Sheet>
  );
}

// ── A booking ─────────────────────────────────────────────────

export function BookingSheet({ path, line, onClose }: { path: string; line?: number; onClose: () => void }) {
  const ix = useIndex();
  const d = ix.docs.get(path);
  const b = line != null ? parseTrip(d?.body ?? "").bookings.find((x) => x.line === line) : undefined;
  const [kind, setKind] = useState<BookingKind>(b?.kind ?? "flight");
  const [what, setWhat] = useState(b?.what ?? b?.place?.name ?? "");
  const [date, setDate] = useState(b?.date ?? d?.trip?.start ?? "");
  const [time, setTime] = useState(b?.time ?? "");
  const [endDate, setEndDate] = useState(b?.endDate ?? "");
  const [endTime, setEndTime] = useState(b?.endTime ?? "");
  const [ref, setRef] = useState(b?.ref ?? "");
  const [price, setPrice] = useState(b?.price ?? "");
  const [url, setUrl] = useState(b?.url ?? "");
  const [note, setNote] = useState(b?.note ?? "");
  const [err, setErr] = useState("");
  const form = useRef<HTMLFormElement>(null);
  if (!d) return null;
  const stay = kind === "stay";

  function save(e: FormEvent) {
    e.preventDefault();
    if (!what.trim()) { setErr(stay ? "Where are you staying?" : "What is it? e.g. TLV → LIS"); return; }
    if (url.trim() && !/^https?:\/\//i.test(url.trim())) { setErr("The link should start with https://"); return; }
    const k = bookingKind(kind);
    const keepPlace = b?.place && b.place.name === what.trim();
    const fields: Omit<Booking, "line"> = {
      kind, icon: b && b.kind === kind ? b.icon : k.icon,
      date: date || undefined, time: date && time ? time : undefined,
      endDate: date && endDate && endDate !== date ? endDate : undefined, endTime: date && endTime ? endTime : undefined,
      what: keepPlace ? b?.what : what.trim(), place: keepPlace ? b?.place : undefined,
      ref: ref.trim() || undefined, price: price.trim() || undefined,
      url: url.trim() || undefined, urlLabel: url.trim() ? (b?.url === url.trim() ? b.urlLabel : "booking") : undefined,
      extra: b?.extra ?? [], note: note.trim() || undefined,
    };
    if (b) editTripBooking(path, b.line, fields); else addTripBooking(path, fields);
    closeSheet(form.current);
  }

  return (
    <Sheet title={b ? "Booking" : "Add a booking"} onClose={onClose}>
      <form ref={form} className="form-grid" onSubmit={save}>
        <div className="chips" role="radiogroup" aria-label="Kind">
          {BOOKING_KINDS.map((k) => <button key={k.id} type="button" className="chip" role="radio" aria-checked={kind === k.id} aria-pressed={kind === k.id} onClick={() => setKind(k.id)}>{k.icon} {k.label}</button>)}
        </div>
        <Field label={stay ? "Where" : "What"}>
          <input className="text-input" dir="auto" data-autofocus={!b || undefined} value={what} onChange={(e) => { setWhat(e.target.value); setErr(""); }}
            placeholder={stay ? "Hotel Lis" : kind === "flight" ? "TLV → LIS · TP 1234" : kind === "ticket" ? "Jerónimos Monastery" : ""} />
        </Field>
        <div className="form-row">
          <Field label={stay ? "Check in" : "Date"}>
            <input className="text-input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Time">
            <input className="text-input" type="time" value={time} onChange={(e) => setTime(e.target.value)} disabled={!date} />
          </Field>
        </div>
        <div className="form-row">
          <Field label={stay ? "Check out" : "Until (optional)"}>
            <input className="text-input" type="date" value={endDate} min={date || undefined} onChange={(e) => setEndDate(e.target.value)} disabled={!date} />
          </Field>
          <Field label={stay ? "Time" : kind === "flight" || kind === "train" || kind === "bus" || kind === "ferry" ? "Arrives" : "Time"}>
            <input className="text-input" type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} disabled={!date} />
          </Field>
        </div>
        <div className="form-row">
          <Field label="Reference">
            <input className="text-input" autoCapitalize="characters" autoCorrect="off" spellCheck={false} value={ref} onChange={(e) => setRef(e.target.value)} placeholder="K7XQ2P" />
          </Field>
          <Field label="Price">
            <input className="text-input" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="€310" />
          </Field>
        </div>
        <Field label="Link">
          <input className="text-input" type="url" inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={url} onChange={(e) => { setUrl(e.target.value); setErr(""); }} placeholder="https://…" />
        </Field>
        <Field label="Note">
          <input className="text-input" dir="auto" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Seat 14C, check-in from 15:00" />
        </Field>
        {(ref.trim() && !d.private) && <p className="muted small">The note isn't locked, so this reference is stored as plain text in the vault. Lock the trip from its ⋯ menu to encrypt it.</p>}
        {err && <p className="form-error" role="alert">{err}</p>}
        <div className="btn-row">
          <button className="btn primary" type="submit">{b ? "Save" : "Add"}</button>
          {b && <button type="button" className="btn ghost danger-text" onClick={() => { removeTripBooking(path, b.line); closeSheet(form.current); }}>Remove</button>}
        </div>
      </form>
    </Sheet>
  );
}
