import { describe, expect, it } from "vitest";
import { offsetMin, readClock, timeAnswer, zoneOf } from "../shared/timezones.ts";

// 2026-12-11 10:30 in Israel (UTC+2): New York UTC−5, London UTC, Tokyo UTC+9
const NOW = new Date(Date.UTC(2026, 11, 11, 8, 30));
const HERE = "Asia/Jerusalem";
const ask = (q: string) => timeAnswer(q, NOW, HERE);

describe("places", () => {
  it("knows short names, cities and every zone's own city", () => {
    expect(zoneOf("NY")).toBe("America/New_York");
    expect(zoneOf("Tel Aviv")).toBe("Asia/Jerusalem");
    expect(zoneOf("pst")).toBe("America/Los_Angeles");
    expect(zoneOf("Kolkata")).toBe("Asia/Kolkata");
    expect(zoneOf("são paulo")).toBe("America/Sao_Paulo");
    expect(zoneOf("nairobi")).toBe("Africa/Nairobi");
    expect(zoneOf("dinner")).toBeNull();
  });
  it("gives offsets in minutes", () => {
    expect(offsetMin("Asia/Tokyo", NOW.getTime())).toBe(540);
    expect(offsetMin("America/New_York", NOW.getTime())).toBe(-300);
    expect(offsetMin("Asia/Kolkata", NOW.getTime())).toBe(330);
  });
});

describe("clock times", () => {
  it("reads am/pm, 24-hour, noon and midnight", () => {
    expect(readClock("3pm")).toBe(900);
    expect(readClock("3:30 PM")).toBe(930);
    expect(readClock("12am")).toBe(0);
    expect(readClock("12pm")).toBe(720);
    expect(readClock("15:00")).toBe(900);
    expect(readClock("noon")).toBe(720);
    expect(readClock("15")).toBeNull();
    expect(readClock("25:00")).toBeNull();
  });
});

describe("time answers", () => {
  it("tells the time somewhere now", () => {
    const a = ask("time in tokyo")!;
    expect(a.title).toBe("17:30");
    expect(a.sub).toContain("Tokyo is 7 h ahead of you");
    expect(a.sub).toContain("UTC+9");
    expect(ask("Tokyo time")?.copy).toBe("17:30");
    expect(ask("what time is it in london?")?.title).toBe("08:30");
    expect(ask("now in utc")?.title).toBe("08:30");
    expect(ask("time in india")?.title).toBe("14:00");
  });
  it("names the day when it isn't today here", () => {
    const a = timeAnswer("time in auckland", new Date(Date.UTC(2026, 11, 11, 20, 0)), HERE)!;
    expect(a.title).toBe("09:00 Sat");
    expect(a.sub).toContain("Sat 12 Dec");
  });
  it("converts a time from one place to another", () => {
    const a = ask("3pm ny in tel aviv")!;
    expect(a.title).toBe("22:00 in Tel Aviv");
    expect(a.sub).toContain("15:00 in New York");
    expect(a.copy).toBe("22:00");
    expect(ask("15:00 london to israel")?.title).toBe("17:00 in Israel");
    expect(ask("11pm ny in tokyo")?.title).toBe("13:00 Sat in Tokyo");
  });
  it("converts from here, and to here", () => {
    expect(ask("9am in london")?.title).toBe("07:00 in London");
    const b = ask("3pm tokyo")!;
    expect(b.title).toBe("08:00 here");
    expect(b.sub).toContain("Tokyo is 7 h ahead of you");
  });
  it("isn't an answer for other things", () => {
    expect(ask("dinner time")).toBeNull();
    expect(ask("time")).toBeNull();
    expect(ask("3pm")).toBeNull();
    expect(ask("15 tokyo")).toBeNull();
    expect(ask("london")).toBeNull();
    expect(ask("2+2")).toBeNull();
  });
});
