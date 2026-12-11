import { describe, expect, it } from "vitest";
import { periodLabel, periodLength, periodOf, periodYears } from "../shared/periods.ts";

const years = (v: unknown) => { const p = periodOf(v); return p ? [p.start, p.end] : undefined; };

describe("periods", () => {
  it("reads one year", () => {
    expect(years(1914)).toEqual([1914, 1914]);
    expect(years("1914")).toEqual([1914, 1914]);
    expect(years("427 BC")).toEqual([-427, -427]);
    expect(years(-427)).toEqual([-427, -427]);
    expect(years("c. 1450")).toEqual([1450, 1450]);
    expect(years("1789-07-14")).toEqual([1789, 1789]);
  });

  it("reads ranges", () => {
    expect(years("1789–1799")).toEqual([1789, 1799]);
    expect(years("1789-1799")).toEqual([1789, 1799]);
    expect(years("1789 - 1799")).toEqual([1789, 1799]);
    expect(years("1789 to 1799")).toEqual([1789, 1799]);
    expect(years("27 BC–476")).toEqual([-27, 476]);
    expect(years("27 BC – AD 476")).toEqual([-27, 476]);
    expect(years("427–347 BC")).toEqual([-427, -347]);
    expect(years("-427–-347")).toEqual([-427, -347]);
    expect(years("1799–1789")).toEqual([1789, 1799]);
    expect(years("1948–present")?.[0]).toBe(1948);
    expect(years("1948–present")?.[1]).toBe(new Date().getFullYear());
  });

  it("reads an end year written short", () => {
    expect(years("1914–18")).toEqual([1914, 1918]);
    expect(years("1939-45")).toEqual([1939, 1945]);
    expect(years("1878–9")).toEqual([1878, 1879]);
    expect(years("1998–02")).toEqual([1998, 2002]);
    expect(years("c. 1450–90")).toEqual([1450, 1490]);
    // not a short year: an era, a century, BC
    expect(years("427–347 BC")).toEqual([-427, -347]);
    expect(years("5–3rd century BC")).toEqual([-500, -201]);
    expect(years("27 BC–14")).toEqual([-27, 14]);
  });

  it("reads centuries and decades", () => {
    expect(years("19th century")).toEqual([1801, 1900]);
    expect(years("5th century BC")).toEqual([-500, -401]);
    expect(years("1st century BC")).toEqual([-100, -1]);
    expect(years("5th–3rd century BC")).toEqual([-500, -201]);
    expect(years("5–3rd century BC")).toEqual([-500, -201]);
    expect(years("15th–16th centuries")).toEqual([1401, 1600]);
    expect(years("1960s")).toEqual([1960, 1969]);
    expect(years("1800s")).toEqual([1800, 1899]);
    expect(years("1st century BC to 1st century AD")).toEqual([-100, 100]);
  });

  it("refuses what isn't a period", () => {
    for (const v of ["", "soon", "the Renaissance", "1789–later", 0, null, undefined, true]) expect(periodOf(v)).toBeUndefined();
  });

  it("keeps the text and writes the years back", () => {
    expect(periodOf(" 5th century  BC ")?.text).toBe("5th century BC");
    expect(periodYears({ start: -427, end: -347 })).toBe("427–347 BC");
    expect(periodYears({ start: -27, end: 476 })).toBe("27 BC–476");
    expect(periodYears({ start: 1914, end: 1914 })).toBe("1914");
    expect(periodLength({ start: 1789, end: 1799 })).toBe("11 years");
    expect(periodLength({ start: -1, end: 1 })).toBe("2 years");
    expect(periodLength({ start: -27, end: 476 })).toBe("about 500 years");
    expect(periodLength({ start: 1914, end: 1914 })).toBe("a year");
    expect(periodLabel(periodOf("1500–present")!)).toBe("1500–present");
    expect(periodLabel(periodOf("1500–1600")!)).toBe("1500–1600");
  });
});
