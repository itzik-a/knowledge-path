// A swiped row's rules (src/lib/swipe.ts, PLAN.md §60).
import { describe, expect, it } from "vitest";
import { atEdge, axisOf, clampX, runAt, settle, settleWheel, sideOf, TILE } from "../src/lib/swipe.ts";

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
