/**
 * Repeat weekly. Pure: plans which shifts a
 * weekly pattern adds. Only ever adds; never touches a shift the person already has a row for.
 */
import { addDays, formatDateOnly, formatTime, parseDateOnly, weekdayOf, WEEKDAYS } from "@/lib/dates";
import { weekOf } from "@/lib/rules/weekly";

/** One shift template on one weekday, e.g. "Tuesday, Weekday evening". */
export interface Slot {
  templateId: string;
  weekday: number; // 0 = Sunday ... 6 = Saturday
  /** The subteams each signup is for, the first one first. */
  subteamIds: string[];
}

export interface RepeatTemplate {
  id: string;
  name: string;
  weekdays: number[];
  startTime: string;
  endTime: string;
}

export interface RepeatShift {
  id: string;
  templateId: string | null;
  localDate: string;
  status: "OPEN" | "CANCELLED";
  startsAt: Date;
  startLocal: string;
  endLocal: string;
}

export interface RepeatSpecialDate {
  date: string;
  type: "NO_MEETING" | "FULL_DAY" | "EXCEPTION";
  label: string;
}

export interface NotFilled {
  localDate: string;
  /** The slot's name, e.g. "Tue · Weekday evening". */
  slot: string;
  /** That date's times: the shift's own when there is one, else the template's. */
  times: string;
  why: "HOLIDAY_SCHEDULE" | "NO_MEETING" | "DROPPED_BEFORE" | "CANCELLED";
  label?: string;
}

/** What one slot adds: its usual times, how many shifts, and the dates that run other times. */
export interface SlotAdds {
  slotKey: string;
  slot: string;
  times: string;
  count: number;
  otherTimes: { localDate: string; times: string }[];
}

export interface RepeatPlan {
  toAdd: { shiftId: string; subteamIds: string[]; localDate: string; slotKey: string }[];
  alreadySignedUp: number;
  notFilled: NotFilled[];
  /** In the order the slots were picked; slots that add nothing are left out. */
  bySlot: SlotAdds[];
}

export const slotKey = (s: { templateId: string; weekday: number }) => `${s.templateId}:${s.weekday}`;

/** "Tue · Weekday evening". */
export function slotName(t: { name: string }, weekday: number): string {
  return `${WEEKDAYS[weekday]} · ${t.name}`;
}

/** "6:00 pm–9:00 pm". */
export function slotTimes(t: { startTime: string; endTime: string }): string {
  return `${formatTime(t.startTime)}–${formatTime(t.endTime)}`;
}

/** "Tue · Weekday evening, 6:00 pm–9:00 pm". */
export function slotLabel(t: { name: string; startTime: string; endTime: string }, weekday: number): string {
  return `${slotName(t, weekday)}, ${slotTimes(t)}`;
}

const shiftTimes = (s: { startLocal: string; endLocal: string }) => slotTimes({ startTime: s.startLocal, endTime: s.endLocal });

/** Rejects slots that are not a work-shift template on one of its own weekdays. */
export function invalidSlots(slots: Slot[], templates: RepeatTemplate[]): Slot[] {
  const byId = new Map(templates.map((t) => [t.id, t]));
  return slots.filter((s) => {
    const t = byId.get(s.templateId);
    return !t || !t.weekdays.includes(s.weekday);
  });
}

export interface SlotOption {
  templateId: string;
  weekday: number;
  /** "Tue · Weekday evening". */
  name: string;
  /** The template's times, "6:00 pm–9:00 pm". */
  times: string;
  label: string;
  /** How many of the given open shifts on this slot run other times than the template. */
  otherTimes: number;
}

/**
 * Every slot of the given templates, Monday first, then by start time. Pass the season's
 * upcoming shifts to count the dates where a calendar change or special date moved a shift.
 */
export function allSlots(
  templates: RepeatTemplate[],
  shifts: Pick<RepeatShift, "templateId" | "localDate" | "status" | "startLocal" | "endLocal">[] = [],
): SlotOption[] {
  const order = [1, 2, 3, 4, 5, 6, 0];
  const other = new Map<string, number>();
  const tById = new Map(templates.map((t) => [t.id, t]));
  for (const s of shifts) {
    const t = s.templateId ? tById.get(s.templateId) : undefined;
    if (!t || s.status !== "OPEN" || (s.startLocal === t.startTime && s.endLocal === t.endTime)) continue;
    const key = slotKey({ templateId: t.id, weekday: weekdayOf(parseDateOnly(s.localDate)) });
    other.set(key, (other.get(key) ?? 0) + 1);
  }
  return templates
    .flatMap((t) =>
      t.weekdays.map((weekday) => ({
        templateId: t.id,
        weekday,
        name: slotName(t, weekday),
        times: slotTimes(t),
        label: slotLabel(t, weekday),
        otherTimes: other.get(slotKey({ templateId: t.id, weekday })) ?? 0,
        start: t.startTime,
      })),
    )
    .sort((a, b) => order.indexOf(a.weekday) - order.indexOf(b.weekday) || a.start.localeCompare(b.start))
    .map(({ start: _s, ...rest }) => rest);
}

