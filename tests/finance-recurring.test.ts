// Finance: when recurring items fall due (every month, every 2 months, every year).
import { expect, test } from "vitest";
import { dueDates, dueIn, everyLabel, monthsApart, nextDue } from "../src/finance/state/actions.ts";
import type { Recurring } from "../src/finance/types.ts";

const rec = (r: Partial<Recurring>): Recurring => ({
  id: "x", kind: "expense", amount: 300, currency: "ILS", categoryId: "c", every: "month", day: 10, start: "2026-01-10", updatedAt: 1, ...r,
});

test("Finance: a bill every 2 months", () => {
  const r = rec({ months: 2 });
  expect(monthsApart(r)).toBe(2);
  expect(everyLabel(r)).toBe("Every 2 months");
  expect(dueDates(r, "2026-07-01").map((x) => x.date)).toEqual(["2026-01-10", "2026-03-10", "2026-05-10"]);
  expect(dueDates(r, "2026-07-01").map((x) => x.key)).toEqual(["2026-01", "2026-03", "2026-05"]);
  expect(nextDue(r, "2026-07-01")).toBe("2026-07-10");
  expect(nextDue(r, "2026-07-10")).toBe("2026-09-10");
  expect(nextDue(r, "2026-06-15")).toBe("2026-07-10");
  expect(dueIn(r, "2026-07")).toEqual(["2026-07-10"]);
  expect(dueIn(r, "2026-08")).toEqual([]);
  // starting later in its month: the start month counts only from the start day on
  const late = rec({ months: 2, day: 5, start: "2026-02-20" });
  expect(dueDates(late, "2026-06-30").map((x) => x.date)).toEqual(["2026-04-05", "2026-06-05"]);
  expect(nextDue(late, "2026-02-21")).toBe("2026-04-05");
  // with an end
  expect(nextDue(rec({ months: 2, end: "2026-08-01" }), "2026-07-10")).toBeUndefined();
});

test("Finance: monthly and yearly items unchanged", () => {
  const m = rec({});
  expect(everyLabel(m)).toBe("Every month");
  expect(dueDates(m, "2026-03-31").map((x) => x.date)).toEqual(["2026-01-10", "2026-02-10", "2026-03-10"]);
  expect(nextDue(m, "2026-03-10")).toBe("2026-04-10");
  const y = rec({ every: "year", month: 3, start: "2026-03-10" });
  expect(monthsApart(y)).toBe(12);
  expect(dueDates(y, "2028-04-01").map((x) => x.key)).toEqual(["2026", "2027", "2028"]);
  expect(nextDue(y, "2026-03-10")).toBe("2027-03-10");
});
