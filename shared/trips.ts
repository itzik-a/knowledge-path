/* Trips (PLAN.md §34): planning a trip. One note per trip in `Trips/`, plain Markdown that reads the same in Obsidian:

     ---
     status: planned            (idea | planned | done; optional: no start date reads as an idea)
     start: 2026-05-02
     end: 2026-05-06
     cities: [Lisbon, Sintra]
     ---
     ## Bookings
     - ✈️ 2026-05-02 06:10 · TLV → LIS · TP 1234 · ref K7XQ2P · €310 · [booking](https://…)
     - 🏠 2026-05-02 → 2026-05-06 · [Hotel Lis](geo:38.7155,-9.1406) · ref 4471-889 — check-in 15:00

     ## Places
     - [ ] [Time Out Market](geo:38.7069,-9.1459) tag:eat · the croquettes

     ## Day 1 · Sat 2 May · Belém
     - [ ] 09:30 [Jerónimos Monastery](geo:38.6979,-9.2068) tag:see · 2 h · €12
       - 🚶 12 min · 900 m
     - [x] [Belém Tower](geo:38.6916,-9.2160) tag:see

     ## Packing
     - [ ] Adapter

   A place is one list line: an optional box (ticked = been there), an optional time, the name (a `geo:` link, which
   Obsidian's Map View plugin reads; any other link or plain text when it has no location yet), Map View's `tag:`
   words (the first known one is its kind), then ` · ` my note. `## Places` holds places not on a day yet; each
   `## Day N` section holds that day's stops in order. An indented line under a stop that starts with a way of getting
   about (🚶 🚋 🚌 …) is the leg from it to the next stop; other indented lines are its notes and move with it.
   A booking is a `## Bookings` line: an icon for its kind, when, then ` · ` parts (what, a place, `ref …`, a price, a
   link, anything else kept), then ` — ` my words. Headings and text the app doesn't know are kept as written.
   No DOM or Node APIs. */

// ── Kinds of place ────────────────────────────────────────────

export type PlaceKind = "see" | "eat" | "drink" | "shop" | "stay" | "do" | "other";
export const PLACE_KINDS: { id: PlaceKind; label: string; icon: string }[] = [
  { id: "see", label: "See", icon: "🏛️" },
  { id: "eat", label: "Eat", icon: "🍽️" },
  { id: "drink", label: "Drink", icon: "☕" },
  { id: "shop", label: "Shop", icon: "🛍️" },
  { id: "do", label: "Do", icon: "🎟️" },
  { id: "stay", label: "Stay", icon: "🏠" },
  { id: "other", label: "Other", icon: "📍" },
];
/** Words read as each kind (Map View's tags are whatever I write). */
const KIND_WORDS: Record<string, PlaceKind> = {
  see: "see", sight: "see", sights: "see", museum: "see", view: "see", church: "see",
  eat: "eat", food: "eat", restaurant: "eat", lunch: "eat", dinner: "eat", breakfast: "eat",
  drink: "drink", cafe: "drink", coffee: "drink", bar: "drink",
  shop: "shop", shopping: "shop", market: "shop",
  do: "do", activity: "do", tour: "do", hike: "do", beach: "do",
  stay: "stay", hotel: "stay", home: "stay", sleep: "stay",
  other: "other",
};
export const kindOfTags = (tags: string[]): PlaceKind => tags.map((t) => KIND_WORDS[t.toLowerCase()]).find(Boolean) ?? "other";
export const placeKind = (id: PlaceKind) => PLACE_KINDS.find((k) => k.id === id)!;

// ── Getting about ─────────────────────────────────────────────

/** The ways of getting about a leg can start with. */
export const MODES: { icon: string; label: string; google: "walking" | "transit" | "driving" | "bicycling" }[] = [
  { icon: "🚶", label: "Walk", google: "walking" },
  { icon: "🚋", label: "Tram", google: "transit" },
  { icon: "🚌", label: "Bus", google: "transit" },
  { icon: "🚇", label: "Metro", google: "transit" },
  { icon: "🚆", label: "Train", google: "transit" },
  { icon: "⛴️", label: "Ferry", google: "transit" },
  { icon: "🚕", label: "Taxi", google: "driving" },
  { icon: "🚗", label: "Car", google: "driving" },
  { icon: "🚲", label: "Bike", google: "bicycling" },
  { icon: "🛵", label: "Scooter", google: "driving" },
  { icon: "🚠", label: "Cable car", google: "transit" },
  { icon: "✈️", label: "Flight", google: "transit" },
];
const plain = (s: string) => s.replace(/️/g, "");
export const modeOf = (text: string) => MODES.find((m) => plain(text).trimStart().startsWith(plain(m.icon)));

export interface Leg {
  line: number;
  text: string;
  mode?: (typeof MODES)[number];
  /** minutes, when the leg says ("25 min", "1 h 10 min") */
  minutes?: number;
}

export function minutesIn(text: string): number | undefined {
  const h = /(\d+(?:[.,]\d+)?)\s*(?:h|hr|hrs|hours?)\b/i.exec(text);
  const m = /(\d+)\s*(?:m|min|mins|minutes?)\b/i.exec(text);
  if (!h && !m) return undefined;
  return Math.round((h ? Number(h[1].replace(",", ".")) * 60 : 0) + (m ? Number(m[1]) : 0));
}

// ── Places ────────────────────────────────────────────────────

