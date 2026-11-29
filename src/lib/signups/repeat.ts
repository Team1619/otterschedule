/**
 * Repeat weekly. Pure: plans which shifts a
 * weekly pattern adds. Only ever adds; never touches a shift the person already has a row for.
 */
import { addDays, formatDateOnly, parseDateOnly, weekdayOf, WEEKDAYS } from "@/lib/dates";
import { weekOf } from "@/lib/rules/weekly";

/** One shift template on one weekday, e.g. "Tuesday, Weekday evening". */
export interface Slot {
  templateId: string;
  weekday: number; // 0 = Sunday ... 6 = Saturday
  subteamId: string;
}

export interface RepeatTemplate {
  id: string;
  name: string;
  type: "WORK_SHIFT" | "LEADS_MEETING";
  weekdays: number[];
  startTime: string;
}

export interface RepeatShift {
  id: string;
  templateId: string | null;
  localDate: string;
  type: "WORK_SHIFT" | "LEADS_MEETING";
  status: "OPEN" | "CANCELLED";
  startsAt: Date;
}

export interface RepeatSpecialDate {
  date: string;
  type: "NO_MEETING" | "FULL_DAY" | "EXCEPTION";
  label: string;
}

export interface NotFilled {
  localDate: string;
  slot: string;
  why: "HOLIDAY_SCHEDULE" | "NO_MEETING" | "DROPPED_BEFORE" | "CANCELLED";
  label?: string;
}

export interface RepeatPlan {
  toAdd: { shiftId: string; subteamId: string; localDate: string; slotKey: string }[];
  alreadySignedUp: number;
  notFilled: NotFilled[];
  perSlot: Record<string, number>;
}

export const slotKey = (s: { templateId: string; weekday: number }) => `${s.templateId}:${s.weekday}`;

export function slotLabel(t: { name: string }, weekday: number): string {
  return `${WEEKDAYS[weekday]} · ${t.name}`;
}

/** Rejects slots that are not a work-shift template on one of its own weekdays. */
export function invalidSlots(slots: Slot[], templates: RepeatTemplate[]): Slot[] {
  const byId = new Map(templates.map((t) => [t.id, t]));
  return slots.filter((s) => {
    const t = byId.get(s.templateId);
    return !t || t.type !== "WORK_SHIFT" || !t.weekdays.includes(s.weekday);
  });
}

/** Every slot of the given templates, Monday first, then by start time. */
export function allSlots(templates: RepeatTemplate[]): { templateId: string; weekday: number; label: string }[] {
  const order = [1, 2, 3, 4, 5, 6, 0];
  return templates
    .filter((t) => t.type === "WORK_SHIFT")
    .flatMap((t) => t.weekdays.map((weekday) => ({ templateId: t.id, weekday, label: slotLabel(t, weekday), start: t.startTime })))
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
  const plan: RepeatPlan = { toAdd: [], alreadySignedUp: 0, notFilled: [], perSlot: {} };
  const tById = new Map(templates.map((t) => [t.id, t]));
  const mine = new Map(mySignups.map((s) => [s.shiftId, s.status]));
  const special = new Map(specialDates.filter((s) => s.type !== "EXCEPTION").map((s) => [s.date, s]));
  const shiftFor = new Map<string, RepeatShift>();
  for (const s of shifts) {
    if (s.type === "WORK_SHIFT" && s.templateId) shiftFor.set(`${s.templateId}:${s.localDate}`, s);
  }
  const isFuture = (s: RepeatShift) => s.startsAt.getTime() > now.getTime();
  const today = formatDateOnly(now);

  for (const slot of slots) {
    const t = tById.get(slot.templateId);
    if (!t) continue;
    const key = slotKey(slot);
    const label = slotLabel(t, slot.weekday);
    plan.perSlot[key] = 0;
    // First date on or after `from` with the slot's weekday.
    let d = parseDateOnly(from);
    d = addDays(d, (slot.weekday - weekdayOf(d) + 7) % 7);
    for (; formatDateOnly(d) <= seasonEnd; d = addDays(d, 7)) {
      const date = formatDateOnly(d);
      const shift = shiftFor.get(`${slot.templateId}:${date}`);
      if (!shift) {
        if (date < today) continue;
        const sd = special.get(date);
        if (sd) plan.notFilled.push({ localDate: date, slot: label, why: sd.type === "FULL_DAY" ? "HOLIDAY_SCHEDULE" : "NO_MEETING", label: sd.label });
        continue;
      }
      if (!isFuture(shift)) continue;
      if (shift.status === "CANCELLED") {
        plan.notFilled.push({ localDate: date, slot: label, why: "CANCELLED" });
        continue;
      }
      const status = mine.get(shift.id);
      if (status === "DROPPED") {
        plan.notFilled.push({ localDate: date, slot: label, why: "DROPPED_BEFORE" });
        continue;
      }
      if (status) {
        plan.alreadySignedUp++;
        continue;
      }
      plan.toAdd.push({ shiftId: shift.id, subteamId: slot.subteamId, localDate: date, slotKey: key });
      plan.perSlot[key]++;
    }
  }
  plan.toAdd.sort((a, b) => a.localDate.localeCompare(b.localDate));
  plan.notFilled.sort((a, b) => a.localDate.localeCompare(b.localDate));
  return plan;
}

/** Mondays of the weeks the plan touches, for the "still breaks a weekly rule" list. */
export function weeksTouched(plan: RepeatPlan): string[] {
  return [...new Set(plan.toAdd.map((a) => weekOf(a.localDate)))].sort();
}
