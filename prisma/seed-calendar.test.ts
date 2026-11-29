import { describe, expect, it } from "vitest";
import { validateSpecialDates, validateTemplate } from "@/lib/calendar/validate";
import { expandSpecialDates, SEASON, WORK_TEMPLATES } from "./seed-data";

const specials = expandSpecialDates();
const byDate = new Map(specials.map((s) => [s.date, s]));

describe("2026–27 calendar seed", () => {
  it("has nine regular shifts a week and none on Wednesday", () => {
    const perWeek = WORK_TEMPLATES.reduce((n, t) => n + t.weekdays.length, 0);
    expect(perWeek).toBe(9);
    expect(WORK_TEMPLATES.some((t) => t.weekdays.includes(3))).toBe(false);
  });

  it("uses the handbook weekend times", () => {
    const times = Object.fromEntries(WORK_TEMPLATES.map((t) => [t.name, `${t.startTime}-${t.endTime}`]));
    expect(times).toMatchObject({
      "Weekday evening": "18:00-21:00",
      "Saturday morning": "09:00-13:00",
      "Saturday afternoon": "12:00-17:00",
      "Saturday evening": "16:00-21:00",
      "Sunday afternoon": "13:00-17:00",
      "Sunday evening": "16:00-21:00",
    });
  });

  it("passes the planner's own template validation", () => {
    for (const t of WORK_TEMPLATES) expect(validateTemplate(t).ok, t.name).toBe(true);
  });

  it("marks the full days, including all of spring break (so Wed Mar 17 gets shifts)", () => {
    for (const d of ["2027-01-10", "2027-01-18", "2027-02-12", "2027-02-15", "2027-03-15", "2027-03-17", "2027-03-19"]) {
      expect(byDate.get(d)?.type, d).toBe("FULL_DAY");
    }
  });

  it("blocks the two regionals and Worlds, and leaves the last meetings before them open", () => {
    for (const d of ["2027-03-02", "2027-03-08", "2027-04-07", "2027-04-10", "2027-04-27", "2027-05-02", "2027-05-03"]) {
      expect(byDate.get(d)?.type, d).toBe("NO_MEETING");
    }
    // Competition labels are the name only; Mon May 3 has none.
    expect(byDate.get("2027-03-05")?.label).toBe("Lake Superior Regional");
    expect(byDate.get("2027-04-08")?.label).toBe("Denver Regional");
    expect(byDate.get("2027-04-30")?.label).toBe("World Championship");
    expect(byDate.get("2027-05-03")?.label).toBe("");
    // Last meetings: Mon Mar 1, Tue Apr 6; Mon Apr 26 is a full day. Shifts resume Tue Mar 9;
    // Tue May 4 ends the season.
    for (const d of ["2027-03-01", "2027-03-09", "2027-04-06", "2027-05-04"]) expect(byDate.has(d), d).toBe(false);
    expect(byDate.get("2027-04-26")?.type).toBe("FULL_DAY");
    expect(SEASON.endDate.toISOString().slice(0, 10)).toBe("2027-05-04");
  });

  it("serves no meals over spring break and keeps them on the other full days", () => {
    for (const s of specials.filter((x) => x.type === "FULL_DAY")) {
      expect(s.mealsServed, s.date).toBe(!(s.date >= "2027-03-15" && s.date <= "2027-03-19"));
    }
  });

  it("marks each date at most once, all inside the season", () => {
    expect(byDate.size).toBe(specials.length);
    const season = { startDate: SEASON.startDate, endDate: SEASON.endDate };
    for (const s of specials) {
      expect(validateSpecialDates({ type: s.type, date: s.date, label: s.label }, season, []).ok, s.date).toBe(true);
    }
  });
});
