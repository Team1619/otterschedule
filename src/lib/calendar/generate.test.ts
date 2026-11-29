import { describe, expect, it } from "vitest";
import { expandSpecialDates, SEASON, WORK_TEMPLATES } from "../../../prisma/seed-data";
import { formatDateOnly, parseDateOnly } from "@/lib/dates";
import {
  changeCount,
  planSeason,
  reconcile,
  type ExistingShift,
  type PlannedShift,
  type SpecialDateForPlan,
  type TemplateForPlan,
} from "./generate";

// The real 2026–27 calendar from the seed, with stable ids.
const templates: TemplateForPlan[] = WORK_TEMPLATES.map((t, i) => ({
  ...t,
  id: `t${i}`,
}));
const specials: SpecialDateForPlan[] = expandSpecialDates().map((s, i) => ({
  id: `sd${i}`,
  date: parseDateOnly(s.date),
  type: s.type,
  label: s.label,
  startTime: null,
  endTime: null,
  code: null,
  meals: [],
  mealsServed: s.mealsServed,
}));
const season = { startDate: SEASON.startDate, endDate: SEASON.endDate, timeZone: "America/Denver" };
const plan = planSeason(season, templates, specials);

const on = (date: string, p: PlannedShift[] = plan) => p.filter((s) => s.localDate === date);
const work = (date: string, p: PlannedShift[] = plan) => on(date, p).filter((s) => s.type === "WORK_SHIFT");
const names = (list: PlannedShift[]) => list.map((s) => s.name).sort();
const SATURDAY_WORK = ["Saturday afternoon", "Saturday evening", "Saturday morning"];

/** Existing rows as the database would hold them after applying a plan. */
function asExisting(p: PlannedShift[], over: Partial<ExistingShift> = {}): ExistingShift[] {
  return p.map((s, i) => ({ ...s, id: `s${i}`, status: "OPEN", manualOverride: false, signupCount: 0, ...over }));
}
const BEFORE_SEASON = new Date("2026-12-01T00:00:00Z");

