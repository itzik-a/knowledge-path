// A swiped row's rules (src/lib/swipe.ts, PLAN.md §60).
import { describe, expect, it } from "vitest";
import { atEdge, axisOf, clampX, newPush, runAt, settle, settleWheel, sideOf, tailOf, TILE } from "../src/lib/swipe.ts";

describe("which way a gesture goes", () => {
  it("waits until it has moved", () => { expect(axisOf(6, 3)).toBeNull(); });
  it("is sideways only when clearly so", () => {
    expect(axisOf(-14, 4)).toBe("x");
    expect(axisOf(12, 11)).toBe("y");
    expect(axisOf(2, 30)).toBe("y");
  });
  it("leaves the screen's edges to the system", () => {
    expect(atEdge(8, 390)).toBe(true);
    expect(atEdge(382, 390)).toBe(true);
    expect(atEdge(60, 390)).toBe(false);
  });
});

describe("where the row may be", () => {
  it("never crosses to the other side's buttons", () => {
    expect(sideOf(5)).toBe("lead");
    expect(clampX(-40, "lead", 300)).toBe(0);
    expect(clampX(40, "trail", 300)).toBe(0);
    expect(clampX(-500, "trail", 216)).toBe(-216);
    expect(clampX(500, "lead", 72)).toBe(72);
  });
});

describe("letting go", () => {
  const trail = { side: "trail" as const, buttons: 3 * TILE, row: 358 }, lead = { side: "lead" as const, buttons: TILE, row: 358 };
  it("opens past half the buttons, closes before", () => {
    expect(settle({ ...trail, x: -130, v: 0 })).toBe("open");
    expect(settle({ ...trail, x: -60, v: 0 })).toBe("close");
  });
  it("follows a flick", () => {
    expect(settle({ ...trail, x: -40, v: -0.8 })).toBe("open");
    expect(settle({ ...trail, x: -180, v: 0.8 })).toBe("close");
  });
  it("runs the main action only well past the buttons, however fast", () => {
    expect(settle({ ...trail, x: -216, v: -2 })).toBe("open");
    expect(settle({ ...trail, x: -runAt(216, 358), v: 0 })).toBe("run");
    expect(settle({ ...lead, x: 90, v: 2 })).toBe("open");
    expect(settle({ ...lead, x: 200, v: 0 })).toBe("run");
  });
  it("doesn't run on the way back", () => {
    expect(settle({ ...lead, x: 250, v: -0.5 })).toBe("close");
  });
  it("can be reached on the narrowest row", () => {
    expect(runAt(216, 288)).toBeLessThan(288);
  });
});

describe("a trackpad", () => {
  it("opens or closes, and never runs, however far", () => {
    expect(settleWheel(-20, 216)).toBe("close");
    expect(settleWheel(-70, 216)).toBe("open");
    expect(settleWheel(40, 72)).toBe("open");
    expect(settleWheel(-9999, 216)).toBe("open");
  });
});

describe("the momentum after a flick", () => {
  /** the events' numbers at which a new push is seen, one event every 16 ms */
  const pushes = (first: number, ds: number[], every = 16) => {
    const k = tailOf(first, 0);
    return ds.flatMap((d, i) => (newPush(k, d, (i + 1) * every) ? [i] : []));
  };
  const fading = [40, 36, 33, 29, 26, 23, 21, 19, 17, 15, 13, 12, 11, 10, 9, 8, 7, 6, 5, 5, 4, 4, 3, 3, 2, 2, 1, 2, 1, 1, 1];
  it("is never a new push, to its last pixel", () => {
    expect(pushes(44, fading)).toEqual([]);
    expect(pushes(-44, fading.map((d) => -d))).toEqual([]);
  });
  it("isn't one while the swipe still speeds up, or wavers", () => {
    expect(pushes(6, [12, 24, 38, 44, 40, 33, 26])).toEqual([]);
    expect(pushes(20, [9, 22, 18, 8, 21, 20, 10, 19])).toEqual([]);
  });
  it("ends at once with a push the other way", () => {
    expect(pushes(30, [26, 22, -4])[0]).toBe(2);
    expect(pushes(30, [26, 22, -1, -2, -3])[0]).toBe(4); // a slow one, once it's 4 px
    expect(pushes(30, [26, -1, 22, -1, 18])).toEqual([]); // a stray pixel
  });
  it("ends with a push the same way, once it had faded", () => {
    expect(pushes(40, [30, 20, 15, 10, 7, 5, 12, 26])[0]).toBe(7);
  });
  it("ends with a pause", () => {
    expect(pushes(30, [3], 100)).toEqual([0]);
  });
});
