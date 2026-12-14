// Finance: expenses split into recurring (recurring items, loan payments) and one-off (lib/finance.ts).
import { expect, test } from "vitest";
import { byCategory, isRecurringTxn, monthSum, recurringIn, recurringMonthly, recurringNotIn } from "../src/finance/lib/finance";
import { seedState } from "../src/finance/seed";
import type { AppState, Recurring, Txn } from "../src/finance/types";

const txn = (t: Partial<Txn>): Txn => ({ id: Math.random().toString(36), kind: "expense", date: "2026-12-05", amount: 100, currency: "ILS", categoryId: "food", updatedAt: 1, ...t });
const rec = (r: Partial<Recurring>): Recurring => ({ id: "rent", kind: "expense", amount: 4000, currency: "ILS", categoryId: "home", every: "month", day: 1, start: "2026-01-01", updatedAt: 1, ...r });

const state = (txns: Txn[], recurring: Recurring[] = []): AppState => ({
  ...seedState(), sources: [], snapshots: [], loans: [], txns, recurring,
  settings: { ...seedState().settings, display: "ILS", usdIls: 3.5 },
});

test("Finance: recurring and one-off expenses in a month", () => {
  const s = state([
    txn({ amount: 4000, recurringId: "rent", categoryId: "home", note: "Rent" }),
    txn({ amount: 50, recurringId: "netflix", categoryId: "fun", currency: "USD" }),
    txn({ amount: 1200, loanId: "car", categoryId: "loan" }),
    txn({ amount: 300 }),
    txn({ amount: 200, plan: { id: "tv", part: 1, parts: 10, total: 2000 }, categoryId: "home" }),
    txn({ kind: "income", amount: 20000, recurringId: "salary" }),
    txn({ amount: 999, recurringId: "rent", date: "2026-11-01" }),
  ], [rec({}), rec({ id: "netflix", amount: 50, currency: "USD" }), rec({ id: "insurance", amount: 2400, every: "year", month: 3 }), rec({ id: "salary", kind: "income", amount: 20000 })]);

  expect(isRecurringTxn({ recurringId: "x" })).toBe(true);
  expect(isRecurringTxn({ loanId: "x" })).toBe(true);
  expect(isRecurringTxn({})).toBe(false);

  const m = monthSum(s, "2026-12");
  expect(m.expense).toBe(4000 + 175 + 1200 + 300 + 200);
  expect(m.recurring).toBe(4000 + 175 + 1200); // a purchase in payments and recurring income don't count
  expect(m.income).toBe(20000);

  const rows = recurringIn(s, "2026-12");
  expect(rows.map((r) => [r.key, r.total, r.count])).toEqual([["r:rent", 4000, 1], ["l:car", 1200, 1], ["r:netflix", 175, 1]]);
  expect(rows[0].kind === "recurring" && rows[0].item?.id).toBe("rent");
  expect(rows[1].kind === "loan" && rows[1].loan).toBeUndefined(); // no such loan: still listed

  // the yearly insurance made no payment in December; income items are never listed
  expect(recurringNotIn(s, "2026-12").map((r) => r.id)).toEqual(["insurance"]);
  // an item that ends before the month, or starts after it, isn't listed
  const ended = state([], [rec({ end: "2026-10-31" }), rec({ id: "later", start: "2027-01-01" })]);
  expect(recurringNotIn(ended, "2026-12")).toEqual([]);

  expect(byCategory(s, "2026-12", "expense", "oneoff").map((r) => [r.categoryId, r.total])).toEqual([["food", 300], ["home", 200]]);
  expect(byCategory(s, "2026-12", "expense", "recurring").map((r) => r.categoryId)).toEqual(["home", "loan", "fun"]);
});

test("Finance: what recurring expenses cost in an average month", () => {
  const s = state([], [
    rec({}),
    rec({ id: "water", amount: 300, months: 2 }),
    rec({ id: "insurance", amount: 2400, every: "year", month: 3 }),
    rec({ id: "old", amount: 999, end: "2026-01-31" }),
    rec({ id: "salary", kind: "income", amount: 20000 }),
  ]);
  expect(recurringMonthly(s, "2026-12-14")).toBe(4000 + 150 + 200);
});
