import { describe, expect, it } from "vitest";
import { expandSpecialDates, SEASON, WORK_TEMPLATES } from "../../../prisma/seed-data";
import { planSeason } from "@/lib/calendar/generate";
import { parseDateOnly } from "@/lib/dates";
import { allSlots, invalidSlots, planRepeat, type RepeatShift, type Slot } from "./repeat";

const templates = WORK_TEMPLATES.map((t, i) => ({ ...t, id: `t${i}` }));
const tid = (name: string) => templates.find((t) => t.name === name)!.id;
const special = expandSpecialDates();
const planned = planSeason(
  { startDate: SEASON.startDate, endDate: SEASON.endDate, timeZone: "America/Denver" },
  templates,
  special.map((s, i) => ({ id: `sd${i}`, date: parseDateOnly(s.date), type: s.type, label: s.label, startTime: null, endTime: null, code: null, meals: [], mealsServed: s.mealsServed })),
);
const shifts: RepeatShift[] = planned.map((p, i) => ({
  id: `s${i}`,
  templateId: p.templateId,
  localDate: p.localDate,
  type: p.type,
  status: "OPEN",
  startsAt: p.startsAt,
}));
const now = new Date("2026-12-01T12:00:00Z");
const TUE_E: Slot = { templateId: tid("Weekday evening"), weekday: 2, subteamId: "fab" };
const SAT_M: Slot = { templateId: tid("Saturday morning"), weekday: 6, subteamId: "fab" };
const SUN_A: Slot = { templateId: tid("Sunday afternoon"), weekday: 0, subteamId: "fab" };
const MON_E: Slot = { templateId: tid("Weekday evening"), weekday: 1, subteamId: "fab" };

const run = (slots: Slot[], over: Partial<Parameters<typeof planRepeat>[0]> = {}) =>
  planRepeat({ slots, templates, shifts, specialDates: special, mySignups: [], from: "2027-01-04", seasonEnd: "2027-05-01", now, ...over });
const dates = (p: ReturnType<typeof run>) => p.toAdd.map((a) => a.localDate);
const shiftOn = (date: string, name: string) => shifts.find((s) => s.localDate === date && s.templateId === tid(name))!;

describe("repeat weekly", () => {
  it("fills every ordinary Tuesday evening and Saturday morning, and nothing in the blackouts or after Apr 26", () => {
    const p = run([TUE_E, SAT_M]);
    const d = dates(p);
    expect(d).toContain("2027-01-09"); // kickoff Saturday
    expect(d).toContain("2027-01-12");
    expect(d).toContain("2027-03-09"); // first Tuesday after Duluth
    expect(d.some((x) => x >= "2027-03-02" && x <= "2027-03-08")).toBe(false);
    expect(d.some((x) => x >= "2027-04-07" && x <= "2027-04-10")).toBe(false);
    expect(d.some((x) => x > "2027-04-26")).toBe(false);
    expect(d.every((x) => [2, 6].includes(parseDateOnly(x).getUTCDay()))).toBe(true);
  });

  it("skips full days and lists them with their labels", () => {
    const p = run([TUE_E, MON_E, SUN_A]);
    expect(dates(p)).not.toContain("2027-03-16"); // spring-break Tuesday
    expect(dates(p)).not.toContain("2027-01-18"); // MLK Monday
    expect(dates(p)).not.toContain("2027-01-10"); // Sunday after kickoff
    expect(p.notFilled).toContainEqual({ localDate: "2027-03-16", slot: "Tue · Weekday evening", why: "HOLIDAY_SCHEDULE", label: "Spring break" });
    expect(p.notFilled).toContainEqual({ localDate: "2027-01-18", slot: "Mon · Weekday evening", why: "HOLIDAY_SCHEDULE", label: "Martin Luther King Jr. Day" });
    expect(p.notFilled).toContainEqual(expect.objectContaining({ localDate: "2027-03-02", why: "NO_MEETING" }));
  });

  it("leaves shifts already signed up for or dropped before, and counts them", () => {
    const tue = shiftOn("2027-01-12", "Weekday evening");
    const tue2 = shiftOn("2027-01-19", "Weekday evening");
    const p = run([TUE_E], { mySignups: [{ shiftId: tue.id, status: "PLANNED" }, { shiftId: tue2.id, status: "DROPPED" }] });
    expect(dates(p)).not.toContain("2027-01-12");
    expect(dates(p)).not.toContain("2027-01-19");
    expect(p.alreadySignedUp).toBe(1);
    expect(p.notFilled).toContainEqual({ localDate: "2027-01-19", slot: "Tue · Weekday evening", why: "DROPPED_BEFORE" });
  });

  it("never adds started or cancelled shifts", () => {
    const midSeason = new Date("2027-02-03T12:00:00Z");
    expect(dates(run([TUE_E], { now: midSeason })).every((d) => d > "2027-02-03")).toBe(true);
    const cancelled = shiftOn("2027-02-09", "Weekday evening");
    const withCancelled = shifts.map((s) => (s.id === cancelled.id ? { ...s, status: "CANCELLED" as const } : s));
    const p = run([TUE_E], { shifts: withCancelled });
    expect(dates(p)).not.toContain("2027-02-09");
    expect(p.notFilled).toContainEqual({ localDate: "2027-02-09", slot: "Tue · Weekday evening", why: "CANCELLED" });
  });

  it("starts from the chosen week", () => {
    expect(dates(run([TUE_E], { from: "2027-02-15" }))[0]).toBe("2027-02-16");
  });

  it("adds nothing the second time", () => {
    const first = run([TUE_E, SAT_M]);
    const second = run([TUE_E, SAT_M], { mySignups: first.toAdd.map((a) => ({ shiftId: a.shiftId, status: "PLANNED" })) });
    expect(second.toAdd).toHaveLength(0);
    expect(second.alreadySignedUp).toBe(first.toAdd.length);
  });

  it("rejects slots that are not a work-shift template on its own weekday", () => {
    const bad: Slot[] = [
      { ...TUE_E, weekday: 3 }, // weekday evening on Wednesday
      { ...TUE_E, templateId: "nope" },
    ];
    expect(invalidSlots([...bad, TUE_E], templates)).toEqual(bad);
  });

  it("lists the nine weekly slots, Monday first", () => {
    const slots = allSlots(templates);
    expect(slots).toHaveLength(9);
    expect(slots[0].label).toBe("Mon · Weekday evening");
    expect(slots.at(-1)!.label).toBe("Sun · Sunday evening");
  });
});
