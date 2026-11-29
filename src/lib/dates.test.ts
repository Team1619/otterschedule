import { describe, expect, it } from "vitest";
import { expandDateRange, formatTime, isDateOnly, parseDateOnly, weekdayOf, zonedDate, zonedTimeToUtc } from "./dates";

const TZ = "America/Denver";

describe("dates", () => {
  it("validates calendar dates", () => {
    expect(isDateOnly("2027-03-14")).toBe(true);
    expect(isDateOnly("2027-02-30")).toBe(false);
    expect(isDateOnly("2027-3-14")).toBe(false);
  });

  it("reads weekdays from DATE values without time-zone drift", () => {
    expect(weekdayOf(parseDateOnly("2027-01-09"))).toBe(6); // kickoff, Saturday
    expect(weekdayOf(parseDateOnly("2027-03-17"))).toBe(3); // spring-break Wednesday
  });

  it("expands ranges inclusively", () => {
    const days = expandDateRange(parseDateOnly("2027-03-15"), parseDateOnly("2027-03-19"));
    expect(days).toHaveLength(5);
    expect(expandDateRange(parseDateOnly("2027-03-19"), parseDateOnly("2027-03-15"))).toHaveLength(0);
  });

  it("converts Denver wall-clock times to UTC across the Mar 14, 2027 DST change", () => {
    // MST (UTC-7) before, MDT (UTC-6) from 2 am Sunday Mar 14.
    expect(zonedTimeToUtc("2027-03-13", "18:00", TZ).toISOString()).toBe("2027-03-14T01:00:00.000Z");
    expect(zonedTimeToUtc("2027-03-14", "13:00", TZ).toISOString()).toBe("2027-03-14T19:00:00.000Z");
    expect(zonedTimeToUtc("2027-03-14", "16:00", TZ).toISOString()).toBe("2027-03-14T22:00:00.000Z");
    expect(zonedTimeToUtc("2027-03-15", "09:00", TZ).toISOString()).toBe("2027-03-15T15:00:00.000Z");
    // The 4–9 pm shift is still 5 hours long on the day the clocks change.
    const start = zonedTimeToUtc("2027-03-14", "16:00", TZ).getTime();
    const end = zonedTimeToUtc("2027-03-14", "21:00", TZ).getTime();
    expect((end - start) / 3_600_000).toBe(5);
  });

  it("handles the end-of-season dates (MDT) and winter dates (MST)", () => {
    expect(zonedTimeToUtc("2027-04-26", "18:00", TZ).toISOString()).toBe("2027-04-27T00:00:00.000Z");
    expect(zonedTimeToUtc("2026-12-01", "00:00", TZ).toISOString()).toBe("2026-12-01T07:00:00.000Z");
  });

  it("reads the local date of an instant", () => {
    expect(zonedDate(new Date("2026-12-29T06:59:59Z"), TZ)).toBe("2026-12-28");
    expect(zonedDate(new Date("2026-12-01T07:00:00Z"), TZ)).toBe("2026-12-01");
  });

  it("formats times for people", () => {
    expect(formatTime("18:00")).toBe("6:00 pm");
    expect(formatTime("12:00")).toBe("12:00 pm");
    expect(formatTime("09:00")).toBe("9:00 am");
  });
});
