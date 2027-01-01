import { describe, expect, it } from "vitest";
import { parseDateOnly } from "@/lib/dates";
import { validateSeason, validateSpecialDates, validateTemplate } from "./validate";

const season = {
  name: "2026–27 Build Season",
  kickoff: "2027-01-09",
  startDate: "2027-01-09",
  endDate: "2027-05-01",
  signupOpens: "2026-12-01",
  signupDeadline: "2026-12-31",
  minMentorsPerShift: "2",
  minShiftsPerWeek: "3",
  leadMinShiftsPerWeek: "4",
  maxShiftsPerWeek: "7",
  longRunDays: "7",
  mentorMaxShiftsPerWeek: "5",
  mentorLongRunDays: "5",
  requiredWeekdays: [2, 4],
  minCalendarShiftsForWeeklyCheck: "5",
  lateDropWindowHours: "24",
  reminderTime: "18:00",
  deadlineReminderDays: "3",
};

const errorsOf = (r: { ok: boolean; errors?: string[] }) => (r.ok ? [] : r.errors!).join(" | ");

describe("season settings", () => {
  it("accepts the 2026–27 defaults", () => {
    const r = validateSeason(season);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.minMentorsPerShift).toBe(2);
  });

  it("rejects dates in the wrong order", () => {
    expect(errorsOf(validateSeason({ ...season, endDate: "2027-01-01" }))).toMatch(/Season end/);
    expect(errorsOf(validateSeason({ ...season, kickoff: "2027-06-01" }))).toMatch(/Kickoff/);
    expect(errorsOf(validateSeason({ ...season, signupDeadline: "2026-11-01" }))).toMatch(/deadline/);
  });

  it("rejects thresholds that contradict each other or are not numbers", () => {
    expect(errorsOf(validateSeason({ ...season, maxShiftsPerWeek: "2" }))).toMatch(/maximum/);
    expect(errorsOf(validateSeason({ ...season, minMentorsPerShift: "0" }))).toMatch(/mentors/i);
    expect(validateSeason({ ...season, minShiftsPerWeek: "three" }).ok).toBe(false);
    expect(validateSeason({ ...season, longRunDays: "0", mentorMaxShiftsPerWeek: "0", mentorLongRunDays: "0" }).ok).toBe(true); // off
    expect(errorsOf(validateSeason({ ...season, mentorLongRunDays: "1" }))).toMatch(/at least 2/);
  });

  it("takes any set of required weekdays, sorted and without repeats, and checks the reminder time", () => {
    const r = validateSeason({ ...season, requiredWeekdays: ["4", "1", "4"] });
    expect(r.ok && r.data.requiredWeekdays).toEqual([1, 4]);
    expect(validateSeason({ ...season, requiredWeekdays: [] }).ok).toBe(true);
    expect(validateSeason({ ...season, requiredWeekdays: ["7"] }).ok).toBe(false);
    expect(validateSeason({ ...season, reminderTime: "6pm" }).ok).toBe(false);
  });
});

describe("templates", () => {
  const evening = {
    name: "Weekday evening",

    weekdays: ["5", "1", "2", "4", "1"],
    startTime: "18:00",
    endTime: "21:00",
    code: "E",
    meals: [],
  };

  it("accepts a work shift and normalizes days", () => {
    const r = validateTemplate(evening);
    expect(r.ok && r.data.weekdays).toEqual([1, 2, 4, 5]);
  });

  it("requires days, a valid time range and a code for work shifts", () => {
    expect(errorsOf(validateTemplate({ ...evening, weekdays: [] }))).toMatch(/at least one day/);
    expect(errorsOf(validateTemplate({ ...evening, endTime: "17:00" }))).toMatch(/End must be after start/);
    expect(errorsOf(validateTemplate({ ...evening, startTime: "6pm" }))).toMatch(/HH:MM/);
    expect(errorsOf(validateTemplate({ ...evening, code: null }))).toMatch(/code/);
    expect(validateTemplate({ ...evening, weekdays: ["7"] }).ok).toBe(false);
  });

});

describe("special dates", () => {
  const s = { startDate: parseDateOnly("2027-01-09"), endDate: parseDateOnly("2027-05-01") };

  it("expands a range", () => {
    const r = validateSpecialDates({ type: "FULL_DAY", date: "2027-03-15", endDateRange: "2027-03-19", label: "Spring break" }, s, []);
    expect(r.ok && r.data.dates.length).toBe(5);
  });

  it("refuses dates outside the season or already marked", () => {
    expect(errorsOf(validateSpecialDates({ type: "NO_MEETING", date: "2027-05-02", label: "x" }, s, []))).toMatch(/within the season/);
    const existing = [{ date: parseDateOnly("2027-03-17"), type: "FULL_DAY" }];
    expect(
      errorsOf(validateSpecialDates({ type: "NO_MEETING", date: "2027-03-16", endDateRange: "2027-03-18", label: "x" }, s, existing)),
    ).toMatch(/Already marked: 2027-03-17/);
  });

  it("refuses backwards ranges, and a full day without a label", () => {
    expect(validateSpecialDates({ type: "NO_MEETING", date: "2027-03-10", endDateRange: "2027-03-09", label: "x" }, s, []).ok).toBe(false);
    expect(validateSpecialDates({ type: "FULL_DAY", date: "2027-03-10", label: "  " }, s, []).ok).toBe(false);
  });

  it("a No meeting day may have no label (it reads plain No shifts)", () => {
    expect(validateSpecialDates({ type: "NO_MEETING", date: "2027-03-10", label: "  " }, s, [])).toMatchObject({ ok: true, data: { label: "" } });
    expect(validateSpecialDates({ type: "NO_MEETING", date: "2027-03-10" }, s, []).ok).toBe(true);
  });

  it("a full day keeps its meals unless the switch is off", () => {
    expect(validateSpecialDates({ type: "FULL_DAY", date: "2027-03-10", label: "x" }, s, [])).toMatchObject({ data: { mealsServed: true } });
    expect(validateSpecialDates({ type: "FULL_DAY", date: "2027-03-10", label: "x", mealsServed: false }, s, [])).toMatchObject({ data: { mealsServed: false } });
  });
});

describe("exceptions", () => {
  const s = { startDate: parseDateOnly("2027-01-09"), endDate: parseDateOnly("2027-05-01") };
  const ex = { type: "EXCEPTION", date: "2027-04-08", label: "Pit crew prep", startTime: "18:00", endTime: "20:00", code: "E" };

  it("accepts an exception on a date that already has a No meeting marker", () => {
    const r = validateSpecialDates(ex, s, [{ date: parseDateOnly("2027-04-08"), type: "NO_MEETING" }]);
    expect(r.ok && r.data.type).toBe("EXCEPTION");
  });

  it("needs times and a code, and covers one date only", () => {
    expect(errorsOf(validateSpecialDates({ ...ex, startTime: "" }, s, []))).toMatch(/start and an end/);
    expect(errorsOf(validateSpecialDates({ ...ex, endTime: "17:00" }, s, []))).toMatch(/End must be after start/);
    expect(errorsOf(validateSpecialDates({ ...ex, code: "" }, s, []))).toMatch(/code/);
    expect(errorsOf(validateSpecialDates({ ...ex, endDateRange: "2027-04-09" }, s, []))).toMatch(/one date/);
  });
});