describe("planSeason: the 2026–27 calendar", () => {
  it("has nine work shifts in a normal week and none on Wednesday", () => {
    // Mon Jan 25 – Sun Jan 31, 2027: no special dates.
    const week = ["2027-01-25", "2027-01-26", "2027-01-27", "2027-01-28", "2027-01-29", "2027-01-30", "2027-01-31"];
    expect(week.map((d) => work(d).length)).toEqual([1, 1, 0, 1, 1, 3, 2]);
    expect(on("2027-01-27")).toHaveLength(0);
  });

  it("has only work shifts: leads meetings are not in the app", () => {
    expect(plan.every((s) => s.type === "WORK_SHIFT")).toBe(true);
    expect(on("2027-01-25").map((s) => s.name)).toEqual(["Weekday evening"]); // a Monday
  });

  it("kickoff day has the normal Saturday shifts", () => {
    expect(names(work("2027-01-09"))).toEqual(SATURDAY_WORK);
  });

  it("replaces a full day's work shifts with exactly the Saturday set", () => {
    for (const d of ["2027-01-10", "2027-01-18", "2027-02-12", "2027-02-15", "2027-03-15", "2027-03-17", "2027-03-19", "2027-04-26"]) {
      expect(names(work(d)), d).toEqual(SATURDAY_WORK);
    }
  });

  it("serves the Saturday meals on full days, Apr 26 included", () => {
    for (const d of ["2027-01-10", "2027-01-18", "2027-02-12", "2027-02-15", "2027-04-26"]) {
      const day = work(d);
      expect(day.find((s) => s.code === "M")!.meals, d).toEqual(["LUNCH"]);
      expect(day.find((s) => s.code === "E")!.meals, d).toEqual(["DINNER"]);
    }
  });

  it("serves no meals over spring break, Mon Mar 15 – Fri Mar 19", () => {
    for (const d of ["2027-03-15", "2027-03-16", "2027-03-17", "2027-03-18", "2027-03-19"]) {
      expect(work(d), d).toHaveLength(3);
      expect(work(d).flatMap((s) => s.meals), d).toEqual([]);
    }
    // The ordinary Saturday after it still has its meals.
    expect(work("2027-03-20").flatMap((s) => s.meals)).toEqual(["LUNCH", "LUNCH", "DINNER"]);
  });

  it("turning a full day's meals switch off removes just that day's meals", () => {
    const off = specials.map((s) => (formatDateOnly(s.date) === "2027-01-18" ? { ...s, mealsServed: false } : s));
    const p = planSeason(season, templates, off);
    expect(on("2027-01-18", p).flatMap((s) => s.meals)).toEqual([]);
    expect(on("2027-02-15", p).flatMap((s) => s.meals)).not.toEqual([]);
  });

  it("blocks the regionals and Worlds, and keeps the last meetings before them", () => {
    for (const d of ["2027-03-02", "2027-03-05", "2027-03-08", "2027-04-07", "2027-04-10", "2027-04-27", "2027-05-01", "2027-05-02", "2027-05-03"]) {
      expect(on(d), d).toHaveLength(0);
    }
    expect(names(work("2027-03-01"))).toEqual(["Weekday evening"]);
    expect(names(work("2027-03-09"))).toEqual(["Weekday evening"]);
    expect(names(work("2027-04-06"))).toEqual(["Weekday evening"]);
  });

  it("ends with one Tuesday evening meeting after Worlds, Tue May 4", () => {
    expect(plan[0].localDate).toBe("2027-01-09");
    expect(plan.at(-1)!.localDate).toBe("2027-05-04");
    expect(names(work("2027-05-04"))).toEqual(["Weekday evening"]);
    expect(plan.filter((s) => s.localDate > "2027-04-26").map((s) => s.localDate)).toEqual(["2027-05-04"]);
  });

  it("converts times across the Mar 14, 2027 clock change", () => {
    const sat = work("2027-03-13").find((s) => s.code === "E")!;
    expect(sat.startsAt.toISOString()).toBe("2027-03-13T23:00:00.000Z"); // 4 pm MST
    const sun = work("2027-03-14").find((s) => s.code === "A")!;
    expect(sun.startsAt.toISOString()).toBe("2027-03-14T19:00:00.000Z"); // 1 pm MDT
    const mon = work("2027-03-15").find((s) => s.code === "M")!;
    expect(mon.startsAt.toISOString()).toBe("2027-03-15T15:00:00.000Z"); // 9 am MDT
  });

  it("adds an exception shift even on a No meeting date", () => {
    const exception: SpecialDateForPlan = {
      id: "ex1",
      date: parseDateOnly("2027-04-08"),
      type: "EXCEPTION",
      label: "Pit crew prep",
      startTime: "18:00",
      endTime: "20:00",
      code: "E",
      meals: [],
      mealsServed: true,
    };
    const p = planSeason(season, templates, [...specials, exception]);
    expect(on("2027-04-08", p)).toHaveLength(1);
    expect(on("2027-04-08", p)[0]).toMatchObject({ key: "exception:ex1", name: "Pit crew prep", type: "WORK_SHIFT" });
  });

  it("gives every planned shift a unique key", () => {
    expect(new Set(plan.map((s) => s.key)).size).toBe(plan.length);
  });
});

