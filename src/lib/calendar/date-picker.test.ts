import { describe, expect, it } from "vitest";
import { clamp, dayName, monthName, moveFocus, pickerGrid, pickerMonths, startDay, weekOfDate } from "./date-picker";

// A season from Saturday, January 9 to Sunday, April 25, 2027.
const season = { min: "2027-01-09", max: "2027-04-25" };

describe("week picker", () => {
  it("lists every month the season touches", () => {
    expect(pickerMonths(season)).toEqual(["2027-01-01", "2027-02-01", "2027-03-01", "2027-04-01"]);
    expect(pickerMonths({ min: "2026-12-30", max: "2027-01-02" })).toEqual(["2026-12-01", "2027-01-01"]);
  });

  it("lays a month out Monday first, leaving the neighbouring months' days blank", () => {
    const jan = pickerGrid("2027-01-01");
    expect(jan[0]).toEqual([null, null, null, null, "2027-01-01", "2027-01-02", "2027-01-03"]); // Jan 1, 2027 is a Friday
    expect(jan.at(-1)).toEqual(["2027-01-25", "2027-01-26", "2027-01-27", "2027-01-28", "2027-01-29", "2027-01-30", "2027-01-31"]);
    expect(jan.flat().filter(Boolean)).toHaveLength(31);
    expect(pickerGrid("2027-02-01").flat().filter(Boolean)).toHaveLength(28);
  });

  it("goes to the Monday of the picked day's week", () => {
    expect(weekOfDate("2027-02-20")).toBe("2027-02-15"); // a Saturday
    expect(weekOfDate("2027-02-21")).toBe("2027-02-15"); // a Sunday
    expect(weekOfDate("2027-02-15")).toBe("2027-02-15");
  });

  it("moves by day, week, week edge and month, never out of the season", () => {
    expect(moveFocus("2027-02-10", "ArrowRight", season)).toBe("2027-02-11");
    expect(moveFocus("2027-02-10", "ArrowLeft", season)).toBe("2027-02-09");
    expect(moveFocus("2027-02-10", "ArrowDown", season)).toBe("2027-02-17");
    expect(moveFocus("2027-02-10", "ArrowUp", season)).toBe("2027-02-03");
    expect(moveFocus("2027-02-10", "Home", season)).toBe("2027-02-08"); // Monday
    expect(moveFocus("2027-02-10", "End", season)).toBe("2027-02-14"); // Sunday
    expect(moveFocus("2027-02-10", "PageDown", season)).toBe("2027-03-10");
    expect(moveFocus("2027-03-31", "PageUp", season)).toBe("2027-02-28"); // February is shorter
    expect(moveFocus("2027-01-09", "ArrowLeft", season)).toBe("2027-01-09");
    expect(moveFocus("2027-01-12", "ArrowUp", season)).toBe("2027-01-09");
    expect(moveFocus("2027-04-20", "PageDown", season)).toBe("2027-04-25");
  });

  it("opens on the shown week's first day in the season", () => {
    expect(startDay("2027-02-15", season)).toBe("2027-02-15");
    expect(startDay("2027-01-04", season)).toBe("2027-01-09"); // kickoff week starts on Saturday
    expect(startDay("2026-12-07", season)).toBe("2027-01-09");
    expect(clamp("2027-06-01", season)).toBe("2027-04-25");
  });

  it("names each day in full for screen readers", () => {
    const none = { signedUp: false, today: false, selectedWeek: false, outside: false };
    expect(dayName("2027-01-09", { ...none, signedUp: true })).toBe("Saturday, January 9, signed up");
    expect(dayName("2027-02-16", { ...none, today: true, selectedWeek: true })).toBe("Tuesday, February 16, today, the week shown");
    expect(dayName("2027-01-05", { ...none, outside: true })).toBe("Tuesday, January 5, outside the season");
    expect(monthName("2027-03-01")).toBe("March 2027");
  });
});
