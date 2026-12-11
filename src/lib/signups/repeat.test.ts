import { describe, expect, it } from "vitest";
import { expandSpecialDates, SEASON, WORK_TEMPLATES } from "../../../prisma/seed-data";
import { planSeason } from "@/lib/calendar/generate";
import { parseDateOnly } from "@/lib/dates";
import { allSlots, invalidSlots, planRepeat, planStop, slotLabel, slotTimes, stopCounts, type RepeatShift, type Slot } from "./repeat";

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
  status: "OPEN",
  startsAt: p.startsAt,
  startLocal: p.startLocal,
  endLocal: p.endLocal,
}));
const now = new Date("2026-12-01T12:00:00Z");
const TUE_E: Slot = { templateId: tid("Weekday evening"), weekday: 2, subteamIds: ["fab"] };
const SAT_M: Slot = { templateId: tid("Saturday morning"), weekday: 6, subteamIds: ["fab"] };
const SUN_A: Slot = { templateId: tid("Sunday afternoon"), weekday: 0, subteamIds: ["fab"] };
const MON_E: Slot = { templateId: tid("Weekday evening"), weekday: 1, subteamIds: ["fab"] };
const EVENING = "6:00 pm–9:00 pm";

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
    expect(p.notFilled).toContainEqual({ localDate: "2027-03-16", slot: "Tue · Weekday evening", times: EVENING, why: "HOLIDAY_SCHEDULE", label: "Spring break" });
    expect(p.notFilled).toContainEqual({ localDate: "2027-01-18", slot: "Mon · Weekday evening", times: EVENING, why: "HOLIDAY_SCHEDULE", label: "Martin Luther King Jr. Day" });
    expect(p.notFilled).toContainEqual(expect.objectContaining({ localDate: "2027-03-02", why: "NO_MEETING" }));
  });

  it("leaves shifts already signed up for or dropped before, and counts them", () => {
    const tue = shiftOn("2027-01-12", "Weekday evening");
    const tue2 = shiftOn("2027-01-19", "Weekday evening");
    const p = run([TUE_E], { mySignups: [{ shiftId: tue.id, status: "PLANNED" }, { shiftId: tue2.id, status: "DROPPED" }] });
    expect(dates(p)).not.toContain("2027-01-12");
    expect(dates(p)).not.toContain("2027-01-19");
    expect(p.alreadySignedUp).toBe(1);
    expect(p.notFilled).toContainEqual({ localDate: "2027-01-19", slot: "Tue · Weekday evening", times: EVENING, why: "DROPPED_BEFORE" });
  });

  it("never adds started or cancelled shifts", () => {
    const midSeason = new Date("2027-02-03T12:00:00Z");
    expect(dates(run([TUE_E], { now: midSeason })).every((d) => d > "2027-02-03")).toBe(true);
    const cancelled = shiftOn("2027-02-09", "Weekday evening");
    const withCancelled = shifts.map((s) => (s.id === cancelled.id ? { ...s, status: "CANCELLED" as const } : s));
    const p = run([TUE_E], { shifts: withCancelled });
    expect(dates(p)).not.toContain("2027-02-09");
    expect(p.notFilled).toContainEqual({ localDate: "2027-02-09", slot: "Tue · Weekday evening", times: EVENING, why: "CANCELLED" });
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

  it("lists the nine weekly slots, Monday first, with their times", () => {
    const slots = allSlots(templates);
    expect(slots).toHaveLength(9);
    expect(slots[0]).toMatchObject({ name: "Mon · Weekday evening", times: EVENING, label: `Mon · Weekday evening, ${EVENING}`, otherTimes: 0 });
    expect(slots.at(-1)!.label).toBe("Sun · Sunday evening, 4:00 pm–9:00 pm");
  });

  it("labels a slot with its weekday, name and times", () => {
    const t = { name: "Morning", startTime: "09:00", endTime: "12:00" };
    expect(slotLabel(t, 6)).toBe("Sat · Morning, 9:00 am–12:00 pm");
    expect(slotTimes({ startTime: "00:00", endTime: "12:30" })).toBe("12:00 am–12:30 pm");
  });

  it("groups what each slot adds, and names the dates that run other times", () => {
    const moved = shiftOn("2027-02-09", "Weekday evening");
    const withMoved = shifts.map((s) => (s.id === moved.id ? { ...s, startLocal: "17:00", endLocal: "20:00" } : s));
    const p = run([TUE_E, SAT_M], { shifts: withMoved });
    const tue = p.bySlot.find((b) => b.slot === "Tue · Weekday evening")!;
    expect(tue.times).toBe(EVENING);
    expect(tue.count).toBe(p.toAdd.filter((a) => a.slotKey === tue.slotKey).length);
    expect(tue.otherTimes).toEqual([{ localDate: "2027-02-09", times: "5:00 pm–8:00 pm" }]);
    expect(p.bySlot.find((b) => b.slot === "Sat · Saturday morning")).toMatchObject({ times: "9:00 am–1:00 pm", otherTimes: [] });
    expect(p.bySlot.reduce((n, b) => n + b.count, 0)).toBe(p.toAdd.length);

    // The picker counts the moved date on Tuesday only, and skips cancelled shifts.
    const slots = allSlots(templates, withMoved);
    expect(slots.find((s) => s.name === "Tue · Weekday evening")!.otherTimes).toBe(1);
    expect(slots.find((s) => s.name === "Thu · Weekday evening")!.otherTimes).toBe(0);
    const cancelled = withMoved.map((s) => (s.id === moved.id ? { ...s, status: "CANCELLED" as const } : s));
    expect(allSlots(templates, cancelled).find((s) => s.name === "Tue · Weekday evening")!.otherTimes).toBe(0);
  });

  it("lists a cancelled or dropped shift with its own times", () => {
    const moved = shiftOn("2027-02-09", "Weekday evening");
    const p = run([TUE_E], { shifts: shifts.map((s) => (s.id === moved.id ? { ...s, status: "CANCELLED" as const, startLocal: "17:00", endLocal: "20:00" } : s)) });
    expect(p.notFilled).toContainEqual({ localDate: "2027-02-09", slot: "Tue · Weekday evening", times: "5:00 pm–8:00 pm", why: "CANCELLED" });
  });

  it("leaves out a slot that adds nothing", () => {
    const first = run([TUE_E]);
    const p = run([TUE_E, SAT_M], { mySignups: first.toAdd.map((a) => ({ shiftId: a.shiftId, status: "PLANNED" })) });
    expect(p.bySlot.map((b) => b.slot)).toEqual(["Sat · Saturday morning"]);
  });
});