describe("reconcile", () => {
  it("creates everything on a first run and nothing on a second (idempotent)", () => {
    const first = reconcile(plan, [], BEFORE_SEASON);
    expect(first.create).toHaveLength(plan.length);
    const second = reconcile(plan, asExisting(plan), BEFORE_SEASON);
    expect(changeCount(second)).toBe(0);
    expect(second.unchanged).toBe(plan.length);
  });

  it("updates future shifts when a template's times change, and leaves started ones alone", () => {
    const existing = asExisting(plan);
    const later = templates.map((t) => (t.name === "Weekday evening" ? { ...t, endTime: "21:30" } : t));
    const now = new Date("2027-02-01T12:00:00Z");
    const r = reconcile(planSeason(season, later, specials), existing, now);
    expect(r.create).toHaveLength(0);
    expect(r.update.length).toBeGreaterThan(0);
    for (const u of r.update) {
      expect(u.localDate >= "2027-02-01").toBe(true);
      expect(u.data.endLocal).toBe("21:30");
    }
    expect(r.update.some((u) => u.localDate === "2027-01-25")).toBe(false);
  });

  it("deletes an unplanned shift without signups and cancels one with signups, even if only dropped", () => {
    const existing = asExisting(plan);
    const target = existing.filter((s) => s.localDate === "2027-02-22" && s.type === "WORK_SHIFT");
    expect(target).toHaveLength(1);
    // Mark Mon Feb 22 as No meeting.
    const closed = [...specials, { ...specials[0], id: "nm", date: parseDateOnly("2027-02-22"), type: "NO_MEETING" as const }];
    const p = planSeason(season, templates, closed);

    const noSignups = reconcile(p, existing, BEFORE_SEASON);
    expect(noSignups.delete.map((d) => d.id)).toContain(target[0].id);

    target[0].signupCount = 1; // e.g. one dropped signup row
    const withSignups = reconcile(p, existing, BEFORE_SEASON);
    expect(withSignups.cancel.map((d) => d.id)).toContain(target[0].id);
    expect(withSignups.delete.map((d) => d.id)).not.toContain(target[0].id);
  });

  it("leaves an already-cancelled unplanned shift alone", () => {
    const one = asExisting(on("2027-02-22"), { status: "CANCELLED", signupCount: 3 });
    const r = reconcile([], one, BEFORE_SEASON);
    expect(changeCount(r)).toBe(0);
  });

  it("reopens a shift the generator cancelled when it is planned again", () => {
    const existing = asExisting(plan);
    const s = existing.find((x) => x.localDate === "2027-02-22" && x.type === "WORK_SHIFT")!;
    s.status = "CANCELLED";
    s.signupCount = 2;
    const r = reconcile(plan, existing, BEFORE_SEASON);
    expect(r.reopen.map((x) => x.id)).toEqual([s.id]);
  });

  it("keeps a manual override while the shift is planned, but not against a No meeting marker", () => {
    const existing = asExisting(plan);
    const s = existing.find((x) => x.localDate === "2027-02-22" && x.type === "WORK_SHIFT")!;
    s.manualOverride = true;
    s.endLocal = "20:00";
    const later = templates.map((t) => (t.name === "Weekday evening" ? { ...t, startTime: "18:30" } : t));
    const r = reconcile(planSeason(season, later, specials), existing, BEFORE_SEASON);
    expect(r.update.map((x) => x.id)).not.toContain(s.id);

    // A manually cancelled shift is not reopened either.
    s.status = "CANCELLED";
    expect(reconcile(plan, existing, BEFORE_SEASON).reopen.map((x) => x.id)).not.toContain(s.id);

    // But a No meeting marker wins.
    s.status = "OPEN";
    s.signupCount = 1;
    const closed = [...specials, { ...specials[0], id: "nm", date: parseDateOnly("2027-02-22"), type: "NO_MEETING" as const }];
    expect(reconcile(planSeason(season, templates, closed), existing, BEFORE_SEASON).cancel.map((x) => x.id)).toContain(s.id);
  });

  it("never touches started shifts or history rows", () => {
    const existing = asExisting(plan);
    const now = new Date("2027-03-01T00:00:00Z");
    // Remove every template: only future shifts go.
    const r = reconcile([], existing, now);
    const touched = [...r.delete, ...r.cancel];
    expect(touched.every((x) => x.localDate >= "2027-02-28")).toBe(true);
    const history = asExisting(plan.slice(0, 3), { templateId: null, specialDateId: null });
    expect(changeCount(reconcile([], history, BEFORE_SEASON))).toBe(0);
  });

  it("shortening the season removes the later shifts", () => {
    const existing = asExisting(plan);
    const short = planSeason({ ...season, endDate: parseDateOnly("2027-04-10") }, templates, specials);
    const r = reconcile(short, existing, BEFORE_SEASON);
    expect(r.delete.map((d) => d.localDate).sort()[0]).toBe("2027-04-11");
    expect(r.create).toHaveLength(0);
  });

  it("does not create shifts that would already have started", () => {
    const r = reconcile(plan, [], new Date("2027-04-01T00:00:00Z"));
    expect(r.create.every((s) => s.localDate >= "2027-03-31")).toBe(true);
  });
});

describe("reconcile: same-day template changes", () => {
  it("retiming a template to a start that has already passed today leaves tonight's shift alone", () => {
    const existing = asExisting(plan, { signupCount: 4 });
    // 5 pm Denver (MST) on Mon Feb 1; tonight's 6 pm shift has not started.
    const now = new Date("2027-02-02T00:00:00Z");
    const earlier = templates.map((t) => (t.name === "Weekday evening" ? { ...t, startTime: "16:00", endTime: "19:00" } : t));
    const r = reconcile(planSeason(season, earlier, specials), existing, now);
    const tonight = existing.find((s) => s.localDate === "2027-02-01" && s.name === "Weekday evening")!;
    const touched = [...r.cancel, ...r.delete, ...r.update, ...r.reopen].map((x) => x.id);
    expect(touched).not.toContain(tonight.id);
    // Tomorrow's shift is retimed as usual.
    const tomorrow = existing.find((s) => s.localDate === "2027-02-02" && s.name === "Weekday evening")!;
    expect(r.update.map((x) => x.id)).toContain(tomorrow.id);
    expect(r.cancel).toHaveLength(0);
  });
});
