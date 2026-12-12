import { describe, expect, it } from "vitest";
import { orderStops, pathKm, shortestPath, type LatLng } from "../shared/geo.ts";
import { alertFor, alertLine, alertsOf, alertText, isAlertFor, moveAlerts, parseTrip, reorderDay, stayOn } from "../shared/trips.ts";
import { noteReminders } from "../shared/reminders.ts";
import { legFromAnswer, legsPrompt, readLegs } from "../shared/trip-legs.ts";

// points along a line, 1 km-ish apart (0.01° of latitude ≈ 1.1 km)
const P = (n: number): LatLng => ({ lat: 38.7 + n * 0.01, lng: -9.1 });

describe("shortestPath", () => {
  it("visits points along a line in order from the start", () => {
    const pts = [P(3), P(1), P(4), P(2)];
    expect(shortestPath(pts, P(0)).map((i) => pts[i])).toEqual([P(1), P(2), P(3), P(4)]);
  });
  it("without a start, picks the best end to begin from", () => {
    const pts = [P(2), P(4), P(1), P(3)];
    const o = shortestPath(pts).map((i) => pts[i].lat);
    expect([o.join(), [...o].reverse().join()]).toContain([...o].sort((a, b) => a - b).join());
    expect(pathKm(shortestPath(pts).map((i) => pts[i]))).toBeCloseTo(pathKm([P(1), P(2), P(3), P(4)]), 5);
  });
  it("2-opt undoes a crossing nearest-first leaves", () => {
    // a square: nearest-first from a corner can cross; the best open path walks the sides
    const sq = [{ lat: 0, lng: 0 }, { lat: 0, lng: 0.01 }, { lat: 0.01, lng: 0.01 }, { lat: 0.01, lng: 0 }];
    const o = shortestPath(sq.slice(1), sq[0]).map((i) => sq.slice(1)[i]);
    expect(pathKm(o, sq[0])).toBeCloseTo(pathKm(sq.slice(1), sq[0]), 5);
  });
});

describe("orderStops", () => {
  it("keeps timed and unlocated stops in place and orders the stretches between them", () => {
    const stops = [{ at: P(3) }, { at: P(1) }, { at: P(5), fixed: true }, { at: P(7) }, {}, { at: P(9) }, { at: P(8) }];
    const o = orderStops(stops, P(0));
    expect(o[2]).toBe(2);
    expect(o[4]).toBe(4);
    expect(o.slice(0, 2)).toEqual([1, 0]);
    expect(o.slice(5)).toEqual([6, 5]);
    expect([...o].sort()).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });
  it("leaves a day already in order alone", () => {
    expect(orderStops([{ at: P(1) }, { at: P(2) }, { at: P(3) }], P(0))).toEqual([0, 1, 2]);
  });
});

const NOTE = `## Bookings
- 🏠 2026-05-02 → 2026-05-04 · [Hotel Lis](geo:38.7155,-9.1406)
- 🏠 2026-05-04 → 2026-05-06 · [Sintra B&B](geo:38.79,-9.39)

## Day 1 · Sat 2 May
Bring water.
- [ ] [A](geo:38.71,-9.1)
  - 🚋 Tram 15E · 20 min
  - the view
- [ ] [B](geo:38.72,-9.1)

- [ ] [C](geo:38.73,-9.1)

## Day 2 · Sun 3 May
- [ ] D
`;

describe("reorderDay", () => {
  it("moves each stop with its leg and notes; other lines stay put", () => {
    const out = reorderDay(NOTE, 1, ["c", "a", "b"]);
    expect(out).toContain("Bring water.\n- [ ] [C](geo:38.73,-9.1)\n- [ ] [A](geo:38.71,-9.1)\n  - 🚋 Tram 15E · 20 min\n  - the view\n\n- [ ] [B](geo:38.72,-9.1)\n\n## Day 2");
    const t = parseTrip(out);
    expect(t.days[0].places.map((p) => p.name)).toEqual(["C", "A", "B"]);
    expect(t.days[0].places[1].leg?.text).toBe("🚋 Tram 15E · 20 min");
    expect(t.days[0].places[1].sub.map((s) => s.text)).toEqual(["the view"]);
    expect(t.days[0].text).toContain("Bring water.");
    expect(t.days[1].places.map((p) => p.name)).toEqual(["D"]);
    expect(out.split("\n").length).toBe(NOTE.split("\n").length);
  });
  it("does nothing when the keys aren't the day's stops", () => {
    expect(reorderDay(NOTE, 1, ["a", "b"])).toBe(NOTE);
    expect(reorderDay(NOTE, 1, ["a", "b", "x"])).toBe(NOTE);
  });
});

describe("stayOn", () => {
  const t = parseTrip(NOTE);
  it("is the stay booked for that night", () => {
    expect(stayOn(t, "2026-05-03")?.name).toBe("Hotel Lis");
    expect(stayOn(t, "2026-05-04")?.name).toBe("Sintra B&B");
  });
  it("is nothing when there are two and the date fits neither", () => {
    expect(stayOn(t, "2026-06-01")).toBeUndefined();
  });
});

