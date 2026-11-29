/** Calendar navigation helpers (Monday-first weeks), on DATE values. Pure. */
import { addDays, formatDateOnly, isDateOnly, parseDateOnly, weekdayOf } from "@/lib/dates";

/** Monday of the week containing d. */
export function mondayOf(d: Date): Date {
  return addDays(d, -((weekdayOf(d) + 6) % 7));
}

export function weekDays(d: Date): Date[] {
  const mon = mondayOf(d);
  return Array.from({ length: 7 }, (_, i) => addDays(mon, i));
}

/** The weeks (Mon–Sun) covering the month of d, for a month grid. */
export function monthGrid(d: Date): Date[][] {
  const first = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
  const weeks: Date[][] = [];
  for (let w = mondayOf(first); w <= last; w = addDays(w, 7)) weeks.push(weekDays(w));
  return weeks;
}

export function addMonths(d: Date, n: number): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
}

/**
 * The date to show: the requested one if valid, otherwise today (team time zone), kept inside
 * the season so the calendar never opens on an empty page.
 */
export function pickDate(requested: string | undefined, today: string, season: { startDate: Date; endDate: Date }): Date {
  const d = requested && isDateOnly(requested) ? parseDateOnly(requested) : parseDateOnly(today);
  if (requested && isDateOnly(requested)) return d;
  if (d < season.startDate) return season.startDate;
  if (d > season.endDate) return season.endDate;
  return d;
}

export const iso = formatDateOnly;
