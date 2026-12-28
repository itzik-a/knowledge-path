import { describe, expect, it } from "vitest";
import { calcAnswer, currencyAnswer, currencyQuery, evaluate, fmtNum, unitAnswer } from "../shared/calc.ts";

const calc = (q: string) => calcAnswer(q)?.copy;

describe("the calculator", () => {
  it("does arithmetic with precedence and parentheses", () => {
    expect(calc("2+3*4")).toBe("14");
    expect(calc("(2+3)*4")).toBe("20");
    expect(calc("2^10")).toBe("1024");
    expect(calc("2**3")).toBe("8");
    expect(calc("-3 + 5")).toBe("2");
    expect(calc("10 / 4")).toBe("2.5");
    expect(calc("12.5 × 3")).toBe("37.5");
    expect(calc("12 x 3")).toBe("36");
    expect(calc("7 ÷ 2")).toBe("3.5");
    expect(calc("2(3+4)")).toBe("14");
  });
  it("shows ** as a power, not two times signs", () => {
    expect(calcAnswer("2**3")?.sub).toBe("2^3");
    expect(calcAnswer("2**3")?.line).toBe("2^3 = 8");
  });
  it("puts a minus sign below powers, as in maths", () => {
    expect(calc("-2^2")).toBe("-4");
    expect(calc("(-2)^2")).toBe("4");
    expect(calc("2^-1")).toBe("0.5");
    expect(calc("3 * -2")).toBe("-6");
    expect(calc("2^3^2")).toBe("512");
    expect(calc("-3 + 5")).toBe("2");
    expect(calc("sin -30")).toBe("-0.5");
  });
  it("hides float noise", () => {
    expect(calc("0.1+0.2")).toBe("0.3");
    expect(calc("1/3")).toBe("0.3333333333");
  });
  it("reads percentages like a person would", () => {
    expect(calc("15% of 340")).toBe("51");
    expect(calc("340 + 17%")).toBe("397.8");
    expect(calc("200 - 10%")).toBe("180");
    expect(calc("50% * 30")).toBe("15");
  });
  it("adds percentages to percentages", () => {
    expect(calcAnswer("10%+5%")?.title).toBe("15%");
    expect(calc("10% + 5%")).toBe("15%");
    expect(calc("20% - 5%")).toBe("15%");
    expect(calc("10% + 5")).toBe("5.1");
    expect(calc("2 * 10%")).toBe("0.2");
    expect(calcAnswer("50%")).toBeNull();
  });
  it("reads commas, k, functions and π", () => {
    expect(calc("1,200 * 2")).toBe("2400");
    expect(calc("5k / 4")).toBe("1250");
    expect(calc("sqrt 16")).toBe("4");
    expect(calc("sqrt(2)*sqrt(2)")).toBe("2");
    expect(calc("2pi")).toBe(String(Number((2 * Math.PI).toPrecision(10))));
    expect(calc("round(2.6)")).toBe("3");
  });
  it("shows thousands commas but copies plain", () => {
    const a = calcAnswer("1000*1000")!;
    expect(a.title).toBe("1,000,000");
    expect(a.copy).toBe("1000000");
    expect(a.line).toBe("1000 × 1000 = 1,000,000");
  });
  it("isn't an answer for a lone number, words, dates or phone numbers", () => {
    expect(calcAnswer("2026")).toBeNull();
    expect(calcAnswer("hello world")).toBeNull();
    expect(calcAnswer("2026-12-11")).toBeNull();
    expect(calcAnswer("2024-12")).toBeNull();
    expect(calcAnswer("2024-03")).toBeNull();
    expect(calcAnswer("1939-1945")).toBeNull();
    expect(calcAnswer("1939–1945")).toBeNull();
    expect(calcAnswer("11/12/2026")).toBeNull();
    expect(calcAnswer("054-1234567")).toBeNull();
    expect(calcAnswer("1.2.3")).toBeNull();
    expect(calcAnswer("2 +")).toBeNull();
    expect(calcAnswer("buy 2 milk")).toBeNull();
  });
  it("still does sums that only look a little like dates", () => {
    expect(calc("2024-13")).toBe("2011");
    expect(calc("1200-12")).toBe("1188");
    expect(calc("2000-1500")).toBe("500");
    expect(calc("2024 - 12")).toBe("2012");
  });
  it("keeps calculating when more is taken away", () => {
    expect(calc("20000-11000-4800")).toBe("4200");
    for (const [q, r] of [["20000-11000-4", "8996"], ["20000-11000-48", "8952"], ["20000-11000-480", "8520"]]) expect(calc(q)).toBe(r);
    expect(calc("20000-11000-4800-1200-300")).toBe("2700");
    expect(calc("5000-3000-2500")).toBe("-500");
    expect(calc("1000-50-20")).toBe("930");
    expect(calc("2000-50-20")).toBe("1930");
    expect(calc("50-20-10")).toBe("20");
    expect(calc("90/3/10")).toBe("3");
    expect(calc("2000 - 10 - 20")).toBe("1970");
  });
  it("still knows longer dates, phone numbers and ISBNs", () => {
    for (const q of ["28-12-2026", "12-28-2026", "2026-1-5", "28.12.26", "054-123-4567", "03-123-4567", "212-555-0123",
      "1-800-555-0123", "972-54-1234567", "972-54-123-4567", "978-0-14-044913-6"]) expect(calcAnswer(q), q).toBeNull();
  });
  it("counts operations", () => {
    expect(evaluate("5")?.ops).toBe(0);
    expect(evaluate("5+1")?.ops).toBe(1);
  });
  it("formats big and small numbers", () => {
    expect(fmtNum(1e20)).toBe("1e+20");
    expect(fmtNum(-0)).toBe("0");
  });
});