export interface Place {
  /** its line in the body (0-based) */
  line: number;
  /** the day it's on (its number as the note has it), or null: not on a day yet */
  day: number | null;
  name: string;
  lat?: number;
  lng?: number;
  /** a link that isn't `geo:` (a Google Maps link, a website) */
  url?: string;
  /** written as a [[wiki link]] */
  wiki?: boolean;
  /** "09:30", or "09:30–11:00" */
  time?: string;
  tags: string[];
  kind: PlaceKind;
  note?: string;
  done: boolean;
  /** has a box at all (a line written without one gets one when ticked) */
  box: boolean;
  /** the leg from here to the next stop */
  leg?: Leg;
  /** its other indented lines */
  sub: { line: number; text: string }[];
  /** what finds it again after other edits: its name, lowercased */
  key: string;
}

export const placeKey = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();
export const hasGeo = (p: { lat?: number; lng?: number }): p is { lat: number; lng: number } => p.lat != null && p.lng != null && Number.isFinite(p.lat) && Number.isFinite(p.lng);

const MD_LINK = /^\[((?:[^\]\\]|\\.)*)\]\(([^)\s]+)\)/;
const WIKI = /^\[\[([^\]]+)\]\]/;
const GEO = /^geo:\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/i;
const TIME = /^(\d{1,2}:\d{2}(?:\s*[–-]\s*\d{1,2}:\d{2})?)\s+/;
const TAG = /^\s*tag:([^\s·]+)/;
const ITEM = /^([ \t]*)[-*+]\s+(?:\[([ xX])\]\s+)?(.*)$/;
const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const FENCE = /^\s*(`{3,}|~{3,})([^]*)/;
const SEP = " · ";
const NOTE_SEP = " — ";

/** A place's line (what follows `- [ ] `) read; undefined when empty. */
export function parsePlaceText(text: string): Omit<Place, "line" | "day" | "done" | "box" | "sub" | "leg"> | undefined {
  let rest = text.trim();
  if (!rest) return undefined;
  let time: string | undefined;
  const t = TIME.exec(rest);
  if (t) { time = t[1].replace(/\s*[–-]\s*/, "–"); rest = rest.slice(t[0].length); }
  let name: string, lat: number | undefined, lng: number | undefined, url: string | undefined, wiki = false;
  const md = MD_LINK.exec(rest), wk = WIKI.exec(rest);
  if (md) {
    name = md[1].replace(/\\(.)/g, "$1");
    const g = GEO.exec(md[2]);
    if (g) { lat = Number(g[1]); lng = Number(g[2]); } else url = md[2];
    rest = rest.slice(md[0].length);
  } else if (wk) {
    name = wk[1].split("|").pop()!.trim();
    wiki = true;
    rest = rest.slice(wk[0].length);
  } else {
    // plain text runs to the first tag, part or note
    const cuts = [rest.search(/\s+tag:/), rest.indexOf(SEP), rest.indexOf(NOTE_SEP)].filter((i) => i >= 0);
    const at = cuts.length ? Math.min(...cuts) : rest.length;
    name = rest.slice(0, at).trim();
    rest = rest.slice(at);
  }
  const tags: string[] = [];
  for (let m = TAG.exec(rest); m; m = TAG.exec(rest)) { tags.push(m[1]); rest = rest.slice(m[0].length); }
  const note = rest.trim().replace(/^(?:·|—|-)\s*/, "").trim() || undefined;
  return { name, lat, lng, url, wiki: wiki || undefined, time, tags, kind: kindOfTags(tags), note, key: placeKey(name) };
}

const round = (n: number) => Math.round(n * 1e5) / 1e5;
const esc = (s: string) => s.replace(/([[\]\\])/g, "\\$1");

export type PlaceFields = Pick<Place, "name" | "lat" | "lng" | "url" | "wiki" | "time" | "tags" | "note" | "done">;

/** The list line for a place (with its `- [ ] `). */
export function placeLine(p: PlaceFields): string {
  const name = p.name.trim() || "Untitled";
  const head = hasGeo(p) ? `[${esc(name)}](geo:${round(p.lat)},${round(p.lng)})`
    : p.url ? `[${esc(name)}](${p.url})` : p.wiki ? `[[${name}]]` : name;
  const tags = p.tags.map((t) => ` tag:${t}`).join("");
  return `- [${p.done ? "x" : " "}] ${p.time ? p.time + " " : ""}${head}${tags}${p.note?.trim() ? SEP + p.note.trim() : ""}`;
}

// ── Bookings ──────────────────────────────────────────────────

export type BookingKind = "flight" | "train" | "bus" | "ferry" | "car" | "stay" | "ticket" | "table" | "other";
export const BOOKING_KINDS: { id: BookingKind; label: string; icon: string }[] = [
  { id: "flight", label: "Flight", icon: "✈️" },
  { id: "train", label: "Train", icon: "🚆" },
  { id: "bus", label: "Bus", icon: "🚌" },
  { id: "ferry", label: "Ferry", icon: "⛴️" },
  { id: "car", label: "Car", icon: "🚗" },
  { id: "stay", label: "Stay", icon: "🏠" },
  { id: "ticket", label: "Ticket", icon: "🎟️" },
  { id: "table", label: "Table", icon: "🍽️" },
  { id: "other", label: "Other", icon: "📌" },
];
const BOOKING_ICONS: Record<string, BookingKind> = {
  "✈": "flight", "🛫": "flight", "🛬": "flight", "🚆": "train", "🚄": "train", "🚂": "train", "🚌": "bus", "⛴": "ferry", "🚢": "ferry",
  "🚗": "car", "🚙": "car", "🏠": "stay", "🏨": "stay", "🛏": "stay", "🎟": "ticket", "🎫": "ticket", "🍽": "table", "📌": "other",
};
export const bookingKind = (id: BookingKind) => BOOKING_KINDS.find((k) => k.id === id)!;
/** The kind a booking's icon stands for. */
export const kindOfIcon = (icon: string): BookingKind => BOOKING_ICONS[plain(icon)] ?? "other";

export interface Booking {
  line: number;
  kind: BookingKind;
  /** the icon as written */
  icon: string;
  /** YYYY-MM-DD */
  date?: string;
  time?: string;
  /** a stay's last day, or an arrival */
  endDate?: string;
  endTime?: string;
  /** what it is: "TLV → LIS", "Jerónimos Monastery tickets" */
  what?: string;
  /** a stay's (or a table's) place */
  place?: { name: string; lat?: number; lng?: number; url?: string };
  ref?: string;
  price?: string;
  /** a link to the booking */
  url?: string;
  urlLabel?: string;
  /** parts the app doesn't know, kept in order */
  extra: string[];
  note?: string;
}

const ICON = /^(\p{Extended_Pictographic}️?)\s*/u;
const WHEN = /^(\d{4}-\d{2}-\d{2})(?:\s+(\d{1,2}:\d{2}))?(?:\s*(?:→|->|–)\s*(?:(\d{4}-\d{2}-\d{2})\s*)?(\d{1,2}:\d{2})?)?/;
const PRICE = /^(?:[€$£₪¥]\s?\d[\d.,]*|\d[\d.,]*\s?(?:€|\$|£|₪|¥|EUR|USD|GBP|ILS|NIS|CHF|JPY)\b)$/i;
const REF = /^(?:ref|conf(?:irmation)?|booking ref|pnr)[:\s#]+(.+)$/i;

export function parseBookingText(text: string): Omit<Booking, "line"> | undefined {
  let rest = text.trim();
  if (!rest) return undefined;
  const ic = ICON.exec(rest);
  const icon = ic ? ic[1] : "📌";
  if (ic) rest = rest.slice(ic[0].length);
  const b: Omit<Booking, "line"> = { kind: BOOKING_ICONS[plain(icon)] ?? "other", icon, extra: [] };
  const n = rest.indexOf(NOTE_SEP);
  if (n >= 0) { b.note = rest.slice(n + NOTE_SEP.length).trim() || undefined; rest = rest.slice(0, n); }
  const w = WHEN.exec(rest);
  if (w) {
    b.date = w[1]; b.time = w[2]; b.endDate = w[3]; b.endTime = w[4];
    rest = rest.slice(w[0].length);
  }
  for (const raw of rest.split("·")) {
    const p = raw.trim();
    if (!p) continue;
    let m: RegExpExecArray | null;
    if ((m = REF.exec(p))) b.ref = m[1].trim();
    else if (PRICE.test(p)) b.price = p;
    else if ((m = MD_LINK.exec(p)) && m[0].length === p.length) {
      const g = GEO.exec(m[2]);
      const label = m[1].replace(/\\(.)/g, "$1");
      if (g) b.place = { name: label, lat: Number(g[1]), lng: Number(g[2]) };
      else if (!b.url && /^https?:/i.test(m[2])) { b.url = m[2]; b.urlLabel = label; }
      else b.extra.push(p);
    } else if (/^https?:\/\/\S+$/i.test(p) && !b.url) b.url = p;
    else if (b.what == null && !b.place) b.what = p;
    else b.extra.push(p);
  }
  return b;
}

export type BookingFields = Omit<Booking, "line">;

export function bookingLine(b: BookingFields): string {
  const when = b.date ? [b.date + (b.time ? " " + b.time : ""), b.endDate || b.endTime ? `→ ${[b.endDate, b.endTime].filter(Boolean).join(" ")}` : ""].filter(Boolean).join(" ") : "";
  const parts = [
    when,
    b.what?.trim(),
    b.place ? (hasGeo(b.place) ? `[${esc(b.place.name)}](geo:${round(b.place.lat)},${round(b.place.lng)})` : b.place.url ? `[${esc(b.place.name)}](${b.place.url})` : b.place.name) : "",
    ...b.extra,
    b.ref ? `ref ${b.ref.trim()}` : "",
    b.price?.trim(),
    b.url ? (b.urlLabel ? `[${esc(b.urlLabel)}](${b.url})` : b.url) : "",
  ].filter((x): x is string => !!x);
  return `- ${b.icon || bookingKind(b.kind).icon} ${parts.join(SEP)}${b.note?.trim() ? NOTE_SEP + b.note.trim() : ""}`.replace(/ +$/, "");
}

/** When it starts, as a sortable string ("" when it has no date; no time sorts after the day's timed ones). */
export const bookingAt = (b: Pick<Booking, "date" | "time">) => (b.date ? `${b.date}T${(b.time ?? "24:00").padStart(5, "0")}` : "");

// ── The note ──────────────────────────────────────────────────

export type SectionKind = "bookings" | "places" | "day" | "packing" | "other";
export function sectionKind(heading: string): SectionKind {
  const h = heading.trim().toLowerCase();
  if (/^day\s+\d+\b/.test(h) || /^\d{4}-\d{2}-\d{2}\b/.test(h)) return "day";
  if (/^(places|places to (see|go|visit)|to see|wishlist|ideas|unplanned|not planned yet)$/.test(h)) return "places";
  if (/^(bookings?|reservations?|getting there|stays?|flights?|tickets)$/.test(h)) return "bookings";
  if (/^(packing( list)?|to pack|pack)$/.test(h)) return "packing";
  return "other";
}

export interface Day {
  /** its heading's line */
  line: number;
  /** its number as written ("Day 3"), else its place among the days */
  n: number;
  /** what the heading says beyond the number and the date ("Belém") */
  title: string;
  places: Place[];
  /** the section's other lines (my writing), trimmed */
  text: string;
}

export interface PackItem { line: number; text: string; done: boolean }

export interface Trip {
  /** places not on a day yet */
  places: Place[];
  days: Day[];
  bookings: Booking[];
  packing: PackItem[];
  /** text before the first heading */
  intro: string;
  /** whether the note has each section */
  has: Record<"bookings" | "places" | "packing", boolean>;
}

interface Section { kind: SectionKind; line: number; end: number; heading: string }

interface Fence { line: number; mark: string; rest: string }
const opens = (f: Fence) => !(f.mark[0] === "`" && f.rest.includes("`")); // ```x``` on one line is inline code
const closes = (f: Fence, open: Fence) => f.mark[0] === open.mark[0] && f.mark.length >= open.mark.length && !f.rest.trim();

/** The code blocks (from a fence to the one that closes it) and the fences nothing closes. */
function fencesOf(lines: string[]): { blocks: { from: number; to: number }[]; stray: Fence[] } {
  const all = lines.flatMap((l, line) => { const m = FENCE.exec(l); return m ? [{ line, mark: m[1], rest: m[2] }] : []; });
  const blocks: { from: number; to: number }[] = [], stray: Fence[] = [];
  for (let i = 0; i < all.length; i++) {
    if (!opens(all[i])) continue;
    const end = all.findIndex((f, k) => k > i && closes(f, all[i]));
    if (end < 0) { stray.push(all[i]); continue; }
    blocks.push({ from: all[i].line, to: all[end].line });
    i = end;
  }
  return { blocks, stray };
}

/** Which lines are code. A fence that's never closed hides nothing: taken as code to the end of the note, it would
    hide the rest of the trip, and whatever is added after it. */
function codeLines(lines: string[]): boolean[] {
  const code = lines.map(() => false);
  for (const b of fencesOf(lines).blocks) code.fill(true, b.from, b.to + 1);
  return code;
}

/** The `##` sections (a `#` heading ends one; deeper headings stay inside), code skipped. */
function sectionsOf(lines: string[], code = codeLines(lines)): Section[] {
  const out: Section[] = [];
  lines.forEach((l, i) => {
    if (code[i]) return;
    const h = HEADING.exec(l);
    if (!h || h[1].length > 2) return;
    if (out.length) out[out.length - 1].end = i;
    out.push({ kind: h[1].length === 2 ? sectionKind(h[2]) : "other", line: i, end: lines.length, heading: h[2] });
  });
  return out;
}

const DAY_NO = /^day\s+(\d+)/i;
const DATE_PART = /^(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+)?\d{1,2}\s+[a-z]{3,9}(?:\s+\d{4})?$|^\d{4}-\d{2}-\d{2}$/i;

/** A day heading's own title: the parts that aren't its number or a date. */
export function dayTitle(heading: string): string {
  return heading.split("·").map((p) => p.trim()).filter((p, i) => p && !(i === 0 && DAY_NO.test(p)) && !DATE_PART.test(p)).join(" · ");
}

export function parseTrip(body: string): Trip {
  const lines = body.split("\n");
  const code = codeLines(lines);
  const secs = sectionsOf(lines, code);
  const trip: Trip = { places: [], days: [], bookings: [], packing: [], intro: "", has: { bookings: false, places: false, packing: false } };
  trip.intro = lines.slice(0, secs[0]?.line ?? lines.length).join("\n").trim();
  let dayNo = 0;
  for (const s of secs) {
    if (s.kind === "other") continue;
    if (s.kind !== "day") trip.has[s.kind] = true;
    let day: Day | undefined;
    if (s.kind === "day") {
      dayNo++;
      const m = DAY_NO.exec(s.heading);
      day = { line: s.line, n: m ? Number(m[1]) : dayNo, title: dayTitle(s.heading), places: [], text: "" };
      trip.days.push(day);
    }
    const text: string[] = [];
    let last: Place | undefined;
    for (let i = s.line + 1; i < s.end; i++) {
      const l = lines[i];
      const it = code[i] ? null : ITEM.exec(l);
      if (!it) { if (l.trim()) last = undefined; text.push(l); continue; }
      const indented = it[1].length > 0;
      if (s.kind === "places" || s.kind === "day") {
        if (indented && last) {
          const sub = it[3].trim();
          if (!last.leg && modeOf(sub)) last.leg = { line: i, text: sub, mode: modeOf(sub), minutes: minutesIn(sub) };
          else last.sub.push({ line: i, text: sub });
          continue;
        }
        if (indented) { text.push(l); continue; }
        const p = parsePlaceText(it[3]);
        if (!p) { text.push(l); continue; }
        last = { ...p, line: i, day: day ? day.n : null, done: /x/i.test(it[2] ?? ""), box: it[2] != null, sub: [] };
        (day ? day.places : trip.places).push(last);
      } else if (s.kind === "bookings") {
        if (indented) { text.push(l); continue; }
        const b = parseBookingText(it[3]);
        if (b) trip.bookings.push({ ...b, line: i });
      } else if (s.kind === "packing") {
        if (it[3].trim()) trip.packing.push({ line: i, text: it[3].trim(), done: /x/i.test(it[2] ?? "") });
      }
    }
    if (day) day.text = text.join("\n").trim();
  }
  return trip;
}

/** A new trip's body. */
export const NEW_TRIP_BODY = "## Bookings\n\n## Places\n\n## Packing\n";

// ── Changing the note ─────────────────────────────────────────

/** The place at `line`, if it's still the one with `key` (a list changed since, on another device or as text, is
    never edited in the wrong place). */
export function placeAt(body: string, line: number, key?: string): Place | undefined {
  const t = parseTrip(body);
  const p = [...t.places, ...t.days.flatMap((d) => d.places)].find((x) => x.line === line);
  return p && (!key || p.key === key) ? p : undefined;
}

/** The lines a place takes: its own and the indented ones under it. */
const blockOf = (p: Place) => {
  const last = Math.max(p.line, p.leg?.line ?? -1, ...p.sub.map((s) => s.line));
  return { from: p.line, to: last + 1 };
};

/** Insert `text` lines at the end of section `s` (after its last line with text), keeping a blank line before the next heading. */
function appendTo(lines: string[], s: Section, text: string[]): string[] {
  let at = s.end;
  while (at > s.line + 1 && !lines[at - 1].trim()) at--;
  const out = [...lines.slice(0, at), ...text, ...lines.slice(at)];
  // a blank line between the list and the next heading
  const next = at + text.length;
  if (next < out.length && HEADING.test(out[next])) out.splice(next, 0, "");
  return out;
}

/** Make a section that's missing, in the app's order (Bookings, Places, the days, Packing, then anything else). */
function ensureSection(lines: string[], kind: "bookings" | "places" | "packing", heading: string): { lines: string[]; s: Section } {
  const secs = sectionsOf(lines);
  const have = secs.find((s) => s.kind === kind);
  if (have) return { lines, s: have };
  const order: SectionKind[] = ["bookings", "places", "day", "packing"];
  const after = secs.filter((s) => order.indexOf(s.kind) >= 0 && order.indexOf(s.kind) > order.indexOf(kind));
  const before = after[0];
  let at = before ? before.line : lines.length;
  if (!before) while (at > 0 && !lines[at - 1].trim()) at--;
  const pre = at > 0 && lines[at - 1].trim() ? [""] : [];
  // at the end, the blank lines that were there go: the new section ends the note with one newline
  const out = [...lines.slice(0, at), ...pre, `## ${heading}`, "", ...(before ? lines.slice(at) : [])];
  const line = at + pre.length;
  return { lines: out, s: { kind, line, end: before ? line + 2 : out.length, heading } };
}

const daySection = (lines: string[], n: number) => {
  let i = 0;
  return sectionsOf(lines).filter((s) => s.kind === "day").find((s) => { i++; const m = DAY_NO.exec(s.heading); return (m ? Number(m[1]) : i) === n; });
};

/** Put place lines into Places (`day` null) or a day, at `index` among its places (default: the end). */
function insertPlace(lines: string[], day: number | null, block: string[], index?: number): string[] {
  let s: Section | undefined;
  if (day == null) { const r = ensureSection(lines, "places", "Places"); lines = r.lines; s = r.s; }
  else { s = daySection(lines, day); if (!s) { lines = addDayLines(lines); s = sectionsOf(lines).filter((x) => x.kind === "day").pop()!; } }
  const t = parseTrip(lines.join("\n"));
  const here = day == null ? t.places : t.days.find((d) => d.line === s!.line)?.places ?? [];
  if (index != null && index < here.length) {
    const at = here[Math.max(0, index)].line;
    return [...lines.slice(0, at), ...block, ...lines.slice(at)];
  }
  if (here.length) {
    const end = blockOf(here[here.length - 1]).to;
    return [...lines.slice(0, end), ...block, ...lines.slice(end)];
  }
  return appendTo(lines, s, block);
}

export type NewPlace = Omit<PlaceFields, "done" | "tags"> & { tags?: string[]; done?: boolean };

/** Add a place, to Places or a day. Returns the body unchanged when that day already has a place by that name. */
export function addPlace(body: string, p: NewPlace, day: number | null = null): string {
  const t = parseTrip(body);
  const here = day == null ? t.places : t.days.find((d) => d.n === day)?.places ?? [];
  if (here.some((x) => x.key === placeKey(p.name))) return body;
  return insertPlace(body.split("\n"), day, [placeLine({ tags: [], done: false, ...p })]).join("\n");
}

export type PlacePatch = Partial<PlaceFields>;

export function updatePlace(body: string, line: number, patch: PlacePatch, key?: string): string {
  const p = placeAt(body, line, key);
  if (!p) return body;
  const n = { ...p, ...patch };
  for (const k of Object.keys(patch) as (keyof PlacePatch)[]) if (patch[k] === undefined) delete n[k];
  if ("tags" in patch) n.tags = patch.tags ?? [];
  const lines = body.split("\n");
  const indent = /^[ \t]*/.exec(lines[line])![0];
  lines[line] = indent + placeLine(n);
  return lines.join("\n");
}

export function removePlace(body: string, line: number, key?: string): string {
  const p = placeAt(body, line, key);
  if (!p) return body;
  const lines = body.split("\n");
  const b = blockOf(p);
  lines.splice(b.from, b.to - b.from);
  return lines.join("\n");
}

/** Move a place (with its leg and notes) to Places (`day` null) or a day, at `index` among the places there. */
export function movePlace(body: string, line: number, day: number | null, index?: number, key?: string): string {
  const p = placeAt(body, line, key);
  if (!p) return body;
  const lines = body.split("\n");
  const b = blockOf(p);
  const block = lines.splice(b.from, b.to - b.from);
  // within the same list, the index counts the places without this one
  return insertPlace(lines, day, block, index).join("\n");
}

/** Set (or with "" remove) the leg from a stop to the next. */
export function setLeg(body: string, line: number, text: string, key?: string): string {
  const p = placeAt(body, line, key);
  if (!p) return body;
  const lines = body.split("\n");
  const indent = /^[ \t]*/.exec(lines[line])![0] + "  ";
  if (p.leg) {
    if (text.trim()) lines[p.leg.line] = `${indent}- ${text.trim()}`;
    else lines.splice(p.leg.line, 1);
  } else if (text.trim()) lines.splice(p.line + 1, 0, `${indent}- ${text.trim()}`);
  return lines.join("\n");
}

/** Put a day's stops in a new order (`keys`: every stop's key, in the order wanted); each keeps its leg and notes, and
    the day's other lines stay where they are. Unchanged when the day's stops aren't exactly those. */
export function reorderDay(body: string, n: number, keys: string[]): string {
  const day = parseTrip(body).days.find((d) => d.n === n);
  if (!day || day.places.length !== keys.length) return body;
  const byKey = new Map(day.places.map((p) => [p.key, p]));
  if (byKey.size !== keys.length || keys.some((k) => !byKey.has(k))) return body;
  const lines = body.split("\n");
  const blocks = day.places.map(blockOf);
  const out = lines.slice(0, blocks[0].from);
  keys.forEach((k, i) => {
    const b = blockOf(byKey.get(k)!);
    out.push(...lines.slice(b.from, b.to));
    out.push(...lines.slice(blocks[i].to, i + 1 < blocks.length ? blocks[i + 1].from : blocks[i].to));
  });
  out.push(...lines.slice(blocks[blocks.length - 1].to));
  return out.join("\n");
}

/** Where I sleep the night of `date` (a stay booking with a location), else the trip's only located stay. */
export function stayOn(t: Trip, date?: string): { name: string; lat: number; lng: number } | undefined {
  const stays = t.bookings.filter((b) => b.kind === "stay" && b.place && hasGeo(b.place));
  const on = date && stays.find((b) => b.date && b.date <= date && (b.endDate ? date < b.endDate : date === b.date));
  const b = on || (stays.length === 1 ? stays[0] : undefined);
  if (b) return { name: b.place!.name, lat: b.place!.lat!, lng: b.place!.lng! };
  const own = [...t.places, ...t.days.flatMap((d) => d.places)].filter((p) => p.kind === "stay" && hasGeo(p));
  return own.length === 1 ? { name: own[0].name, lat: own[0].lat!, lng: own[0].lng! } : undefined;
}

// ── Days ──────────────────────────────────────────────────────

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const parseISO = (d: string) => { const [y, m, x] = d.split("-").map(Number); return new Date(y, m - 1, x); };
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const addDaysISO = (d: string, n: number) => { const x = parseISO(d); x.setDate(x.getDate() + n); return iso(x); };
export const daysBetween = (a: string, b: string) => Math.round((parseISO(b).getTime() - parseISO(a).getTime()) / 86_400_000);
/** "Sat 2 May" */
export const shortDay = (d: string) => { const x = parseISO(d); return `${WEEKDAYS[x.getDay()]} ${x.getDate()} ${MONTHS[x.getMonth()]}`; };
/** Day n's date, from the trip's first day. */
export const dayDate = (start: string | undefined, n: number) => (start ? addDaysISO(start, n - 1) : undefined);

export const dayHeading = (n: number, date?: string, title?: string) => ["Day " + n, date ? shortDay(date) : "", title?.trim() ?? ""].filter(Boolean).join(SEP);

function addDayLines(lines: string[], start?: string, title?: string): string[] {
  const secs = sectionsOf(lines);
  const days = secs.filter((s) => s.kind === "day");
  const n = days.length + 1;
  const heading = `## ${dayHeading(n, dayDate(start, n), title)}`;
  // after the last day, else after Places, else before Packing, else at the end
  const after = days[days.length - 1] ?? secs.find((s) => s.kind === "places") ?? secs.find((s) => s.kind === "bookings");
  let at = after ? after.end : secs.find((s) => s.kind === "packing")?.line ?? lines.length;
  if (after || at === lines.length) while (at > 0 && !lines[at - 1].trim()) at--;
  const gap = at < lines.length && !lines[at].trim() ? [] : [""];
  return [...lines.slice(0, at), ...(at > 0 && lines[at - 1].trim() ? [""] : []), heading, ...gap, ...lines.slice(at)];
}

/** Add a day after the last one (its date from the trip's start). */
export const addDay = (body: string, start?: string, title?: string) => addDayLines(body.split("\n"), start, title).join("\n");

/** Number the days 1, 2, 3… in the order they're written, each heading with its date from `start` and its own title. */
export function renumberDays(body: string, start?: string): string {
  const lines = body.split("\n");
  let n = 0;
  for (const s of sectionsOf(lines)) {
    if (s.kind !== "day") continue;
    n++;
    lines[s.line] = `## ${dayHeading(n, dayDate(start, n), dayTitle(s.heading))}`;
  }
  return lines.join("\n");
}

export function setDayTitle(body: string, n: number, title: string, start?: string): string {
  const lines = body.split("\n");
  const s = daySection(lines, n);
  if (!s) return body;
  const m = DAY_NO.exec(s.heading);
  lines[s.line] = `## ${dayHeading(m ? Number(m[1]) : n, dayDate(start, n), title)}`;
  return lines.join("\n");
}

/** Remove a day: what was on it (places and my writing) goes back to Places; the days after it move up one. */
export function removeDay(body: string, n: number, start?: string): string {
  let lines = body.split("\n");
  const s = daySection(lines, n);
  if (!s) return body;
  const inside = lines.slice(s.line + 1, s.end);
  while (inside.length && !inside[inside.length - 1].trim()) inside.pop();
  while (inside.length && !inside[0].trim()) inside.shift();
  lines.splice(s.line, s.end - s.line);
  // a fence never closed is closed at once: moved up, it could pair with a later block's and hide the days between
  for (const f of fencesOf(inside).stray.reverse()) inside.splice(f.line + 1, 0, f.mark);
  if (inside.length) {
    const r = ensureSection(lines, "places", "Places");
    lines = appendTo(r.lines, r.s, inside);
  }
  return renumberDays(lines.join("\n"), start);
}

/** Make the days match the trip's length (from start to end): add the missing ones; never removes a day. */
export function fillDays(body: string, start?: string, end?: string): string {
  if (!start || !end) return body;
  const want = daysBetween(start, end) + 1;
  let out = renumberDays(body, start);
  for (let have = parseTrip(out).days.length; have < want && have < 60; have++) out = addDay(out, start);
  return out;
}

// ── Packing ───────────────────────────────────────────────────

export function addPacking(body: string, items: string[]): string {
  const have = new Set(parseTrip(body).packing.map((p) => p.text.toLowerCase()));
  const add = items.map((x) => x.trim()).filter((x) => x && !have.has(x.toLowerCase()));
  if (!add.length) return body;
  const r = ensureSection(body.split("\n"), "packing", "Packing");
  return appendTo(r.lines, r.s, add.map((x) => `- [ ] ${x}`)).join("\n");
}

export function setPacked(body: string, line: number, done: boolean): string {
  const lines = body.split("\n");
  const m = ITEM.exec(lines[line] ?? "");
  if (!m) return body;
  lines[line] = `${m[1]}- [${done ? "x" : " "}] ${m[3]}`;
  return lines.join("\n");
}

export function removeLine(body: string, line: number, withNotes = false): string {
  const lines = body.split("\n");
  if (line < 0 || line >= lines.length) return body;
  lines.splice(line, 1 + (withNotes ? under(lines, line) : 0));
  return lines.join("\n");
}

// ── Bookings in the note ──────────────────────────────────────

/** The lines indented under a line of a list: its own notes, moved and removed with it. */
function under(lines: string[], line: number): number {
  let n = 0;
  while (line + 1 + n < lines.length && /^\s+\S/.test(lines[line + 1 + n])) n++;
  return n;
}

export function addBooking(body: string, b: BookingFields, notes: string[] = []): string {
  const r = ensureSection(body.split("\n"), "bookings", "Bookings");
  const t = parseTrip(r.lines.join("\n"));
  const line = bookingLine(b);
  // in time order among those with a date
  const after = t.bookings.find((x) => bookingAt(x) && bookingAt(b) && bookingAt(x) > bookingAt(b));
  if (after) { const out = [...r.lines]; out.splice(after.line, 0, line, ...notes); return out.join("\n"); }
  return appendTo(r.lines, r.s, [line, ...notes]).join("\n");
}

export function updateBooking(body: string, line: number, b: BookingFields): string {
  const t = parseTrip(body);
  if (!t.bookings.some((x) => x.line === line)) return body;
  const lines = body.split("\n");
  const [, ...notes] = lines.splice(line, 1 + under(lines, line));
  return addBooking(lines.join("\n"), b, notes);
}

export function removeBooking(body: string, line: number): string {
  return parseTrip(body).bookings.some((x) => x.line === line) ? removeLine(body, line, true) : body;
}

// ── Booking reminders (frontmatter) ───────────────────────────

/* A booking's reminder lives in the trip's frontmatter, `alerts:`, one line each:
     - 2026-05-01 18:00 eve ✈️ 2026-05-02 06:10
   when it rings, the rule it came from (`eve` the evening before, `3h` hours before, none: a time I chose), then the
   booking it's for: its icon and when it starts. Frontmatter stays readable in a locked trip, so every device works
   out the same reminders (the push sync needs that), and nothing in it says more than the kind of booking and when. */

export type AlertRule = "eve" | { hours: number } | "at";
export interface BookingAlert { at: string; rule: AlertRule; icon: string; start: string }

/** The evening before rings at this time. */
export const EVE_AT = "18:00";
const ALERT = /^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}:\d{2})\s+(?:(eve|\d{1,2}h)\s+)?(\p{Extended_Pictographic}️?)\s*(\d{4}-\d{2}-\d{2})(?:[T ](\d{1,2}:\d{2}))?\s*$/u;
const pad5 = (t: string) => t.padStart(5, "0");

