import { describe, expect, it } from "vitest";
import {
  addBooking, addDay, addPacking, addPlace, bookingLine, dayTitle, fillDays, minutesIn, movePlace, parseBookingText, parsePlaceText,
  parseTrip, placeLine, removeBooking, removeDay, removePlace, renumberDays, setDayTitle, setLeg, setPacked,
  nextBooking, summarizeTrip, tripDates, tripOf, tripPhase, updateBooking, updatePlace, NEW_TRIP_BODY,
} from "../shared/trips.ts";
import { kindOf } from "../shared/vault.ts";

const NOTE = `A long weekend.

## Bookings
- ✈️ 2026-05-02 06:10 · TLV → LIS · TP 1234 · ref K7XQ2P · €310 · [booking](https://example.com/b)
- 🏠 2026-05-02 → 2026-05-06 · [Hotel Lis](geo:38.7155,-9.1406) · ref 4471-889 — check-in 15:00

## Places
- [ ] [Time Out Market](geo:38.7069,-9.1459) tag:eat · the croquettes
- LX Factory tag:shop

## Day 1 · Sat 2 May · Belém
- [ ] 09:30 [Jerónimos Monastery](geo:38.6979,-9.2068) tag:see · 2 h · €12
  - 🚶 12 min · 900 m
  - closed Mondays
- [x] [Belém Tower](geo:38.6916,-9.2160) tag:see

Pastéis de Belém on the way.

## Day 2 · Sun 3 May

## Packing
- [ ] Adapter
- [x] Passport
`;

describe("reading a trip", () => {
  const t = parseTrip(NOTE);
  it("finds the places not on a day", () => {
    expect(t.places.map((p) => p.name)).toEqual(["Time Out Market", "LX Factory"]);
    expect(t.places[0]).toMatchObject({ lat: 38.7069, lng: -9.1459, kind: "eat", note: "the croquettes", done: false, box: true, day: null });
    expect(t.places[1]).toMatchObject({ kind: "shop", box: false, lat: undefined });
  });
  it("finds the days, their stops, legs and notes", () => {
    expect(t.days.map((d) => [d.n, d.title])).toEqual([[1, "Belém"], [2, ""]]);
    const [a, b] = t.days[0].places;
    expect(a).toMatchObject({ name: "Jerónimos Monastery", time: "09:30", kind: "see", day: 1 });
    expect(a.leg).toMatchObject({ text: "🚶 12 min · 900 m", minutes: 12 });
    expect(a.leg?.mode?.label).toBe("Walk");
    expect(a.sub.map((s) => s.text)).toEqual(["closed Mondays"]);
    expect(b.done).toBe(true);
    expect(t.days[0].text).toBe("Pastéis de Belém on the way.");
  });
  it("reads bookings and packing", () => {
    expect(t.bookings).toHaveLength(2);
    expect(t.bookings[0]).toMatchObject({ kind: "flight", date: "2026-05-02", time: "06:10", what: "TLV → LIS", ref: "K7XQ2P", price: "€310", url: "https://example.com/b", extra: ["TP 1234"] });
    expect(t.bookings[1]).toMatchObject({ kind: "stay", date: "2026-05-02", endDate: "2026-05-06", place: { name: "Hotel Lis", lat: 38.7155, lng: -9.1406 }, ref: "4471-889", note: "check-in 15:00" });
    expect(t.packing.map((p) => [p.text, p.done])).toEqual([["Adapter", false], ["Passport", true]]);
    expect(t.intro).toBe("A long weekend.");
  });
  it("sums it up", () => {
    expect(summarizeTrip(NOTE)).toMatchObject({ places: 4, visited: 1, days: 2, planned: 1, bookings: 2, packing: 2, packed: 1 });
    expect(nextBooking(summarizeTrip(NOTE), "2026-04-01")).toMatchObject({ kind: "flight", date: "2026-05-02" });
    expect(nextBooking(summarizeTrip(NOTE), "2026-05-02")).toMatchObject({ kind: "flight" });
    expect(nextBooking(summarizeTrip(NOTE), "2026-05-04")).toBeUndefined();
  });
  it("skips code and reads wiki links and plain names", () => {
    expect(parseTrip("## Places\n```\n- not a place\n```\n- [[Sintra]] tag:do").places.map((p) => [p.name, p.wiki, p.kind])).toEqual([["Sintra", true, "do"]]);
  });
  it("is a trip by its folder", () => {
    expect(kindOf("Trips/Lisbon 2026.md")).toBe("trip");
    expect(kindOf("Trips/old/x.md")).toBe("note");
  });
});

