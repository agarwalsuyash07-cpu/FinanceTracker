import { describe, expect, it } from "vitest";
import { dayLabel, fromIstInput, istDayKey, istTime, monthRange, toIstInput, shortDate } from "./dates";

describe("IST dates", () => {
  it("keys a timestamp by its IST calendar day", () => {
    expect(istDayKey("2026-11-30T14:40:46Z")).toBe("2026-11-30");
    expect(istDayKey("2026-11-30T18:45:00Z")).toBe("2026-12-01");
  });
  it("formats IST time as 24h HH:MM", () => {
    expect(istTime("2026-11-24T15:26:22Z")).toBe("20:56");
  });
  it("labels today, yesterday, then weekday + date", () => {
    const now = new Date("2026-12-01T06:00:00Z");
    expect(dayLabel("2026-12-01", now)).toBe("Today");
    expect(dayLabel("2026-11-30", now)).toBe("Yesterday");
    expect(dayLabel("2026-11-24", now)).toBe("Tue 24 Nov");
  });
  it("round-trips a datetime-local value in IST", () => {
    expect(toIstInput("2026-11-24T15:26:22Z")).toBe("2026-11-24T20:56");
    expect(fromIstInput("2026-11-24T20:56")).toBe("2026-11-24T15:26:00.000Z");
  });
  it("gives a month's IST bounds as UTC instants", () => {
    expect(monthRange("2026-11")).toEqual(["2026-10-31T18:30:00.000Z", "2026-11-30T18:30:00.000Z"]);
    expect(monthRange("2026-12")[1]).toBe("2026-12-31T18:30:00.000Z");
  });
});

describe("shortDate", () => {
  it("drops the year when it's this year", () => {
    expect(shortDate("2026-12-18", "2026-12-02")).toBe("18 Dec");
    expect(shortDate("2027-10-15", "2026-12-02")).toBe("15 Oct 2027");
  });
});
