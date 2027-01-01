/**
 * How heavy someone's season is, so leads and mentors can spot burnout early: shifts and hours
 * per week, weeks over the weekly maximum, and long runs of days without a break. Members and
 * mentors each have their own limits (limitsFor); they warn, they never block. Pure.
 */
import { addDays, formatDateOnly, parseDateOnly, timeToMinutes } from "@/lib/dates";
import { countsAsShift, type Thresholds } from "./types";
import { weekOf } from "./weekly";

export interface WorkShift {
  id: string;
  localDate: string; // YYYY-MM-DD
  startLocal: string; // HH:MM
  endLocal: string;
  status: "OPEN" | "CANCELLED";
}

export interface WorkWeek {
  week: string; // Monday, YYYY-MM-DD
  shifts: number;
  hours: number;
  over: boolean;
}

export interface Run {
  from: string;
  to: string;
  days: number;
}

export interface Workload {
  weeks: WorkWeek[];
  shifts: number;
  hours: number;
  /** The most shifts in any one week. */
  busiest: number;
  /** Runs of at least the person's long-run limit of days in a row with a shift. */
  longRuns: Run[];
}

/** Hours at the shop on one day. Shifts that overlap (9–1 and 12–5) count the overlap once. */
export function hoursOn(shifts: Pick<WorkShift, "startLocal" | "endLocal">[]): number {
  const spans = shifts.map((s) => [timeToMinutes(s.startLocal), timeToMinutes(s.endLocal)]).sort((a, b) => a[0] - b[0]);
  let total = 0;
  let until = 0;
  for (const [start, end] of spans) {
    total += Math.max(0, end - Math.max(start, until));
    until = Math.max(until, end);
  }
  return total / 60;
}

/** Runs of consecutive dates, at least `min` long. */
export function runsOf(dates: string[], min: number): Run[] {
  const runs: Run[] = [];
  for (const d of [...new Set(dates)].sort()) {
    const last = runs.at(-1);
    if (last && formatDateOnly(addDays(parseDateOnly(last.to), 1)) === d) {
      last.to = d;
      last.days++;
    } else runs.push({ from: d, to: d, days: 1 });
  }
  return runs.filter((r) => r.days >= min);
}

/** The burnout limits, as season settings. 0 turns one off. */
export interface BurnoutLimits {
  maxShiftsPerWeek: number;
  longRunDays: number;
  mentorMaxShiftsPerWeek: number;
  mentorLongRunDays: number;
}

/** The weekly maximum and long run for a kind of person; Infinity where there is no limit. */
export function limitsFor(kind: "MEMBER" | "MENTOR" | "VOLUNTEER", t: BurnoutLimits): { max: number; run: number } {
  const on = (n: number) => (n > 0 ? n : Infinity);
  if (kind === "MEMBER") return { max: on(t.maxShiftsPerWeek), run: on(t.longRunDays) };
  if (kind === "MENTOR") return { max: on(t.mentorMaxShiftsPerWeek), run: on(t.mentorLongRunDays) };
  return { max: Infinity, run: Infinity };
}

/** One person's season. `calendar` is every shift of the season; `mine` the ids they are on. */
export function workloadOf(
  kind: "MEMBER" | "MENTOR" | "VOLUNTEER",
  mine: Set<string>,
  calendar: WorkShift[],
  t: Pick<Thresholds, "minCalendarShiftsForWeeklyCheck"> & BurnoutLimits,
): Workload {
  const open = calendar.filter(countsAsShift);
  const byWeek = new Map<string, WorkShift[]>();
  for (const s of open) byWeek.set(weekOf(s.localDate), [...(byWeek.get(weekOf(s.localDate)) ?? []), s]);
  const limits = limitsFor(kind, t);
  const weeks = [...byWeek].sort(([a], [b]) => a.localeCompare(b)).map(([week, all]) => {
    const own = all.filter((s) => mine.has(s.id));
    const days = [...new Set(own.map((s) => s.localDate))];
    return {
      week,
      shifts: own.length,
      hours: days.reduce((n, d) => n + hoursOn(own.filter((s) => s.localDate === d)), 0),
      over: all.length >= t.minCalendarShiftsForWeeklyCheck && own.length > limits.max,
    };
  });
  return {
    weeks,
    shifts: weeks.reduce((n, w) => n + w.shifts, 0),
    hours: weeks.reduce((n, w) => n + w.hours, 0),
    busiest: Math.max(0, ...weeks.map((w) => w.shifts)),
    longRuns: runsOf(open.filter((s) => mine.has(s.id)).map((s) => s.localDate), limits.run),
  };
}

/** The warnings still ahead on `today`: the current week and later, and runs not over yet. */
export function aheadOf(w: Workload, today: string): { overWeeks: WorkWeek[]; longRuns: Run[] } {
  return {
    overWeeks: w.weeks.filter((x) => x.over && x.week >= weekOf(today)),
    longRuns: w.longRuns.filter((r) => r.to >= today),
  };
}

/** "31", "4.5": hours to the nearest half. */
export const hoursText = (h: number) => String(Math.round(h * 2) / 2);