describe("a place's line", () => {
  it("round-trips", () => {
    for (const l of ["- [ ] 09:30 [Jerónimos Monastery](geo:38.6979,-9.2068) tag:see · 2 h · €12", "- [x] [[Sintra]] tag:do", "- [ ] Somewhere · ask Ana", "- [ ] [A \\[b\\]](https://maps.google.com/x) tag:eat tag:cheap"]) {
      const it = /^- \[([ x])\] (.*)$/.exec(l)!;
      expect(placeLine({ ...parsePlaceText(it[2])!, done: it[1] === "x" })).toBe(l);
    }
  });
  it("rounds coordinates", () => {
    expect(placeLine({ name: "X", lat: 38.123456789, lng: -9.1, tags: [], done: false })).toBe("- [ ] [X](geo:38.12346,-9.1)");
  });
  it("reads times and minutes", () => {
    expect(parsePlaceText("9:00 - 11:30 Museum")).toMatchObject({ time: "9:00–11:30", name: "Museum" });
    expect(minutesIn("🚋 tram 15E · 1 h 10 min")).toBe(70);
    expect(minutesIn("a 20-minute walk")).toBeUndefined();
    expect(minutesIn("25 min")).toBe(25);
  });
});

describe("changing a trip", () => {
  it("adds places to Places, making it when missing", () => {
    const b = addPlace("Intro\n\n## Packing\n- [ ] x\n", { name: "Belém Tower", lat: 1, lng: 2, tags: ["see"] });
    expect(b).toBe("Intro\n\n## Places\n- [ ] [Belém Tower](geo:1,2) tag:see\n\n## Packing\n- [ ] x\n");
    expect(addPlace(b, { name: "belém tower" })).toBe(b);
  });
  it("adds a place to a day, after its last stop's leg", () => {
    const b = addPlace(NOTE, { name: "MAAT" }, 1);
    const d = parseTrip(b).days[0];
    expect(d.places.map((p) => p.name)).toEqual(["Jerónimos Monastery", "Belém Tower", "MAAT"]);
    expect(d.text).toBe("Pastéis de Belém on the way.");
  });
  it("adds a place to an empty day", () => {
    const b = addPlace(NOTE, { name: "Sintra" }, 2);
    expect(b).toContain("## Day 2 · Sun 3 May\n- [ ] Sintra\n\n## Packing");
  });
  it("moves a place with its leg and notes", () => {
    const t = parseTrip(NOTE);
    const j = t.days[0].places[0];
    const b = movePlace(NOTE, j.line, 2, undefined, j.key);
    const u = parseTrip(b);
    expect(u.days[0].places.map((p) => p.name)).toEqual(["Belém Tower"]);
    expect(u.days[1].places[0]).toMatchObject({ name: "Jerónimos Monastery", leg: { text: "🚶 12 min · 900 m" } });
    expect(u.days[1].places[0].sub.map((s) => s.text)).toEqual(["closed Mondays"]);
  });
  it("reorders within a day", () => {
    const t = parseTrip(NOTE);
    const tower = t.days[0].places[1];
    const b = movePlace(NOTE, tower.line, 1, 0, tower.key);
    expect(parseTrip(b).days[0].places.map((p) => p.name)).toEqual(["Belém Tower", "Jerónimos Monastery"]);
  });
  it("moves a place back to Places and refuses a stale line", () => {
    const t = parseTrip(NOTE);
    const tower = t.days[0].places[1];
    expect(movePlace(NOTE, tower.line, null, undefined, "someone else")).toBe(NOTE);
    expect(parseTrip(movePlace(NOTE, tower.line, null, 0, tower.key)).places.map((p) => p.name)).toEqual(["Belém Tower", "Time Out Market", "LX Factory"]);
  });
  it("updates, ticks and removes", () => {
    const p = parseTrip(NOTE).places[1];
    let b = updatePlace(NOTE, p.line, { note: "Sunday market", lat: 38.7, lng: -9.17 }, p.key);
    expect(b).toContain("- [ ] [LX Factory](geo:38.7,-9.17) tag:shop · Sunday market");
    b = updatePlace(b, p.line, { done: true }, p.key);
    expect(parseTrip(b).places[1].done).toBe(true);
    const j = parseTrip(b).days[0].places[0];
    b = removePlace(b, j.line, j.key);
    expect(b).not.toContain("Jerónimos");
    expect(b).not.toContain("12 min");
    expect(b).not.toContain("closed Mondays");
  });
  it("sets and clears a leg", () => {
    const t = parseTrip(NOTE);
    const tower = t.days[0].places[1];
    let b = setLeg(NOTE, tower.line, "🚋 tram 15E · 25 min", tower.key);
    expect(parseTrip(b).days[0].places[1].leg?.text).toBe("🚋 tram 15E · 25 min");
    const j = t.days[0].places[0];
    b = setLeg(b, j.line, "", j.key);
    expect(parseTrip(b).days[0].places[0].leg).toBeUndefined();
    expect(parseTrip(b).days[0].places[0].sub.map((s) => s.text)).toEqual(["closed Mondays"]);
  });
});

