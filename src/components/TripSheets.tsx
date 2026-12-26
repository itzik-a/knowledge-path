/* The trip sheets (PLAN.md §34): a trip's details (new or edit), a place (add or edit: name, kind, day, time, note,
   the way to the next stop), a day's name, and a booking. */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { centerOf, placeUrl, readMapLink, type LatLng } from "../../shared/geo.ts";
import { cityCenter, placeAt, searchPlaces, type PlaceHit } from "../lib/photon";
import { followMapLink, inMacApp } from "../lib/native";
import {
  addDaysISO, alertsOf, BOOKING_KINDS, bookingKind, dayDate, EVE_AT, isAlertFor, type BookingAlert, hasGeo, MODES, bookingLine, parseTrip, placeKind, PLACE_KINDS, shortDay,
  type Booking, type BookingKind, type PlaceKind,
} from "../../shared/trips.ts";
import { docHref, go } from "../lib/route";
import { splitFrontmatter } from "../../shared/vault.ts";
import { readFile, useIndex } from "../state/store";
import {
  addTripBooking, addTripPlace, createTrip, editTripBooking, nameTripDay, removeTripBooking, removeTripPlace, saveTripPlace,
  lockTrip, setTripDetails, type AlertPick, type TripFields,
} from "../state/trips";
import { confirmAsk } from "../lib/confirm";
import { getPushConfig } from "../lib/push";
import { Field, Select, Sheet, closeSheet } from "./ui";
import { Glyph } from "./LineIcons";

/** The ways offered as buttons for a leg (any other can be typed). */
const LEG_MODES = ["Walk", "Tram", "Bus", "Metro", "Train", "Ferry", "Car"];
const csv = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

// ── The trip ──────────────────────────────────────────────────