describe("units", () => {
  it("converts with in / to", () => {
    expect(unitAnswer("5 km in mi")?.title).toBe("3.107 mi");
    expect(unitAnswer("350f to c")?.title).toBe("176.7 °C");
    expect(unitAnswer("350 °F in °C")?.title).toBe("176.7 °C");
    expect(unitAnswer("100 degrees c in f")?.title).toBe("212 °F");
    expect(unitAnswer("70 kg in lbs")?.title).toBe("154.3 lb");
    expect(unitAnswer("100 km/h in mph")?.title).toBe("62.14 mph");
    expect(unitAnswer("3 tb in gb")?.title).toBe("3,000 GB");
    expect(unitAnswer("1 1/2 cups in ml")?.title).toBe("360 ml");
    expect(unitAnswer("½ cup in tbsp")?.title).toBe("8 tbsp");
    expect(unitAnswer("2 dunams in m2")?.title).toBe("2,000 m²");
    expect(unitAnswer("90 min in hours")?.title).toBe("1.5 h");
    expect(unitAnswer("6 ft in cm")?.title).toBe("182.9 cm");
  });
  it("goes to the other system when no unit is asked", () => {
    expect(unitAnswer("5 km")?.title).toBe("3.107 mi");
    expect(unitAnswer("10 miles")?.title).toBe("16.09 km");
    expect(unitAnswer("180 c")?.title).toBe("356 °F");
    expect(unitAnswer("1 cup")?.title).toBe("240 ml");
  });
  it("says one cup, not one cups", () => {
    expect(unitAnswer("1 cup")?.sub).toBe("1 cup in ml");
    expect(unitAnswer("240 ml in cups")?.title).toBe("1 cup");
    expect(unitAnswer("480 ml in cups")?.title).toBe("2 cups");
    expect(unitAnswer("120 ml in cups")?.title).toBe("0.5 cups");
    expect(unitAnswer("24 hours in days")?.title).toBe("1 day");
    expect(unitAnswer("36 hours in days")?.title).toBe("1.5 days");
    expect(unitAnswer("1 pint in cups")?.line).toBe("1 pint = 1.972 cups");
    expect(unitAnswer("4 dunams in acres")?.title).toBe("0.9884 acres");
  });
  it("weighs a cup by what's in it", () => {
    expect(unitAnswer("2 cups flour in g")?.title).toBe("250 g");
    expect(unitAnswer("2 cups flour in g")?.sub).toContain("flour");
    expect(unitAnswer("100 ml in g")?.title).toBe("100 g");
    expect(unitAnswer("2 cups zzzunknown in g")).toBeNull();
  });
  it("isn't an answer for other things", () => {
    expect(unitAnswer("5")).toBeNull();
    expect(unitAnswer("5 km in kg")).toBeNull();
    expect(unitAnswer("3 days")).toBeNull();
    expect(unitAnswer("2 eggs")).toBeNull();
    expect(unitAnswer("buy 2 kg apples")).toBeNull();
  });
});

const RATES = { USD: 1.05, ILS: 3.9, GBP: 0.83 };

describe("currency", () => {
  it("reads codes, symbols and names", () => {
    expect(currencyQuery("100 usd in ils")).toEqual({ amount: 100, from: "USD", to: "ILS" });
    expect(currencyQuery("₪250 in $")).toEqual({ amount: 250, from: "ILS", to: "USD" });
    expect(currencyQuery("$12")).toEqual({ amount: 12, from: "USD", to: "ILS" });
    expect(currencyQuery("50 eur")).toEqual({ amount: 50, from: "EUR", to: "ILS" });
    expect(currencyQuery("12.5 dollars to shekels")).toEqual({ amount: 12.5, from: "USD", to: "ILS" });
    expect(currencyQuery("1,000 nis")).toEqual({ amount: 1000, from: "ILS", to: "USD" });
    expect(currencyQuery("20$")).toEqual({ amount: 20, from: "USD", to: "ILS" });
    expect(currencyQuery("$12*3")).toEqual({ amount: 36, from: "USD", to: "ILS" });
  });
  it("isn't a currency for other things", () => {
    expect(currencyQuery("100")).toBeNull();
    expect(currencyQuery("5 km")).toBeNull();
    expect(currencyQuery("100 usd in km")).toBeNull();
  });
  it("converts through the euro", () => {
    const a = currencyAnswer({ amount: 100, from: "USD", to: "ILS" }, RATES, "2026-12-11")!;
    expect(a.title).toBe("₪371.43");
    expect(a.copy).toBe("371.43");
    expect(a.sub).toContain("1 USD = 3.7143 ILS");
    expect(currencyAnswer({ amount: 10, from: "EUR", to: "GBP" }, RATES)?.title).toBe("£8.30");
    expect(currencyAnswer({ amount: 10, from: "XXX", to: "GBP" }, RATES)).toBeNull();
  });
});

describe("inches, written in", () => {
  it("are told apart from the word before the unit", () => {
    expect(unitAnswer("5 in to cm")?.title).toBe("12.7 cm");
    expect(unitAnswer("10 in in cm")?.title).toBe("25.4 cm");
    expect(unitAnswer("5 km in mi")?.title).toMatch(/mi/);
    expect(unitAnswer("5 km in the morning")).toBeNull();
  });
});