describe("days", () => {
  it("adds days after the last, dated from the start", () => {
    const b = addDay(NOTE, "2026-05-02");
    expect(b).toContain("## Day 2 · Sun 3 May\n\n## Day 3 · Mon 4 May\n\n## Packing");
  });
  it("adds the first day after Places", () => {
    expect(addDay(NEW_TRIP_BODY, "2026-05-02")).toBe("## Bookings\n\n## Places\n\n## Day 1 · Sat 2 May\n\n## Packing\n");
  });
  it("renumbers and redates, keeping titles", () => {
    expect(renumberDays(NOTE, "2026-06-01")).toContain("## Day 1 · Mon 1 Jun · Belém");
    expect(renumberDays(NOTE)).toContain("## Day 1 · Belém");
    expect(dayTitle("Day 4 · Sat 2 May · Belém · Cascais")).toBe("Belém · Cascais");
    expect(setDayTitle(NOTE, 2, "Sintra", "2026-05-02")).toContain("## Day 2 · Sun 3 May · Sintra");
  });
  it("removes a day: its places and writing go back to Places", () => {
    const b = removeDay(addDay(NOTE, "2026-05-02"), 1, "2026-05-02");
    const t = parseTrip(b);
    expect(t.days.map((d) => d.n)).toEqual([1, 2]);
    expect(b).toContain("## Day 1 · Sat 2 May\n");
    expect(t.places.map((p) => p.name)).toEqual(["Time Out Market", "LX Factory", "Jerónimos Monastery", "Belém Tower"]);
    expect(b).toContain("Pastéis de Belém on the way.");
  });
  it("fills the days for the trip's length", () => {
    expect(parseTrip(fillDays(NEW_TRIP_BODY, "2026-05-02", "2026-05-05")).days.map((d) => d.n)).toEqual([1, 2, 3, 4]);
  });
});

describe("bookings and packing", () => {
  it("round-trips a booking's line", () => {
    for (const l of ["- ✈️ 2026-05-02 06:10 · TLV → LIS · TP 1234 · ref K7XQ2P · €310 · [booking](https://example.com/b)",
      "- 🏠 2026-05-02 → 2026-05-06 · [Hotel Lis](geo:38.7155,-9.1406) · ref 4471-889 — check-in 15:00",
      "- 🎟️ Jerónimos tickets · 24 EUR"]) {
      expect(bookingLine(parseBookingText(l.slice(2))!)).toBe(l);
    }
  });
  it("reads a flight's arrival", () => {
    expect(parseBookingText("✈️ 2026-05-02 06:10 → 10:05 · TLV → LIS")).toMatchObject({ time: "06:10", endTime: "10:05", what: "TLV → LIS" });
  });
  it("adds in time order, updates and removes", () => {
    let b = addBooking(NOTE, { kind: "ticket", icon: "🎟️", date: "2026-05-03", time: "09:30", what: "Tickets", extra: [] });
    expect(parseTrip(b).bookings.map((x) => x.kind)).toEqual(["flight", "stay", "ticket"]);
    b = addBooking(b, { kind: "flight", icon: "✈️", date: "2026-05-01", what: "Early", extra: [] });
    expect(parseTrip(b).bookings[0].what).toBe("Early");
    const tk = parseTrip(b).bookings.find((x) => x.kind === "ticket")!;
    b = updateBooking(b, tk.line, { ...tk, ref: "T1" });
    expect(b).toContain("- 🎟️ 2026-05-03 09:30 · Tickets · ref T1");
    b = removeBooking(b, parseTrip(b).bookings.find((x) => x.kind === "ticket")!.line);
    expect(b).not.toContain("Tickets");
    expect(addBooking("", { kind: "car", icon: "🚗", what: "Car hire", extra: [] })).toBe("## Bookings\n- 🚗 Car hire\n");
  });
  it("adds and ticks packing", () => {
    let b = addPacking(NOTE, ["Charger", "adapter", " "]);
    expect(parseTrip(b).packing.map((p) => p.text)).toEqual(["Adapter", "Passport", "Charger"]);
    b = setPacked(b, parseTrip(b).packing[0].line, true);
    expect(parseTrip(b).packing[0].done).toBe(true);
  });
});

