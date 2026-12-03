import { describe, expect, it } from "vitest";
import { byWeek, dayList, shortDate, weekLabel } from "./by-week";

describe("gap lists by week", () => {
  it("groups by the Monday of each date's week, soonest first, in date order within a week", () => {
    const days = ["2027-01-14", "2027-01-09", "2027-01-11", "2027-01-17", "2027-01-18"];
    expect(byWeek(days, (d) => d)).toEqual([
      { monday: "2027-01-04", items: ["2027-01-09"] }, // a Saturday
      { monday: "2027-01-11", items: ["2027-01-11", "2027-01-14", "2027-01-17"] }, // Sunday ends the week
      { monday: "2027-01-18", items: ["2027-01-18"] },
    ]);
    expect(byWeek([], (d: string) => d)).toEqual([]);
  });

  it("labels weeks and days without the year, naming the month only where it changes", () => {
    expect(weekLabel("2027-01-11")).toBe("Week of Jan 11");
    expect(dayList(["2027-01-11", "2027-01-12", "2027-01-14"], "2027-01-11")).toBe("Mon 11, Tue 12, Thu 14");
    expect(dayList(["2027-03-29", "2027-04-01"], "2027-03-29")).toBe("Mon 29, Thu Apr 1");
    expect(shortDate("2027-01-09")).toBe("Sat, Jan 9");
  });
});