export function TripSheet({ path, title: startName, onClose }: { path?: string; title?: string; onClose: () => void }) {
  const ix = useIndex();
  const d = path ? ix.docs.get(path) : undefined;
  const t = d?.trip;
  const [title, setTitle] = useState(d?.title ?? startName ?? "");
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
      <form ref={form} className="form-grid" data-unsaved="save" onSubmit={save}>
        <Field label="Name">
          <input className="text-input" dir="auto" data-autofocus={!d || undefined} data-was={startName ? "" : undefined} value={title} onChange={(e) => { setTitle(e.target.value); setErr(""); }} placeholder="e.g. Lisbon 2027" />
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

/** Add a place (`day`: where it goes, null = not on a day yet) or edit one (`line` + `key`). Its name searches
    OpenStreetMap as you type (Photon); a pasted Google Maps link or coordinates give the name and the location. */
export function PlaceSheet({ path, line, keyOf, day: startDay, at, onClose }: {
  path: string; line?: number; keyOf?: string; day?: number | null;
  /** a pin dropped on the map */
  at?: LatLng; onClose: () => void;
}) {
  const ix = useIndex();
  const d = ix.docs.get(path);
  const trip = parseTrip(d?.body ?? "");
  const all = [...trip.places, ...trip.days.flatMap((x) => x.places)];
  const p = line != null ? all.find((x) => x.line === line && x.key === keyOf) ?? all.find((x) => x.key === keyOf) : undefined;
  const [name, setName] = useState(p?.name ?? "");
  const [kind, setKind] = useState<PlaceKind>(p?.kind ?? "see");
  const [kindSet, setKindSet] = useState(!!p);
  const [geo, setGeo] = useState<LatLng | null>(p && hasGeo(p) ? { lat: p.lat, lng: p.lng } : at ?? null);
  // what the search looks for: the name while adding (until a result is picked), the location field while editing
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState(!!p || !!at);
  const [day, setDay] = useState<string>(p ? (p.day == null ? "" : String(p.day)) : startDay == null ? "" : String(startDay));
  const [time, setTime] = useState(p?.time ?? "");
  const [note, setNote] = useState(p?.note ?? "");
  const [leg, setLeg] = useState(p?.leg?.text ?? "");
  const [err, setErr] = useState("");
  const [hint, setHint] = useState("");
  const [linked, setLinked] = useState(false); // a link filled some of it in: not saved yet
  const form = useRef<HTMLFormElement>(null);
  const near = useTripCenter(all, d?.trip?.cities ?? []);
  // a dropped pin: the nearest named place's name and kind, when the name is still empty
  useEffect(() => {
    if (!at) return;
    let live = true;
    placeAt(at).then((h) => {
      if (!live || !h) return;
      setName((n) => n || h.name);
      if (h.kind !== "other") setKind((k) => (kindSetRef.current ? k : h.kind));
    }, () => { /* name it by hand */ });
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const kindSetRef = useRef(kindSet);
  kindSetRef.current = kindSet;
  if (!d) return null;
  const start = d.trip?.start;
  const dayOptions = [{ id: "", label: "Not on a day yet" }, ...trip.days.map((x) => ({ id: String(x.n), label: [`Day ${x.n}`, dayDate(start, x.n) ? shortDay(dayDate(start, x.n)!) : "", x.title].filter(Boolean).join(" · ") }))];
  const editing = !!p;

  /** A pasted link or coordinates: the place's name (when the field held the link) and where it is. */
  async function readLink(text: string, inName: boolean): Promise<boolean> {
    let r = readMapLink(text);
    if (!r) return false;
    if (r.short) {
      const full = inMacApp() ? await followMapLink(text.trim()).catch(() => null) : null;
      const read = full ? readMapLink(unwrapConsent(full)) : undefined;
      if (!read || read.short) {
        setHint(inMacApp() ? "Couldn't follow that link. Search by name instead." : "A short link (maps.app.goo.gl) can only be read in the Mac app. Search by name, or paste the full link.");
        if (inName) setName("");
        return true;
      }
      r = read;
    }
    if (r.lat != null || inName || !name.trim()) setLinked(true);
    if (r.lat != null && r.lng != null) setGeo({ lat: r.lat, lng: r.lng });
    if (inName || !name.trim()) setName(r.name ?? (inName ? "" : name));
    setPicked(true); setQ(""); setHint(r.lat == null ? "That link has a name but no location: search for it below." : "");
    if (r.lat == null && r.name) { setQ(r.name); setPicked(false); }
    return true;
  }
  const pick = (h: PlaceHit) => {
    setGeo({ lat: h.lat, lng: h.lng });
    if (!editing || !name.trim()) setName(h.name);
    if (!kindSet && h.kind !== "other") setKind(h.kind);
    setPicked(true); setQ(""); setHint(""); setErr("");
  };

  function save(e: FormEvent) {
    e.preventDefault();
    const n = name.trim();
    if (!n) { setErr("Give it a name."); return; }
    const to = day === "" ? null : Number(day);
    // the kind is the first tag; other tags I wrote stay
    const tags = [kind === "other" && !p?.tags.length ? [] : [kind], ...(p?.tags.slice(1) ?? [])].flat().filter((x, i, a) => a.indexOf(x) === i);
    const where = { lat: geo?.lat, lng: geo?.lng };
    if (p) saveTripPlace(path, p, { name: n, tags: p.kind === kind ? p.tags : tags, time: time || undefined, note: note.trim() || undefined, ...where }, to == null ? p.leg?.text ?? "" : leg, to);
    else if (!addTripPlace(path, { name: n, tags: kind === "other" ? [] : [kind], time: time || undefined, note: note.trim() || undefined, ...where }, to, to == null ? "" : leg)) return;
    closeSheet(form.current);
  }

  const searchFor = editing ? q : picked ? "" : name;
  return (
    <Sheet title={editing ? "Place" : "Add a place"} onClose={onClose}>
      <form ref={form} className="form-grid" data-unsaved="save" data-dirty={linked || undefined} onSubmit={save}>
        <Field label="Name" hint={!editing && !picked ? "Type to search, or paste a Google Maps link." : undefined}>
          <input className="text-input" dir="auto" data-autofocus={!editing || undefined} value={name} autoComplete="off" placeholder="e.g. Belém Tower"
            onChange={(e) => { const v = e.target.value; setName(v); setErr(""); setHint(""); if (!editing && picked && !at) { setPicked(false); setGeo(null); } }}
            onPaste={(e) => { const t = e.clipboardData.getData("text"); if (readMapLink(t)) { e.preventDefault(); void readLink(t, true); } }} />
        </Field>
        {!editing && !picked && <PlaceResults q={searchFor} near={near} onPick={pick} />}
        <div className="field" data-value={geo ? `${geo.lat},${geo.lng}` : ""}>
          <span className="field-label">Location</span>
          {geo ? (
            <div className="place-geo">
              <span className="muted small tabnum">📍 {geo.lat.toFixed(5)}, {geo.lng.toFixed(5)}</span>
              <a className="link small" href={placeUrl({ name, ...geo })} target="_blank" rel="noopener">Google Maps</a>
              <button type="button" className="text-btn small" onClick={() => { setGeo(null); setPicked(editing); }}>Remove</button>
            </div>
          ) : <p className="muted small place-geo">{editing ? "None yet: search for it, or paste a Google Maps link." : "None: pick a search result, paste a link, or add it without one."}</p>}
          {editing && (
            <>
              <input className="text-input" dir="auto" value={q} autoComplete="off" placeholder={geo ? "Search to move it" : "Search, or paste a Google Maps link"} aria-label="Search for the place's location"
                onChange={(e) => { setQ(e.target.value); setHint(""); }}
                onPaste={(e) => { const t = e.clipboardData.getData("text"); if (readMapLink(t)) { e.preventDefault(); void readLink(t, false); } }} />
              <PlaceResults q={q} near={near} onPick={pick} />
            </>
          )}
          {hint && <p className="muted small" role="status">{hint}</p>}
        </div>
        <div className="field">
          <span className="field-label">Kind</span>
          <div className="chips" role="radiogroup" aria-label="Kind">
            {PLACE_KINDS.map((k) => (
              <button key={k.id} type="button" className="chip" role="radio" aria-checked={kind === k.id} aria-pressed={kind === k.id} onClick={() => { setKind(k.id); setKindSet(true); }}><Glyph value={k.icon} size={15} /> {k.label}</button>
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
                  onClick={() => setLeg((l) => `${m.icon} ${l.replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, "")}`.trimEnd() + " ")}>{m.icon}</button>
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

/** Google's consent page (in some countries) holds the real link in `continue`. */
const unwrapConsent = (url: string) => {
  try { const u = new URL(url); return u.hostname.startsWith("consent.") ? u.searchParams.get("continue") ?? url : url; } catch { return url; }
};

/** Where to search near: the middle of the trip's places that have a location, else its first city. */
function useTripCenter(places: { lat?: number; lng?: number }[], cities: string[]): LatLng | undefined {
  const pts = places.filter(hasGeo).map((x) => ({ lat: x.lat, lng: x.lng }));
  const mid = centerOf(pts);
  const [city, setCity] = useState<LatLng | undefined>();
  const first = cities[0];
  useEffect(() => {
    if (mid || !first) return;
    let live = true;
    cityCenter(first).then((c) => { if (live) setCity(c); }, () => { /* search without it */ });
    return () => { live = false; };
  }, [first, !!mid]); // eslint-disable-line react-hooks/exhaustive-deps
  return mid ?? city;
}

/** What a search finds, as you type (after a pause); a tap picks one. */
function PlaceResults({ q, near, onPick }: { q: string; near?: LatLng; onPick: (h: PlaceHit) => void }) {
  const [hits, setHits] = useState<PlaceHit[] | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");
  const text = q.trim();
  useEffect(() => {
    if (text.length < 3 || readMapLink(text)) { setHits(null); setState("idle"); return; }
    const ac = new AbortController();
    const t = setTimeout(() => {
      setState("busy");
      searchPlaces(text, near, ac.signal).then((h) => { setHits(h); setState("idle"); }, (e: unknown) => { if ((e as Error).name !== "AbortError") setState("error"); });
    }, 350);
    return () => { clearTimeout(t); ac.abort(); };
  }, [text, near?.lat, near?.lng]); // eslint-disable-line react-hooks/exhaustive-deps
  if (text.length < 3) return null;
  if (state === "error") return <p className="muted small">Search isn't reachable right now (offline?). You can add it by name and find it later.</p>;
  if (!hits) return state === "busy" ? <p className="muted small" role="status">Searching…</p> : null;
  if (!hits.length) return <p className="muted small">Nothing found for “{text}”. Add it by name, or paste a Google Maps link.</p>;
  return (
    <ul className="place-hits" aria-label="Places found">
      {hits.slice(0, 6).map((h) => (
        <li key={h.id}>
          <button type="button" onClick={() => onPick(h)}>
            <span className="stop-kind" aria-hidden="true"><Glyph value={placeKind(h.kind).icon} size={17} /></span>
            <span className="grow" dir="auto"><span className="hit-name">{h.name}</span>{h.sub && <span className="muted small clamp1">{h.sub}</span>}</span>
          </button>
        </li>
      ))}
    </ul>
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
      <form ref={form} className="form-grid" data-unsaved="save" onSubmit={save}>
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
  const [b] = useState(() => (line != null ? parseTrip(d?.body ?? "").bookings.find((x) => x.line === line) : undefined));
  /** Where it is in the note now: another device may have added one above it while this was open. */
  const lineNow = () => {
    if (!b) return undefined;
    const now = parseTrip(splitFrontmatter(readFile(path) ?? "").body).bookings;
    return (now.find((x) => bookingLine(x) === bookingLine(b)) ?? now.find((x) => x.line === b.line && x.kind === b.kind))?.line;
  };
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
  const was = b ? alertsOf(d?.fm ?? {}).find((a) => isAlertFor(a, b)) : undefined;
  const ruleId = (a?: BookingAlert) => (!a ? "" : a.rule === "eve" ? "eve" : a.rule === "at" ? "at" : `${a.rule.hours}h`);
  const [remind, setRemind] = useState(ruleId(was));
  const [remindAt, setRemindAt] = useState(was?.rule === "at" ? was.at : "");
  const [err, setErr] = useState("");
  const form = useRef<HTMLFormElement>(null);
  if (!d) return null;
  const stay = kind === "stay";
  const pickOf = (): AlertPick | undefined => {
    if (remind === ruleId(was) && (remind !== "at" || remindAt === was?.at)) return undefined; // as it was: it follows the booking
    if (!remind) return null;
    if (remind === "at") return { rule: "at", at: remindAt };
    return remind === "eve" ? { rule: "eve" } : { rule: { hours: Number(remind.slice(0, -1)) } };
  };

  function save(e: FormEvent) {
    e.preventDefault();
    if (!what.trim()) { setErr(stay ? "Where are you staying?" : "What is it? e.g. TLV → LIS"); return; }
    if (url.trim() && !/^https?:\/\//i.test(url.trim())) { setErr("The link should start with https://"); return; }
    if (date && remind === "at" && !remindAt) { setErr("When should it remind you?"); return; }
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
    const pick = date ? pickOf() : undefined;
    // the trip's first reference: offer to lock it (references are why a trip is worth locking)
    const firstRef = !!fields.ref && !d!.private && !parseTrip(d!.body).bookings.some((x) => x.ref);
    const at = lineNow();
    if (at != null) editTripBooking(path, at, fields, pick); else addTripBooking(path, fields, pick);
    closeSheet(form.current);
    if (firstRef) {
      void confirmAsk({ title: "Lock this trip?", body: "Booking references are better kept encrypted: locked, the trip's text goes to the vault sealed with your passphrase, and opens in the app on your devices.", ok: "Lock" })
        .then((ok) => { if (ok) lockTrip(path); });
    }
  }

  return (
    <Sheet title={b ? "Booking" : "Add a booking"} onClose={onClose}>
      <form ref={form} className="form-grid" data-unsaved="save" onSubmit={save}>
        <div className="chips" role="radiogroup" aria-label="Kind">
          {BOOKING_KINDS.map((k) => <button key={k.id} type="button" className="chip" role="radio" aria-checked={kind === k.id} aria-pressed={kind === k.id} onClick={() => setKind(k.id)}><Glyph value={k.icon} size={15} /> {k.label}</button>)}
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
        {date && (
          <div className="form-row">
            <Field label="Remind me">
              <Select value={remind} onChange={(v) => { setRemind(v); if (v === "at" && !remindAt) setRemindAt(`${addDaysISO(date, -1)}T${EVE_AT}`); }}
                options={[
                  { id: "", label: "No reminder" },
                  { id: "eve", label: "The evening before" },
                  ...(time ? [{ id: "3h", label: "3 hours before" }, { id: "1h", label: "1 hour before" }] : []),
                  ...(remind && remind !== "eve" && remind !== "at" && !["3h", "1h"].includes(remind) ? [{ id: remind, label: `${remind.slice(0, -1)} hours before` }] : []),
                  { id: "at", label: "At a time…" },
                ]} />
            </Field>
            {remind === "at" && (
              <Field label="When">
                <input className="text-input" type="datetime-local" value={remindAt} onChange={(e) => setRemindAt(e.target.value)} />
              </Field>
            )}
          </div>
        )}
        {date && remind && !getPushConfig() && <p className="muted small">Reminders come by push: turn them on in Vault &amp; settings → Reminders.</p>}
        {(ref.trim() && !d.private) && <p className="muted small">The trip isn't locked, so this reference is stored as plain text in the vault. Lock the trip from its ⋯ menu to encrypt it.</p>}
        {err && <p className="form-error" role="alert">{err}</p>}
        <div className="btn-row">
          <button className="btn primary" type="submit">{b ? "Save" : "Add"}</button>
          {b && <button type="button" className="btn ghost danger-text" onClick={() => { const at = lineNow(); if (at != null) removeTripBooking(path, at); closeSheet(form.current); }}>Remove</button>}
        </div>
      </form>
    </Sheet>
  );
}
