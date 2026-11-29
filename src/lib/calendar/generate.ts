/**
 * Season generator: plan the shifts that should exist, then reconcile them with the shifts
 * that do. Pure functions, no database.
 */
import { addDays, formatDateOnly, weekdayOf, zonedTimeToUtc } from "@/lib/dates";

/** Leads meetings were taken out of the app (Nov 23, 2026): every shift is a work shift. */
export type ShiftType = "WORK_SHIFT" | "LEADS_MEETING";
export type ShiftCode = "M" | "A" | "E";
export type Meal = "LUNCH" | "DINNER";

const SATURDAY = 6;

export interface SeasonForPlan {
  startDate: Date; // DATE (UTC midnight)
  endDate: Date;
  timeZone: string;
}

export interface TemplateForPlan {
  id: string;
  name: string;
  type: ShiftType;
  weekdays: number[];
  startTime: string;
  endTime: string;
  code: ShiftCode | null;
  meals: Meal[];
}

export interface SpecialDateForPlan {
  id: string;
  date: Date;
  type: "NO_MEETING" | "FULL_DAY" | "EXCEPTION";
  label: string;
  startTime: string | null;
  endTime: string | null;
  code: ShiftCode | null;
  meals: Meal[];
  /** Full days: false serves no meals on that day's shifts. */
  mealsServed: boolean;
}

/** The details the generator owns on a shift. */
export interface ShiftDetails {
  type: ShiftType;
  name: string;
  startLocal: string;
  endLocal: string;
  startsAt: Date;
  endsAt: Date;
  code: ShiftCode | null;
  meals: Meal[];
}

export interface PlannedShift extends ShiftDetails {
  key: string;
  templateId: string | null;
  specialDateId: string | null;
  localDate: string; // YYYY-MM-DD
}

export const templateKey = (templateId: string, localDate: string) => `template:${templateId}:${localDate}`;
export const exceptionKey = (specialDateId: string) => `exception:${specialDateId}`;

/**
 * The shifts that should exist for a season.
 * - No meeting date: nothing from templates.
 * - Full day: the Saturday shifts instead of that weekday's own shifts, without their meals
 *   if the date's "meals served" switch is off.
 * - Otherwise: every template whose days include that weekday.
 * - Every exception adds its own one-off shift, whatever else the date has.
 */
export function planSeason(
  season: SeasonForPlan,
  templates: TemplateForPlan[],
  specialDates: SpecialDateForPlan[],
): PlannedShift[] {
  const markers = new Map<string, SpecialDateForPlan>();
  for (const s of specialDates) {
    if (s.type !== "EXCEPTION") markers.set(formatDateOnly(s.date), s);
  }
  const work = templates.filter((t) => t.type === "WORK_SHIFT");

  const at = (localDate: string, time: string) => zonedTimeToUtc(localDate, time, season.timeZone);
  const out: PlannedShift[] = [];

  for (let d = season.startDate; d.getTime() <= season.endDate.getTime(); d = addDays(d, 1)) {
    const localDate = formatDateOnly(d);
    const marker = markers.get(localDate);
    if (marker?.type === "NO_MEETING") continue;
    const fullDay = marker?.type === "FULL_DAY";
    const weekday = weekdayOf(d);
    const workDay = fullDay ? SATURDAY : weekday;
    const todays = work.filter((t) => t.weekdays.includes(workDay));
    for (const t of todays) {
      out.push({
        key: templateKey(t.id, localDate),
        templateId: t.id,
        specialDateId: null,
        localDate,
        type: t.type,
        name: t.name,
        startLocal: t.startTime,
        endLocal: t.endTime,
        startsAt: at(localDate, t.startTime),
        endsAt: at(localDate, t.endTime),
        code: t.code,
        meals: fullDay && !marker.mealsServed ? [] : [...t.meals],
      });
    }
  }

  for (const s of specialDates) {
    if (s.type !== "EXCEPTION" || !s.startTime || !s.endTime) continue;
    if (s.date < season.startDate || s.date > season.endDate) continue;
    const localDate = formatDateOnly(s.date);
    out.push({
      key: exceptionKey(s.id),
      templateId: null,
      specialDateId: s.id,
      localDate,
      type: "WORK_SHIFT",
      name: s.label,
      startLocal: s.startTime,
      endLocal: s.endTime,
      startsAt: at(localDate, s.startTime),
      endsAt: at(localDate, s.endTime),
      code: s.code,
      meals: [...s.meals],
    });
  }

  return out.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.name.localeCompare(b.name));
}

