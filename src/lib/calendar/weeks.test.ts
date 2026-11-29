import { describe, expect, it } from "vitest";
import { parseDateOnly } from "@/lib/dates";
import { iso, monthGrid, mondayOf, pickDate, weekDays } from "./weeks";

const season = { startDate: parseDateOnly("2027-01-09"), endDate: parseDateOnly("2027-05-01") };

describe("calendar weeks", () => {
  it("weeks start on Monday", () => {
    expect(iso(mondayOf(parseDateOnly("2027-01-10")))).toBe("2027-01-04"); // Sunday -> previous Monday
    expect(iso(mondayOf(parseDateOnly("2027-01-11")))).toBe("2027-01-11");
    expect(weekDays(parseDateOnly("2027-03-17")).map(iso)).toEqual([
      "2027-03-15", "2027-03-16", "2027-03-17", "2027-03-18", "2027-03-19", "2027-03-20", "2027-03-21",
    ]);
  });

  it("a month grid covers the whole month in full weeks", () => {
    const grid = monthGrid(parseDateOnly("2027-02-12"));
    expect(iso(grid[0][0])).toBe("2027-02-01");
    expect(iso(grid.at(-1)!.at(-1)!)).toBe("2027-02-28");
    const jan = monthGrid(parseDateOnly("2027-01-20"));
    expect(iso(jan[0][0])).toBe("2026-12-28");
    expect(jan.every((w) => w.length === 7)).toBe(true);
  });

  it("opens on today inside the season, or the nearest season edge", () => {
    expect(iso(pickDate(undefined, "2026-11-22", season))).toBe("2027-01-09");
    expect(iso(pickDate(undefined, "2027-02-03", season))).toBe("2027-02-03");
    expect(iso(pickDate(undefined, "2027-06-01", season))).toBe("2027-05-01");
    expect(iso(pickDate("2027-03-17", "2026-11-22", season))).toBe("2027-03-17");
    expect(iso(pickDate("nonsense", "2027-02-03", season))).toBe("2027-02-03");
  });
});