describe("stop repeating", () => {
  // Every Tuesday and Saturday the plan adds, as planned signups, plus a Thursday by hand.
  const tueSat = run([TUE_E, SAT_M]).toAdd;
  const thu = shiftOn("2027-01-14", "Weekday evening");
  const signups = [...tueSat.map((a, i) => ({ id: `g${i}`, shiftId: a.shiftId, status: "PLANNED" })), { id: "thu", shiftId: thu.id, status: "PLANNED" }];
  const stop = (slots: Slot[], over: Partial<Parameters<typeof planStop>[0]> = {}) => planStop({ slots, templates, shifts, mySignups: signups, now, ...over });

  it("drops every planned signup on the slot, by date, and nothing on other slots", () => {
    const p = stop([TUE_E]);
    const tuesdays = tueSat.filter((a) => parseDateOnly(a.localDate).getUTCDay() === 2);
    expect(p.toDrop.map((d) => d.localDate)).toEqual(tuesdays.map((a) => a.localDate));
    expect(p.toDrop.map((d) => d.localDate)).not.toContain("2027-01-14");
    expect(p.bySlot).toEqual([{ slotKey: `${TUE_E.templateId}:2`, slot: "Tue · Weekday evening", times: EVENING, count: tuesdays.length }]);
  });

  it("leaves dropped and attended signups, cancelled shifts and shifts already under way", () => {
    const [first, second, third] = tueSat.filter((a) => parseDateOnly(a.localDate).getUTCDay() === 2);
    const mySignups = signups.map((s) =>
      s.shiftId === first.shiftId ? { ...s, status: "DROPPED" } : s.shiftId === second.shiftId ? { ...s, status: "ATTENDED" } : s,
    );
    const cancelled = shifts.map((s) => (s.id === third.shiftId ? { ...s, status: "CANCELLED" as const } : s));
    const p = stop([TUE_E], { mySignups, shifts: cancelled });
    expect(p.toDrop.map((d) => d.shiftId)).not.toContain(first.shiftId);
    expect(p.toDrop.map((d) => d.shiftId)).not.toContain(second.shiftId);
    expect(p.toDrop.map((d) => d.shiftId)).not.toContain(third.shiftId);

    const started = shifts.find((s) => s.id === first.shiftId)!.startsAt;
    const later = stop([TUE_E], { now: new Date(started.getTime() + 60_000) });
    expect(later.toDrop.every((d) => d.localDate > first.localDate)).toBe(true);
  });

  it("counts what it would drop on every slot, for the picker", () => {
    const counts = stopCounts({ templates, shifts, mySignups: signups, now });
    expect(counts.get(`${TUE_E.templateId}:2`)).toBe(stop([TUE_E]).toDrop.length);
    expect(counts.get(`${SAT_M.templateId}:6`)).toBe(stop([SAT_M]).toDrop.length);
    expect(counts.get(`${thu.templateId}:4`)).toBe(1);
    expect(counts.has(`${MON_E.templateId}:1`)).toBe(false);
  });
});
