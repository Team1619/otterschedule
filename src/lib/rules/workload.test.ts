import { describe, expect, it } from "vitest";
import { aheadOf, hoursOn, hoursText, limitsFor, runsOf, workloadOf, type WorkShift } from "./workload";

const t = { maxShiftsPerWeek: 3, minCalendarShiftsForWeeklyCheck: 2, longRunDays: 3, mentorMaxShiftsPerWeek: 5, mentorLongRunDays: 5 };
const shift = (id: string, localDate: string, startLocal = "18:00", endLocal = "21:00", status: WorkShift["status"] = "OPEN"): WorkShift => ({ id, localDate, startLocal, endLocal, status });

// Mon Jan 11 to Sun Jan 24, 2027: one shift a day, plus an overlapping pair on Sat Jan 16.
const calendar = [
  ...Array.from({ length: 14 }, (_, i) => shift(`d${11 + i}`, `2027-01-${11 + i}`)),
  shift("morning", "2027-01-16", "09:00", "13:00"),
  shift("afternoon", "2027-01-16", "12:00", "17:00"),
];

describe("hours", () => {
  it("counts overlapping shifts once, and gaps not at all", () => {
    expect(hoursOn([{ startLocal: "09:00", endLocal: "13:00" }, { startLocal: "12:00", endLocal: "17:00" }])).toBe(8);
    expect(hoursOn([{ startLocal: "09:00", endLocal: "12:00" }, { startLocal: "18:00", endLocal: "21:00" }])).toBe(6);
    expect(hoursOn([{ startLocal: "09:00", endLocal: "17:00" }, { startLocal: "10:00", endLocal: "11:00" }])).toBe(8);
    expect(hoursOn([])).toBe(0);
    expect(hoursText(4.5)).toBe("4.5");
    expect(hoursText(8)).toBe("8");
  });
});

describe("runs of days", () => {
  it("joins consecutive dates, across months, and keeps only the long ones", () => {
    expect(runsOf(["2027-02-01", "2027-01-31", "2027-01-30", "2027-01-30", "2027-02-03"], 3)).toEqual([{ from: "2027-01-30", to: "2027-02-01", days: 3 }]);
    expect(runsOf([], 2)).toEqual([]);
  });
});

describe("workload", () => {
  it("counts shifts and hours per week, and flags weeks over the maximum", () => {
    const w = workloadOf("MEMBER", new Set(["d11", "d13", "morning", "afternoon", "d18"]), calendar, t);
    expect(w.weeks).toEqual([
      { week: "2027-01-11", shifts: 4, hours: 14, over: true },
      { week: "2027-01-18", shifts: 1, hours: 3, over: false },
    ]);
    expect(w).toMatchObject({ shifts: 5, hours: 17, busiest: 4, longRuns: [] });
  });

  it("exactly the maximum is fine, and so is a week with few shifts on the calendar", () => {
    expect(workloadOf("MEMBER", new Set(["d11", "d13", "d15"]), calendar, t).weeks[0].over).toBe(false);
    const all = new Set(calendar.map((s) => s.id));
    expect(workloadOf("MEMBER", all, calendar, { ...t, minCalendarShiftsForWeeklyCheck: 30 }).weeks.some((x) => x.over)).toBe(false);
  });

  it("flags a run of days even across two weeks", () => {
    const w = workloadOf("MEMBER", new Set(["d16", "d17", "d18", "d19"]), calendar, t);
    expect(w.weeks.some((x) => x.over)).toBe(false);
    expect(w.longRuns).toEqual([{ from: "2027-01-16", to: "2027-01-19", days: 4 }]);
  });

  it("ignores cancelled shifts", () => {
    const cancelled = calendar.map((s) => (s.id === "d17" ? { ...s, status: "CANCELLED" as const } : s));
    const w = workloadOf("MEMBER", new Set(["d16", "d17", "d18"]), cancelled, t);
    expect(w.shifts).toBe(2);
    expect(w.longRuns).toEqual([]);
  });

  it("holds mentors to their own limits, and volunteers to none", () => {
    const four = new Set(["d11", "d12", "d13", "d14"]); // over the members' 3 a week and 3 in a row
    expect(workloadOf("MENTOR", four, calendar, t)).toMatchObject({ longRuns: [], weeks: [{ over: false }, { over: false }] });
    const all = new Set(calendar.map((s) => s.id));
    const w = workloadOf("MENTOR", all, calendar, t);
    expect(w.weeks.map((x) => x.over)).toEqual([true, true]);
    expect(w.longRuns).toHaveLength(1);
    expect(workloadOf("VOLUNTEER", all, calendar, t)).toMatchObject({ longRuns: [], weeks: [{ over: false }, { over: false }] });
  });

  it("0 turns a limit off", () => {
    const off = { ...t, longRunDays: 0, mentorMaxShiftsPerWeek: 0, mentorLongRunDays: 0 };
    const w = workloadOf("MENTOR", new Set(calendar.map((s) => s.id)), calendar, off);
    expect(w.weeks.some((x) => x.over)).toBe(false);
    expect(w.longRuns).toEqual([]);
    expect(limitsFor("MEMBER", off)).toEqual({ max: 3, run: Infinity });
  });

  it("only warnings from this week on are still ahead", () => {
    const w = workloadOf("MEMBER", new Set(calendar.map((s) => s.id)), calendar, t);
    expect(aheadOf(w, "2027-01-20").overWeeks.map((x) => x.week)).toEqual(["2027-01-18"]);
    expect(aheadOf(w, "2027-01-24").longRuns).toHaveLength(1);
    expect(aheadOf(w, "2027-01-25")).toEqual({ overWeeks: [], longRuns: [] });
  });
});
