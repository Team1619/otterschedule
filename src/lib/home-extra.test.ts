import { describe, expect, it } from "vitest";
import { dayWord, mondayOfDate, seasonLine, weekOfLabel, weekStrip } from "./home";

const season = { start: "2027-01-04", end: "2027-05-04", signupDeadline: "2026-12-31" };

describe("the season line under the greeting", () => {
  it("counts down to the signup deadline before the season", () => {
    expect(seasonLine({ ...season, today: "2026-11-29" })).toBe("Signup deadline Thu, Dec 31 · 32 days left");
    expect(seasonLine({ ...season, today: "2026-12-30" })).toBe("Signup deadline Thu, Dec 31 · 1 day left");
    expect(seasonLine({ ...season, today: "2026-12-31" })).toBe("The signup deadline is today");
    expect(seasonLine({ ...season, today: "2027-01-02" })).toBe("Signup deadline passed, shifts can still be added · the season starts Mon, Jan 4");
  });

  it("names the week during the season, and says when it is over", () => {
    expect(seasonLine({ ...season, today: "2027-01-04" })).toBe("Week 1 of 18");
    expect(seasonLine({ ...season, today: "2027-02-07" })).toBe("Week 5 of 18");
    expect(seasonLine({ ...season, today: "2027-05-05" })).toBe("The season is over");
  });
});

describe("the week strip", () => {
  it("runs Monday to Sunday around today, with the calendar's and the person's shifts", () => {
    expect(mondayOfDate("2027-02-07")).toBe("2027-02-01");
    const strip = weekStrip(
      "2027-02-03",
      [
        { localDate: "2027-02-01", open: true },
        { localDate: "2027-02-02", open: true },
        { localDate: "2027-02-02", open: false },
        { localDate: "2027-02-06", open: true },
        { localDate: "2027-02-06", open: true },
      ],
      [{ localDate: "2027-02-06" }],
    );
    expect(strip.map((d) => d.letter).join("")).toBe("MTWTFSS");
    expect(strip.map((d) => d.shifts)).toEqual([1, 1, 0, 0, 0, 2, 0]);
    expect(strip.map((d) => d.mine)).toEqual([0, 0, 0, 0, 0, 1, 0]);
    expect(strip.find((d) => d.isToday)?.date).toBe("2027-02-03");
  });
});

describe("the day of the next shift", () => {
  it("says today, tomorrow, or the date", () => {
    expect(dayWord("2027-02-03", "2027-02-03")).toBe("Today");
    expect(dayWord("2027-02-04", "2027-02-03")).toBe("Tomorrow");
    expect(dayWord("2027-02-06", "2027-02-03")).toBe("Sat, Feb 6");
    expect(weekOfLabel("2027-01-04")).toBe("the week of Jan 4");
  });
});
