import { describe, expect, it } from "vitest";
import { limitsText, warningText } from "./workload-text";

const week = (w: string) => ({ week: w, shifts: 9, hours: 30, over: true });

describe("the limits in words", () => {
  const t = { maxShiftsPerWeek: 7, longRunDays: 6, mentorMaxShiftsPerWeek: 7, mentorLongRunDays: 6 };
  it("says them once when members and mentors share them, and mentors' only to those who see mentors", () => {
    expect(limitsText(t, true)).toBe("over 7 shifts in a week, or 6 or more days in a row");
    expect(limitsText({ ...t, mentorMaxShiftsPerWeek: 4, mentorLongRunDays: 0 }, true)).toBe(
      "over 7 shifts in a week, or 6 or more days in a row for members; over 4 shifts in a week for mentors",
    );
    expect(limitsText({ ...t, mentorMaxShiftsPerWeek: 4 }, false)).toBe("over 7 shifts in a week, or 6 or more days in a row");
  });
});

describe("workload warnings in words", () => {
  it("names the count of heavy weeks and the longest run, or nothing", () => {
    expect(warningText({ overWeeks: [], longRuns: [] }, 7)).toBeNull();
    expect(warningText({ overWeeks: [week("2027-01-18")], longRuns: [] }, 7)).toBe("1 week over 7 shifts");
    expect(
      warningText(
        {
          overWeeks: [week("2027-01-18"), week("2027-01-25")],
          longRuns: [
            { from: "2027-01-14", to: "2027-01-19", days: 6 },
            { from: "2027-03-11", to: "2027-03-23", days: 13 },
          ],
        },
        7,
      ),
    ).toBe("2 weeks over 7 shifts · 13 days in a row from Thu, Mar 11");
  });
});
