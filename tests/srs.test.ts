/* The time on an answer's button is the time the answer gives (PLAN.md §68). */
import { describe, expect, it } from "vitest";
import type { Srs } from "../shared/cards.ts";
import { preview, Rating, review, type Grade } from "../src/lib/srs.ts";

const T0 = Date.parse("2026-12-31T09:00:00Z"), DAY = 86_400_000;
const GRADES: Grade[] = [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy];
/** A card answered with these, each when it was due. */
const after = (key: string, grades: Grade[]) => {
  let s: Srs | undefined, t = T0;
  for (const g of grades) { s = review(key, s, g, t); t = s.due; }
  return { s, t };
};

describe("when a card comes back", () => {
  it("is what the button said, however long the answer took", () => {
    for (let i = 0; i < 40; i++) for (const seq of [[], [3], [3, 3], [4], [4, 3], [3, 3, 3], [4, 1, 3]] as Grade[][]) {
      const { s, t } = after(`card${i}`, seq);
      const shown = preview(`card${i}`, s, t);
      for (const g of GRADES) {
        const at = t + 1000 + i * 977;
        expect(review(`card${i}`, s, g, at).due - at).toBe(shown[g]);
      }
    }
  });

  it("is minutes only while a card is being learnt or was forgotten, however few cards there are", () => {
    const { s, t } = after("a", [4]);
    const p = preview("a", s, t);
    expect(p[Rating.Again]).toBe(10 * 60_000);
    for (const g of [Rating.Hard, Rating.Good, Rating.Easy] as Grade[]) expect(p[g]).toBeGreaterThan(7 * DAY);
  });

  it("still differs a little between cards learned together", () => {
    const days = new Set(Array.from({ length: 40 }, (_, i) => { const { s, t } = after(`card${i}`, [4]); return Math.round(preview(`card${i}`, s, t)[Rating.Good] / DAY); }));
    expect(days.size).toBeGreaterThan(3);
  });
});