export function planRepeat(input: {
  slots: Slot[];
  templates: RepeatTemplate[];
  shifts: RepeatShift[];
  specialDates: RepeatSpecialDate[];
  /** The person's signup rows (any status) on these shifts. */
  mySignups: { shiftId: string; status: string }[];
  /** Monday of the first week to fill, YYYY-MM-DD. */
  from: string;
  seasonEnd: string;
  now: Date;
}): RepeatPlan {
  const { slots, templates, shifts, specialDates, mySignups, from, seasonEnd, now } = input;
  const plan: RepeatPlan = { toAdd: [], alreadySignedUp: 0, notFilled: [], bySlot: [] };
  const tById = new Map(templates.map((t) => [t.id, t]));
  const mine = new Map(mySignups.map((s) => [s.shiftId, s.status]));
  const special = new Map(specialDates.filter((s) => s.type !== "EXCEPTION").map((s) => [s.date, s]));
  const shiftFor = new Map<string, RepeatShift>();
  for (const s of shifts) {
    if (s.templateId) shiftFor.set(`${s.templateId}:${s.localDate}`, s);
  }
  const isFuture = (s: RepeatShift) => s.startsAt.getTime() > now.getTime();
  const today = formatDateOnly(now);

  for (const slot of slots) {
    const t = tById.get(slot.templateId);
    if (!t) continue;
    const key = slotKey(slot);
    const label = slotName(t, slot.weekday);
    const times = slotTimes(t);
    const adds: SlotAdds = { slotKey: key, slot: label, times, count: 0, otherTimes: [] };
    // First date on or after `from` with the slot's weekday.
    let d = parseDateOnly(from);
    d = addDays(d, (slot.weekday - weekdayOf(d) + 7) % 7);
    for (; formatDateOnly(d) <= seasonEnd; d = addDays(d, 7)) {
      const date = formatDateOnly(d);
      const shift = shiftFor.get(`${slot.templateId}:${date}`);
      if (!shift) {
        if (date < today) continue;
        const sd = special.get(date);
        if (sd) plan.notFilled.push({ localDate: date, slot: label, times, why: sd.type === "FULL_DAY" ? "HOLIDAY_SCHEDULE" : "NO_MEETING", label: sd.label });
        continue;
      }
      if (!isFuture(shift)) continue;
      const own = shiftTimes(shift);
      if (shift.status === "CANCELLED") {
        plan.notFilled.push({ localDate: date, slot: label, times: own, why: "CANCELLED" });
        continue;
      }
      const status = mine.get(shift.id);
      if (status === "DROPPED") {
        plan.notFilled.push({ localDate: date, slot: label, times: own, why: "DROPPED_BEFORE" });
        continue;
      }
      if (status) {
        plan.alreadySignedUp++;
        continue;
      }
      plan.toAdd.push({ shiftId: shift.id, subteamIds: slot.subteamIds, localDate: date, slotKey: key });
      adds.count++;
      if (own !== times) adds.otherTimes.push({ localDate: date, times: own });
    }
    if (adds.count > 0) plan.bySlot.push(adds);
  }
  plan.toAdd.sort((a, b) => a.localDate.localeCompare(b.localDate));
  plan.notFilled.sort((a, b) => a.localDate.localeCompare(b.localDate));
  return plan;
}

/** Mondays of the weeks the plan touches, for the "still breaks a weekly rule" list. */
export function weeksTouched(plan: RepeatPlan): string[] {
  return [...new Set(plan.toAdd.map((a) => weekOf(a.localDate)))].sort();
}

export interface StopPlan {
  /** The signups to drop, by date. */
  toDrop: { signupId: string; shiftId: string; localDate: string; slotKey: string }[];
  /** In slot order; slots with nothing to drop are left out. */
  bySlot: { slotKey: string; slot: string; times: string; count: number }[];
}

/**
 * Stop repeating: the reverse of planRepeat. Every planned signup the person has on one of the
 * slots' shifts that has not started, whoever added it. Leaves everything else alone:
 * dropped and attended signups, cancelled shifts, and shifts already under way.
 */
export function planStop(input: {
  slots: { templateId: string; weekday: number }[];
  templates: RepeatTemplate[];
  shifts: RepeatShift[];
  /** The person's signup rows on these shifts. */
  mySignups: { id: string; shiftId: string; status: string }[];
  now: Date;
}): StopPlan {
  const { slots, templates, shifts, mySignups, now } = input;
  const tById = new Map(templates.map((t) => [t.id, t]));
  const wanted = new Set(slots.map(slotKey));
  const shiftById = new Map(shifts.map((s) => [s.id, s]));
  const plan: StopPlan = { toDrop: [], bySlot: [] };
  const counts = new Map<string, number>();
  for (const signup of mySignups) {
    if (signup.status !== "PLANNED") continue;
    const shift = shiftById.get(signup.shiftId);
    if (!shift?.templateId || shift.status !== "OPEN" || shift.startsAt.getTime() <= now.getTime()) continue;
    const key = slotKey({ templateId: shift.templateId, weekday: weekdayOf(parseDateOnly(shift.localDate)) });
    if (!wanted.has(key)) continue;
    plan.toDrop.push({ signupId: signup.id, shiftId: shift.id, localDate: shift.localDate, slotKey: key });
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  plan.toDrop.sort((a, b) => a.localDate.localeCompare(b.localDate));
  for (const s of slots) {
    const t = tById.get(s.templateId);
    const count = counts.get(slotKey(s)) ?? 0;
    if (t && count > 0) plan.bySlot.push({ slotKey: slotKey(s), slot: slotName(t, s.weekday), times: slotTimes(t), count });
  }
  return plan;
}

/** How many planned, upcoming signups the person has on each slot: what Stop repeating would drop. */
export function stopCounts(input: Omit<Parameters<typeof planStop>[0], "slots">): Map<string, number> {
  const all = input.templates.flatMap((t) => t.weekdays.map((weekday) => ({ templateId: t.id, weekday })));
  return new Map(planStop({ ...input, slots: all }).bySlot.map((b) => [b.slotKey, b.count]));
}