export function alertsOf(fm: Record<string, unknown>): BookingAlert[] {
  const v = fm.alerts;
  const items = Array.isArray(v) ? v : typeof v === "string" ? [v] : [];
  const out: BookingAlert[] = [];
  for (const x of items) {
    const m = ALERT.exec(String(x ?? "").trim());
    if (!m) continue;
    const rule: AlertRule = m[3] === "eve" ? "eve" : m[3] ? { hours: Number(m[3].slice(0, -1)) } : "at";
    out.push({ at: `${m[1]}T${pad5(m[2])}`, rule, icon: m[4], start: m[6] ? `${m[5]} ${pad5(m[6])}` : m[5] });
  }
  return out;
}

export const alertLine = (a: BookingAlert) =>
  `${a.at.replace("T", " ")} ${a.rule === "eve" ? "eve " : a.rule === "at" ? "" : `${a.rule.hours}h `}${a.icon} ${a.start}`;

/** What finds a booking's reminders again: its icon and when it starts. */
export const alertStart = (b: Pick<Booking, "date" | "time">) => (b.date ? (b.time ? `${b.date} ${pad5(b.time)}` : b.date) : "");
export const isAlertFor = (a: BookingAlert, b: Pick<Booking, "icon" | "date" | "time">) => !!b.date && plain(a.icon) === plain(b.icon) && a.start === alertStart(b);

