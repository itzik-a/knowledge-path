import { describe, expect, it } from "vitest";
import { expenseQuery, guessCategory, typedAmount } from "../shared/expense.ts";

describe("expenseQuery", () => {
  it("reads a verb, an amount, a currency and what it was for", () => {
    expect(expenseQuery("spent 45 coffee")).toEqual({ amount: 45, currency: "ILS", note: "coffee" });
    expect(expenseQuery("paid $12.50 for lunch")).toEqual({ amount: 12.5, currency: "USD", note: "lunch" });
    expect(expenseQuery("expense 120 ils electricity")).toEqual({ amount: 120, currency: "ILS", note: "electricity" });
    expect(expenseQuery("spent 1,200 on rent")).toEqual({ amount: 1200, currency: "ILS", note: "rent" });
    expect(expenseQuery("spent 30")).toEqual({ amount: 30, currency: "ILS", note: "" });
    expect(expenseQuery("שילמתי 45 ש״ח קפה")).toEqual({ amount: 45, currency: "ILS", note: "קפה" });
  });
  it("takes a currency sign and a note without a verb", () => {
    expect(expenseQuery("₪45 coffee")).toEqual({ amount: 45, currency: "ILS", note: "coffee" });
    expect(expenseQuery("45₪ coffee")).toEqual({ amount: 45, currency: "ILS", note: "coffee" });
    expect(expenseQuery("$12 lunch")).toEqual({ amount: 12, currency: "USD", note: "lunch" });
  });
  it("isn't an expense for other things", () => {
    expect(expenseQuery("$12")).toBeNull();
    expect(expenseQuery("45 coffee")).toBeNull();
    expect(expenseQuery("spent the day reading")).toBeNull();
    expect(expenseQuery("100 usd in ils")).toBeNull();
    expect(expenseQuery("spent 0 coffee")).toBeNull();
  });
});

const CATS = [
  { id: "c-groceries", name: "Groceries" }, { id: "c-eating", name: "Eating out" }, { id: "c-transport", name: "Transport" },
  { id: "c-health", name: "Health" }, { id: "c-pets", name: "Pet food" }, { id: "c-expense-other", name: "Other" },
];

describe("guessCategory", () => {
  it("follows the last expense with the same note, then its first word", () => {
    const past = [{ note: "Coffee", categoryId: "c-groceries" }, { note: "coffee", categoryId: "c-eating" }];
    expect(guessCategory("coffee", CATS, past)).toBe("c-groceries");
    expect(guessCategory("coffee beans", CATS, past)).toBe("c-groceries");
  });
  it("falls back to keywords, then a category's name, then Other", () => {
    expect(guessCategory("lunch with Dana", CATS, [])).toBe("c-eating");
    expect(guessCategory("taxi home", CATS, [])).toBe("c-transport");
    expect(guessCategory("סופר", CATS, [])).toBe("c-groceries");
    expect(guessCategory("food for the dog", CATS, [])).toBe("c-pets");
    expect(guessCategory("something odd", CATS, [])).toBe("c-expense-other");
    expect(guessCategory("", CATS, [])).toBe("c-expense-other");
  });
  it("matches keywords as whole words, the longest first", () => {
    const all = ["c-eating", "c-groceries", "c-transport", "c-bills", "c-health", "c-travel", "c-education", "c-expense-other"].map((id) => ({ id, name: id }));
    expect(guessCategory("סופר פארם", all, [])).toBe("c-health");
    expect(guessCategory("gas bill", all, [])).toBe("c-bills");
    expect(guessCategory("watermelon", all, [])).toBe("c-expense-other");
    expect(guessCategory("training", all, [])).toBe("c-expense-other");
    expect(guessCategory("facebook ads", all, [])).toBe("c-expense-other");
    expect(guessCategory("booking.com", all, [])).toBe("c-travel");
    expect(guessCategory("two books", all, [])).toBe("c-education");
    expect(guessCategory("בסופר", all, [])).toBe("c-groceries");
    expect(guessCategory("מספר", all, [])).toBe("c-expense-other");
    expect(guessCategory("coffee, cake", all, [])).toBe("c-eating");
  });
  it("ignores a past category that's gone", () => {
    expect(guessCategory("coffee", CATS, [{ note: "coffee", categoryId: "c-deleted" }])).toBe("c-eating");
  });
});

describe("a decimal comma", () => {
  it("is part of the amount", () => {
    expect(expenseQuery("spent 12,50 coffee")).toMatchObject({ amount: 12.5, note: "coffee" });
    expect(expenseQuery("spent 1,250 rent")).toMatchObject({ amount: 1250, note: "rent" });
    expect([..."12,50|1,234|1,234.50|1.234,50|₪1 000|.5|-7|.|".split("|")].map(typedAmount)).toEqual([12.5, 1234, 1234.5, 1234.5, 1000, 0.5, -7, NaN, NaN]);
  });
});