describe("a code block that was never closed", () => {
  const F = "```";
  const STRAY = `Intro\n\n${F}\npacking ideas\n`;
  it("doesn't stop a section from being added, and what's added shows", () => {
    const b = addBooking(STRAY, { icon: "✈️", kind: "flight", date: "2026-05-02", what: "TLV → LIS", extra: [] });
    expect(b).toBe(`Intro\n\n${F}\npacking ideas\n\n## Bookings\n- ✈️ 2026-05-02 · TLV → LIS\n`);
    expect(parseTrip(b).bookings.map((x) => x.what)).toEqual(["TLV → LIS"]);
    expect(parseTrip(addPlace(STRAY, { name: "MAAT" })).places.map((p) => p.name)).toEqual(["MAAT"]);
    expect(parseTrip(addPlace(STRAY, { name: "MAAT" }, 1)).days[0].places.map((p) => p.name)).toEqual(["MAAT"]);
    expect(parseTrip(addPacking(STRAY, ["Adapter"])).packing.map((p) => p.text)).toEqual(["Adapter"]);
    expect(parseTrip(fillDays(STRAY, "2026-05-02", "2026-05-04")).days.map((d) => d.n)).toEqual([1, 2, 3]);
  });
  it("hides nothing after it", () => {
    const t = parseTrip(NOTE.replace("## Places\n", `## Places\n${F}\n`)), was = parseTrip(NOTE);
    expect([t.places.length, t.days.length, t.packing.length]).toEqual([was.places.length, was.days.length, was.packing.length]);
    expect(t.has).toEqual({ bookings: true, places: true, packing: true });
  });
  it("shows a place added to the section it's in", () => {
    const b = addPlace(`## Places\n${F}\nnotes\n`, { name: "MAAT" });
    expect(b).toBe(`## Places\n${F}\nnotes\n- [ ] MAAT\n`);
    expect(parseTrip(b).places.map((p) => p.name)).toEqual(["MAAT"]);
  });
  it("is told apart from one closed by its own mark", () => {
    const inside = (open: string, text: string, close: string) => parseTrip(`## Places\n${open}\n${text}\n${close}\n- Sintra\n`).places.map((p) => p.name);
    expect(inside("~~~", `${F}\n- not a place`, "~~~")).toEqual(["Sintra"]);
    expect(inside(F + "`", `${F}\n- not a place\n${F}`, F + "`")).toEqual(["Sintra"]);
    expect(inside(F + "md", "- not a place", F)).toEqual(["Sintra"]);
    expect(parseTrip(`## Places\n${F}one line${F}\n- Sintra\n${F}two${F}\n`).places.map((p) => p.name)).toEqual(["Sintra"]);
  });
  it("moved to Places with its removed day, doesn't hide the days before it", () => {
    const b = removeDay(`## Places\n\n## Day 1\n- [ ] A\n${F}\ncode\n${F}\n- [ ] B\n\n## Day 2\n- [ ] C\n${F}\n- [ ] D\n`, 2);
    const t = parseTrip(b);
    expect(t.days.map((d) => d.places.map((p) => p.name))).toEqual([["A", "B"]]);
    expect(t.places.map((p) => p.name)).toEqual(["C", "D"]);
  });
});

describe("the trip's facts", () => {
  it("reads the frontmatter", () => {
    expect(tripOf({ start: "2026-05-02", end: "2026-05-01", cities: ["Lisbon", "[[Sintra]]"], with: "Ana, Ben", status: "Planned" }))
      .toEqual({ status: "planned", start: "2026-05-02", end: "2026-05-02", cities: ["Lisbon", "Sintra"], countries: [], with: ["Ana", "Ben"] });
  });
  it("knows where a trip is", () => {
    const t = tripOf({ start: "2026-05-02", end: "2026-05-06" });
    expect(tripPhase(t, "2026-04-01")).toBe("upcoming");
    expect(tripPhase(t, "2026-05-06")).toBe("now");
    expect(tripPhase(t, "2026-05-07")).toBe("past");
    expect(tripPhase(tripOf({}), "2026-05-07")).toBe("idea");
    expect(tripPhase(tripOf({ start: "2027-01-01", status: "done" }), "2026-05-07")).toBe("past");
  });
  it("writes the dates", () => {
    expect(tripDates(tripOf({ start: "2026-05-02", end: "2026-05-06" }))).toBe("2–6 May 2026");
    expect(tripDates(tripOf({ start: "2026-04-30", end: "2026-05-03" }))).toBe("30 Apr – 3 May 2026");
    expect(tripDates(tripOf({ start: "2026-12-28", end: "2027-01-02" }))).toBe("28 Dec 2026 – 2 Jan 2027");
  });
});

describe("a booking with notes under it", () => {
  const body = "## Bookings\n\n- ✈️ 2026-05-02 06:10: LY 1\n  seat 12A\n- 🏨 2026-05-03: Hotel\n";
  it("is moved and removed with them", () => {
    const b = parseTrip(body).bookings;
    expect(removeBooking(body, b[0].line)).toBe("## Bookings\n\n- 🏨 2026-05-03: Hotel\n");
    const moved = updateBooking(body, b[0].line, { ...b[0], date: "2026-05-09" });
    expect(moved.indexOf("Hotel")).toBeLessThan(moved.indexOf("LY 1"));
    expect(moved).toMatch(/LY 1.*\n {2}seat 12A\n/);
  });
});