describe("Claude's legs", () => {
  it("writes a leg with the mode's icon, minutes and fare", () => {
    expect(legFromAnswer({ mode: "tram", line: "Tram 15E from Praça da Figueira", minutes: 25, fare: "€3.10" })).toBe("🚋 Tram 15E from Praça da Figueira · 25 min · €3.10");
    expect(legFromAnswer({ mode: "walk", line: "🚶 Along the river", minutes: 12 })).toBe("🚶 Along the river · 12 min");
    expect(legFromAnswer({ mode: "Metro", line: "Blue line to Baixa-Chiado · 8 min" , minutes: 8 })).toBe("🚇 Blue line to Baixa-Chiado · 8 min");
    expect(legFromAnswer({ mode: "hovercraft" })).toBe("🚶 Walk");
  });
  it("reads legs for real stops, once each, in order", () => {
    const legs = readLegs({ legs: [{ from: 1, mode: "bus", line: "Bus 728", minutes: 15 }, { from: 0, mode: "walk", line: "Walk", minutes: 5 }, { from: 0, mode: "taxi" }, { from: 2, mode: "walk" }, { from: "x" }] }, 3);
    expect(legs.map((l) => l.from)).toEqual([0, 1]);
    expect(legs[1].text).toBe("🚌 Bus 728 · 15 min");
    expect(readLegs(null, 3)).toEqual([]);
  });
  it("asks only for the legs wanted, with distances", () => {
    const q = legsPrompt({ where: ["Lisbon"], date: "2026-05-02", stops: [{ name: "A", lat: 38.71, lng: -9.1 }, { name: "B", lat: 38.72, lng: -9.1 }, { name: "C", time: "18:00" }], only: [0] });
    expect(q).toContain("Trip: Lisbon, on 2026-05-02.");
    expect(q).toContain("2. C at 18:00");
    expect(q).toMatch(/Legs to plan \(1\):\n0 → 1: 1\.\d km/);
    expect(q).not.toContain("1 → 2");
  });
});

describe("booking reminders", () => {
  const flight = { icon: "✈️", date: "2026-05-02", time: "06:10" };
  it("reads and writes the frontmatter lines", () => {
    const fm = { alerts: ["2026-05-01 18:00 eve ✈️ 2026-05-02 06:10", "2026-05-02 03:10 3h ✈️ 2026-05-02 06:10", "2026-04-30 9:00 🏠 2026-05-02", "nonsense"] };
    const a = alertsOf(fm);
    expect(a).toEqual([
      { at: "2026-05-01T18:00", rule: "eve", icon: "✈️", start: "2026-05-02 06:10" },
      { at: "2026-05-02T03:10", rule: { hours: 3 }, icon: "✈️", start: "2026-05-02 06:10" },
      { at: "2026-04-30T09:00", rule: "at", icon: "🏠", start: "2026-05-02" },
    ]);
    expect(a.map(alertLine)).toEqual(["2026-05-01 18:00 eve ✈️ 2026-05-02 06:10", "2026-05-02 03:10 3h ✈️ 2026-05-02 06:10", "2026-04-30 09:00 🏠 2026-05-02"]);
    expect(alertsOf({})).toEqual([]);
  });
  it("works out the time by the rule", () => {
    expect(alertFor(flight, "eve")?.at).toBe("2026-05-01T18:00");
    expect(alertFor(flight, { hours: 3 })?.at).toBe("2026-05-02T03:10");
    expect(alertFor(flight, { hours: 8 })?.at).toBe("2026-05-01T22:10"); // across midnight
    expect(alertFor({ icon: "🎟️", date: "2026-05-03" }, { hours: 1 })?.at).toBe("2026-05-03T08:00"); // no time: from 09:00
    expect(alertFor(flight, "at", "2026-04-29T12:00")?.at).toBe("2026-04-29T12:00");
    expect(alertFor(flight, "at")).toBeUndefined();
    expect(alertFor({ icon: "✈️" }, "eve")).toBeUndefined();
  });
  it("follows its booking when it moves, and goes with it", () => {
    const a = [alertFor(flight, "eve")!, alertFor(flight, "at", "2026-04-29T12:00")!, alertFor({ icon: "🏠", date: "2026-05-02" }, "eve")!];
    const later = { icon: "✈️", date: "2026-05-03", time: "07:00" };
    const m = moveAlerts(a, flight, later);
    expect(m.map((x) => x.at)).toEqual(["2026-05-02T18:00", "2026-04-29T12:00", "2026-05-01T18:00"]);
    expect(m.filter((x) => isAlertFor(x, later))).toHaveLength(2);
    expect(moveAlerts(a, flight)).toHaveLength(1);
    expect(moveAlerts(a, flight, { icon: "✈️" })).toHaveLength(1);
  });
  it("reads in the sheet", () => {
    expect(alertText(alertFor(flight, "eve")!)).toBe("The evening before (Fri 1 May 18:00)");
  });
  it("a trip's reminders keep apart from the note's own", () => {
    const now = new Date(2026, 3, 30).getTime();
    const r = noteReminders([
      { path: "Trips/Lisbon.md", title: "Lisbon", remind: { at: "2026-05-01T18:00" } },
      { path: "Trips/Lisbon.md", id: "Trips/Lisbon.md#✈️2026-05-02 06:10", title: "✈️ Flight · Lisbon", remind: { at: "2026-05-01T18:00" } },
    ], now, (p) => `#doc/${p}`);
    expect(new Set(r.map((x) => x.ref)).size).toBe(2);
  });
});
