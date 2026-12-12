import { describe, expect, it } from "vitest";
import { centerOf, directionsUrl, distanceKm, kmText, minText, placeUrl, readCoords, readMapLink, walkMinutes } from "../shared/geo.ts";

describe("reading a map link", () => {
  it("reads a Google Maps place, preferring its own pin to the view", () => {
    expect(readMapLink("https://www.google.com/maps/place/Bel%C3%A9m+Tower/@38.6914,-9.2163,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d38.6915837!4d-9.2159767!16s"))
      .toEqual({ name: "Belém Tower", lat: 38.6915837, lng: -9.2159767 });
  });
  it("reads the view when there's no pin", () => {
    expect(readMapLink("https://www.google.com/maps/place/Time+Out+Market/@38.7069,-9.1459,17z")).toEqual({ name: "Time Out Market", lat: 38.7069, lng: -9.1459 });
    expect(readMapLink("https://www.google.com/maps/@38.7,-9.14,15z")).toEqual({ lat: 38.7, lng: -9.14 });
  });
  it("reads search and q links", () => {
    expect(readMapLink("https://www.google.com/maps/search/?api=1&query=38.69,-9.21")).toEqual({ lat: 38.69, lng: -9.21 });
    expect(readMapLink("https://maps.google.com/?q=Pena+Palace")).toEqual({ name: "Pena Palace" });
    expect(readMapLink("https://www.google.co.uk/maps/search/?api=1&query=Pena%20Palace")).toEqual({ name: "Pena Palace" });
  });
  it("knows a short link needs following", () => {
    expect(readMapLink("https://maps.app.goo.gl/AbC123xyz")).toEqual({ short: true });
    expect(readMapLink("https://goo.gl/maps/xyz")).toEqual({ short: true });
  });
  it("reads Apple Maps, OpenStreetMap, geo: and plain coordinates", () => {
    expect(readMapLink("https://maps.apple.com/?ll=38.69,-9.21&q=Bel%C3%A9m%20Tower")).toEqual({ name: "Belém Tower", lat: 38.69, lng: -9.21 });
    expect(readMapLink("https://www.openstreetmap.org/?mlat=38.69&mlon=-9.21#map=17/38.69/-9.21")).toEqual({ lat: 38.69, lng: -9.21 });
    expect(readMapLink("geo:38.69,-9.21")).toEqual({ lat: 38.69, lng: -9.21 });
    expect(readMapLink(" 38.6916, -9.2160 ")).toEqual({ lat: 38.6916, lng: -9.216 });
  });
  it("leaves other text alone", () => {
    expect(readMapLink("Belém Tower")).toBeUndefined();
    expect(readMapLink("https://example.com/maps/place/x")).toBeUndefined();
    expect(readCoords("91, 10")).toBeUndefined();
  });
});

describe("distances and links", () => {
  const jeronimos = { lat: 38.6979, lng: -9.2068 }, tower = { lat: 38.6916, lng: -9.216 };
  it("measures and estimates a walk", () => {
    const km = distanceKm(jeronimos, tower);
    expect(km).toBeGreaterThan(1.0);
    expect(km).toBeLessThan(1.1);
    expect(walkMinutes(km)).toBe(17);
    expect(kmText(km)).toBe("1.1 km");
    expect(kmText(1)).toBe("1 km");
    expect(kmText(0.42)).toBe("400 m");
    expect(kmText(38.4)).toBe("38 km");
    expect(minText(65)).toBe("1 h 05 min");
  });
  it("makes Google Maps links", () => {
    expect(directionsUrl({ ...jeronimos, name: "J" }, { name: "Belém Tower" }, "walking"))
      .toBe("https://www.google.com/maps/dir/?api=1&origin=38.6979%2C-9.2068&destination=Bel%C3%A9m+Tower&travelmode=walking");
    expect(placeUrl({ name: "X", ...tower })).toBe("https://www.google.com/maps/search/?api=1&query=38.6916%2C-9.216");
    expect(placeUrl({ name: "X", url: "https://maps.app.goo.gl/abc" })).toBe("https://maps.app.goo.gl/abc");
    expect(centerOf([jeronimos, tower])).toEqual({ lat: (38.6979 + 38.6916) / 2, lng: (-9.2068 - 9.216) / 2 });
  });
});