const stampAt = (d: Date) => `${iso(d)}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

/** A reminder for a booking by a rule (`at`: the time chosen, "YYYY-MM-DDTHH:MM"); none for a booking without a date. */
export function alertFor(b: Pick<Booking, "icon" | "date" | "time">, rule: AlertRule, at?: string): BookingAlert | undefined {
  if (!b.date) return undefined;
  const start = alertStart(b);
  if (rule === "eve") return { at: `${addDaysISO(b.date, -1)}T${EVE_AT}`, rule, icon: b.icon, start };
  if (rule === "at") return at && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(at) ? { at, rule, icon: b.icon, start } : undefined;
  const [h, m] = (b.time ?? "09:00").split(":").map(Number);
  const d = parseISO(b.date);
  d.setHours(h, m - rule.hours * 60);
  return { at: stampAt(d), rule, icon: b.icon, start };
}

/** The alerts after a booking changed (`next` undefined: removed): its own follow it by their rule (a time I chose
    stays), and go when it has no date any more or was removed. */
export function moveAlerts(alerts: BookingAlert[], was: Pick<Booking, "icon" | "date" | "time">, next?: Pick<Booking, "icon" | "date" | "time">): BookingAlert[] {
  return alerts.flatMap((a) => {
    if (!isAlertFor(a, was)) return [a];
    if (!next?.date) return [];
    return alertFor(next, a.rule, a.at) ?? [];
  });
}

/** How a reminder reads in the sheet. */
export function alertText(a: BookingAlert): string {
  const when = `${shortDay(a.at.slice(0, 10))} ${a.at.slice(11)}`;
  return a.rule === "eve" ? `The evening before (${when})` : a.rule === "at" ? when : `${a.rule.hours} h before (${when})`;
}

// ── The trip's facts (frontmatter) ────────────────────────────

export type TripStatus = "idea" | "planned" | "done";
export interface TripInfo {
  status?: TripStatus;
  start?: string;
  end?: string;
  cities: string[];
  countries: string[];
  with: string[];
}

const dateStr = (v: unknown) => {
  if (v instanceof Date && !isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  const s = typeof v === "string" ? v.trim() : "";
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined;
};
const list = (v: unknown): string[] => (Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : [])
  .map((x) => String(x ?? "").replace(/^\[\[|\]\]$/g, "").trim()).filter(Boolean);

export function tripOf(fm: Record<string, unknown>): TripInfo {
  const s = typeof fm.status === "string" ? fm.status.trim().toLowerCase() : "";
  const start = dateStr(fm.start);
  let end = dateStr(fm.end);
  if (start && end && end < start) end = start;
  return {
    status: s === "idea" || s === "planned" || s === "done" ? s : undefined,
    start, end, cities: list(fm.cities), countries: list(fm.countries), with: list(fm.with),
  };
}

export type TripPhase = "idea" | "upcoming" | "now" | "past";
/** Where a trip is from today: an idea (no dates), coming up, under way, or over (or marked done). */
export function tripPhase(t: TripInfo, today: string): TripPhase {
  if (t.status === "done") return "past";
  if (!t.start) return "idea";
  const end = t.end ?? t.start;
  if (today < t.start) return "upcoming";
  if (today <= end) return "now";
  return "past";
}

/** How many days (start to end, both counted). */
export const tripLength = (t: TripInfo) => (t.start ? daysBetween(t.start, t.end ?? t.start) + 1 : undefined);

/** "2–6 May 2026", "30 Apr – 3 May 2026", "28 Dec 2026 – 2 Jan 2027". */
export function tripDates(t: TripInfo): string {
  if (!t.start) return "";
  const a = parseISO(t.start), b = parseISO(t.end ?? t.start);
  const d = (x: Date) => `${x.getDate()} ${MONTHS[x.getMonth()]}`;
  if (t.start === (t.end ?? t.start)) return `${d(a)} ${a.getFullYear()}`;
  if (a.getFullYear() !== b.getFullYear()) return `${d(a)} ${a.getFullYear()} – ${d(b)} ${b.getFullYear()}`;
  if (a.getMonth() === b.getMonth()) return `${a.getDate()}–${b.getDate()} ${MONTHS[a.getMonth()]} ${a.getFullYear()}`;
  return `${d(a)} – ${d(b)} ${a.getFullYear()}`;
}

/** What a trip's note adds up to, for its row, Home and search (kept on the index). */
export interface TripSummary {
  places: number;
  visited: number;
  days: number;
  /** days with at least one stop */
  planned: number;
  bookings: number;
  /** the bookings with a date, earliest first (`nextBooking`) */
  dated: (Pick<Booking, "kind" | "icon" | "date" | "time" | "what"> & { place?: string })[];
  packing: number;
  packed: number;
}

/** The first booking starting today or later (a stay already begun isn't next). */
export const nextBooking = (s: TripSummary | undefined, today: string) => s?.dated.find((b) => b.date! >= today);

export function summarizeTrip(body: string): TripSummary {
  const t = parseTrip(body);
  const all = [...t.places, ...t.days.flatMap((d) => d.places)];
  const dated = t.bookings.filter((b) => b.date).sort((a, b) => bookingAt(a).localeCompare(bookingAt(b)));
  return {
    places: all.length, visited: all.filter((p) => p.done).length,
    days: t.days.length, planned: t.days.filter((d) => d.places.length).length,
    bookings: t.bookings.length,
    dated: dated.map((b) => ({ kind: b.kind, icon: b.icon, date: b.date, time: b.time, what: b.what, place: b.place?.name })),
    packing: t.packing.length, packed: t.packing.filter((p) => p.done).length,
  };
}