// --- Reconcile ------------------------------------------------------------------------

export interface ExistingShift extends ShiftDetails {
  id: string;
  templateId: string | null;
  specialDateId: string | null;
  localDate: string;
  status: "OPEN" | "CANCELLED";
  manualOverride: boolean;
  /** Every signup row, including dropped ones: signup rows are history. */
  signupCount: number;
}

export interface ShiftChange {
  id: string;
  name: string;
  localDate: string;
  startLocal: string;
  signupCount: number;
}

export interface Reconciliation {
  create: PlannedShift[];
  update: (ShiftChange & { data: ShiftDetails; before: ShiftDetails })[];
  reopen: (ShiftChange & { data: ShiftDetails; before: ShiftDetails })[];
  cancel: ShiftChange[];
  delete: ShiftChange[];
  unchanged: number;
}

export function keyOf(s: { templateId: string | null; specialDateId: string | null; localDate: string }): string | null {
  if (s.templateId) return templateKey(s.templateId, s.localDate);
  if (s.specialDateId) return exceptionKey(s.specialDateId);
  return null; // history: its template or exception is gone
}

const sameList = <T,>(a: T[], b: T[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join();

export function detailsOf(s: ShiftDetails): ShiftDetails {
  return {
    type: s.type,
    name: s.name,
    startLocal: s.startLocal,
    endLocal: s.endLocal,
    startsAt: s.startsAt,
    endsAt: s.endsAt,
    code: s.code,
    meals: [...s.meals],
  };
}

export function sameDetails(a: ShiftDetails, b: ShiftDetails): boolean {
  return (
    a.type === b.type &&
    a.name === b.name &&
    a.startLocal === b.startLocal &&
    a.endLocal === b.endLocal &&
    a.startsAt.getTime() === b.startsAt.getTime() &&
    a.endsAt.getTime() === b.endsAt.getTime() &&
    a.code === b.code &&
    sameList(a.meals, b.meals)
  );
}

/**
 * What to change so the future matches the plan. Shifts that have started are frozen, and a
 * shift with any signup row is cancelled, never deleted. Manual overrides stand while the
 * shift is still planned.
 */
export function reconcile(desired: PlannedShift[], existing: ExistingShift[], now: Date): Reconciliation {
  const r: Reconciliation = { create: [], update: [], reopen: [], cancel: [], delete: [], unchanged: 0 };
  const isFuture = (s: { startsAt: Date }) => s.startsAt.getTime() > now.getTime();

  const existingByKey = new Map<string, ExistingShift>();
  const pastKeys = new Set<string>();
  for (const e of existing) {
    const key = keyOf(e);
    if (!key) continue;
    if (isFuture(e)) existingByKey.set(key, e);
    else pastKeys.add(key);
  }

  const desiredKeys = new Set<string>();
  for (const p of desired) {
    // Still planned, whatever its start time: never treat it as "no longer planned" below.
    // (Retiming a template to earlier today must not remove tonight's shift; it stays as is.)
    desiredKeys.add(p.key);
    if (!isFuture(p) || pastKeys.has(p.key)) {
      if (existingByKey.has(p.key)) r.unchanged++;
      continue;
    }
    const e = existingByKey.get(p.key);
    if (!e) {
      r.create.push(p);
      continue;
    }
    const change = { id: e.id, name: e.name, localDate: e.localDate, startLocal: e.startLocal, signupCount: e.signupCount };
    if (e.manualOverride) {
      r.unchanged++;
    } else if (e.status === "CANCELLED") {
      r.reopen.push({ ...change, data: detailsOf(p), before: detailsOf(e) });
    } else if (!sameDetails(p, e)) {
      r.update.push({ ...change, data: detailsOf(p), before: detailsOf(e) });
    } else {
      r.unchanged++;
    }
  }

  for (const [key, e] of existingByKey) {
    if (desiredKeys.has(key)) continue;
    const change = { id: e.id, name: e.name, localDate: e.localDate, startLocal: e.startLocal, signupCount: e.signupCount };
    if (e.signupCount === 0) r.delete.push(change);
    else if (e.status === "OPEN") r.cancel.push(change);
    else r.unchanged++;
  }
  return r;
}

export function changeCount(r: Reconciliation): number {
  return r.create.length + r.update.length + r.reopen.length + r.cancel.length + r.delete.length;
}
