import { describe, expect, it } from "vitest";
import { amountFor, progress, targetsFor } from "../shared/dri";

describe("daily targets (DRIs)", () => {
  it("a man of 40", () => {
    const { targets: t, young } = targetsFor({ sex: "male", age: 40, weight: 75 });
    expect(young).toBe(false);
    expect(t.magnesium).toMatchObject({ amount: 420, kind: "RDA", ul: 350, ulFrom: "supplements" });
    expect(t.iron?.amount).toBe(8);
    expect(t.vitD).toMatchObject({ amount: 15, ul: 100 });
    expect(t.calcium).toMatchObject({ amount: 1000, ul: 2500 });
    expect(t.zinc?.amount).toBe(11);
    expect(t.potassium).toMatchObject({ amount: 3400, kind: "AI" });
    expect(t.fiber?.amount).toBe(38);
    expect(t.vitK?.amount).toBe(120);
    expect(t.protein).toMatchObject({ amount: 90, kind: "goal" }); // 75 kg × 1.2
    expect(t.kcal).toBeUndefined();
  });
  it("women by age band", () => {
    const w35 = targetsFor({ sex: "female", age: 35 }).targets;
    expect(w35.iron?.amount).toBe(18);
    expect(w35.magnesium?.amount).toBe(320);
    expect(w35.protein).toMatchObject({ amount: 46, kind: "RDA" }); // no weight: the reference RDA
    const w25 = targetsFor({ sex: "female", age: 25 }).targets;
    expect(w25.magnesium?.amount).toBe(310);
    const w55 = targetsFor({ sex: "female", age: 55 }).targets;
    expect(w55.calcium).toMatchObject({ amount: 1200, ul: 2000 });
    expect(w55.iron?.amount).toBe(8);
    expect(w55.b6?.amount).toBe(1.5);
    expect(w55.fiber?.amount).toBe(21);
  });
  it("over 70", () => {
    const t = targetsFor({ sex: "male", age: 75 }).targets;
    expect(t.vitD?.amount).toBe(20);
    expect(t.calcium?.amount).toBe(1200);
    expect(t.phosphorus?.ul).toBe(3000);
    expect(t.b6?.amount).toBe(1.7);
  });
  it("protein per kg and calories as goals; under 19 flagged", () => {
    const r = targetsFor({ sex: "female", age: 17, weight: 60, proteinPerKg: 1.6, calories: 2000 });
    expect(r.young).toBe(true);
    expect(r.targets.protein?.amount).toBe(96);
    expect(r.targets.kcal).toMatchObject({ amount: 2000, kind: "goal" });
  });
  it("EPA + DHA together, as a guide", () => {
    const t = targetsFor({ sex: "male", age: 40 }).targets;
    expect(t.epaDha).toMatchObject({ amount: 0.25, kind: "guide" });
    expect(amountFor({ epa: 0.69, dha: 1.46 }, "epaDha")).toBeCloseTo(2.15);
    expect(amountFor({ dha: 0.1 }, "epaDha")).toBe(0.1);
    expect(amountFor({}, "epaDha")).toBeUndefined();
  });
  it("progress: share, the sodium limit, and ULs that only count supplements", () => {
    const t = targetsFor({ sex: "male", age: 40 }).targets;
    expect(progress(210, t.magnesium!).share).toBeCloseTo(0.5);
    expect(progress(undefined, t.magnesium!)).toEqual({});
    expect(progress(3000, t.sodium!).over).toBe("limit");
    // 600 mg of magnesium from food is fine; 400 of it from supplements is over the UL
    expect(progress(600, t.magnesium!).over).toBeUndefined();
    expect(progress(600, t.magnesium!, 400).over).toBe("ul");
    expect(progress(120, t.vitD!).over).toBe("ul");
  });
});
