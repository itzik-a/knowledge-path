// My order of the habits (src/state/settings.ts), on #habits and Home, against the store kept in memory.
import { beforeEach, describe, expect, it, vi } from "vitest";

const noop = () => {};
vi.stubGlobal("window", { setTimeout, clearTimeout, setInterval, clearInterval, addEventListener: noop, removeEventListener: noop, dispatchEvent: noop });
vi.stubGlobal("document", { addEventListener: noop, removeEventListener: noop, visibilityState: "visible", documentElement: { classList: { add: noop, remove: noop } } });
vi.stubGlobal("location", { hash: "" });
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });

let s: typeof import("../src/state/store.ts");
let set: typeof import("../src/state/settings.ts");
let act: typeof import("../src/state/actions.ts");
const H = (n: string) => `Habits/${n}.md`;
const names = () => set.habitsOf(s.getIndex()).map((d) => d.title);

beforeEach(async () => {
  vi.resetModules();
  s = await import("../src/state/store.ts");
  s.memoryOnly();
  s.noStamps();
  await s.init();
  set = await import("../src/state/settings.ts");
  act = await import("../src/state/actions.ts");
  s.writeFiles([
    { path: H("Fast"), content: "---\ncard: true\n---\n" },
    { path: H("Old"), content: "---\narchived: true\n---\n" },
    { path: H("Read"), content: "---\ncard: true\n---\n" },
    { path: H("Walk"), content: "" },
  ]);
});

describe("the habits' order", () => {
  it("is by name until I choose one, and choosing that again writes nothing", () => {
    expect(names()).toEqual(["Fast", "Old", "Read", "Walk"]);
    set.setHabitOrder([H("Walk"), H("Fast"), H("Read")], s.getIndex());
    expect(set.readSettings().habitOrder).toBeDefined();
    set.setHabitOrder([H("Fast"), H("Read"), H("Walk")], s.getIndex());
    expect(set.readSettings()).toEqual({});
  });

  it("keeps an archived habit's place, and puts new habits last", () => {
    set.setHabitOrder([H("Walk"), H("Read"), H("Fast")], s.getIndex());
    expect(names()).toEqual(["Walk", "Old", "Read", "Fast"]);
    s.writeFile(H("Aikido"), "");
    expect(names()).toEqual(["Walk", "Old", "Read", "Fast", "Aikido"]);
  });

  it("orders the habits' own cards on Home", () => {
    const own = () => set.homeCards(s.getIndex()).filter((c) => c.id.startsWith("habit:")).map((c) => c.name);
    expect(own()).toEqual(["Fast", "Read"]);
    set.setHabitOrder([H("Read"), H("Walk"), H("Fast")], s.getIndex());
    expect(own()).toEqual(["Read", "Fast"]);
  });

  it("follows a rename", () => {
    set.setHabitOrder([H("Walk"), H("Read"), H("Fast")], s.getIndex());
    act.retitle(H("Walk"), "Zone 2 walk");
    expect(names()[0]).toBe("Zone 2 walk");
  });
});
