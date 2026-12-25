/* Where I am in a book, on two devices (src/state/bookPlaces.ts, PLAN.md §55, finding 15). */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PLACES_PATH, readPlaces, writePlaces } from "../shared/epubs.ts";

const mem = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, String(v)); }, removeItem: (k: string) => { mem.delete(k); } });
vi.stubGlobal("window", { setTimeout, clearTimeout, addEventListener: () => {} });
vi.stubGlobal("document", { addEventListener: () => {}, visibilityState: "visible" });
const BOOK = "EPUBs/Walks.epub", PAGE = "Resources/Walks.md", HOUR = 3_600_000;
let store: typeof import("../src/state/store.ts"), places: typeof import("../src/state/bookPlaces.ts");
beforeEach(async () => {
  vi.resetModules();
  store = await import("../src/state/store.ts");
  store.memoryOnly();
  store.noStamps();
  places = await import("../src/state/bookPlaces.ts");
  store.writeFile(PAGE, "---\ntype: book\nstatus: in-progress\nprogress: 40\nepub: \"[[EPUBs/Walks.epub]]\"\n---\n");
  store.writeFile(PLACES_PATH, writePlaces({ [BOOK]: { chapter: 3, char: 10, progress: 0.4, at: 10 * HOUR } }));
});
const kept = () => readPlaces(store.readFile(PLACES_PATH))[BOOK];

describe("a book's place", () => {
  it("stays as it was when the book is opened and closed", () => {
    const before = store.readFile(PLACES_PATH), page = store.readFile(PAGE);
    places.closeBook(PAGE, BOOK);
    expect(store.readFile(PLACES_PATH)).toBe(before);
    expect(store.readFile(PAGE)).toBe(page);
  });
  it("has the time I moved there, so a later one from another device stays", () => {
    places.setPlace(BOOK, { chapter: 1, char: 0, progress: 0.1 }, 9 * HOUR); // read here an hour before
    places.closeBook(PAGE, BOOK);
    expect(kept()).toMatchObject({ chapter: 3, at: 10 * HOUR });
  });
  it("moves on when I do", () => {
    places.setPlace(BOOK, { chapter: 4, char: 0, progress: 0.55 }, 11 * HOUR);
    expect(places.placeOf(BOOK)).toMatchObject({ chapter: 4 });
    places.closeBook(PAGE, BOOK);
    expect(kept()).toEqual({ chapter: 4, char: 0, progress: 0.55, at: 11 * HOUR });
    expect(store.readFile(PAGE)).toMatch(/progress: 55/);
  });
});
