/**
 * Member weekly checks, per Mon–Sun week:
 * - fewer than the minimum (3; 4 for leads and assistant leads);
 * - no shift on any of the season's required weekdays (by default Tuesday or Thursday);
 * - more than the maximum (soft warning).
 * Skipped in weeks with fewer shifts on the calendar than the season threshold (5), such as
 * the Duluth travel week. The weekday check applies only when the week's calendar has a shift
 * on one of those days (kickoff week may not). Mentors are only checked against their own
 * maximum; volunteers never.
 */
import { parseDateOnly, weekdayList, weekdayOf } from "@/lib/dates";
import { mondayOf } from "@/lib/calendar/weeks";
import { counts, countsAsShift, type RuleShift, type RuleSignup, type Thresholds, type Warning } from "./types";

export const weekOf = (localDate: string) => mondayOf(parseDateOnly(localDate)).toISOString().slice(0, 10);

export interface WeeklyPerson {
  id: string;
  kind: "MEMBER" | "MENTOR" | "VOLUNTEER";
  /** Lead or assistant lead of any subteam (member roles): the higher minimum applies. */
  isLeadOrAssistant: boolean;
}

export interface WeekSummary {
  week: string; // Monday, YYYY-MM-DD
  calendarShifts: number;
  planned: number;
  checked: boolean;
  warnings: Warning[];
}

/** Checks one person's week. `shifts` must include the week's calendar (all its shifts). */
export function checkWeek(
  person: WeeklyPerson,
  week: string,
  shifts: RuleShift[],
  signups: RuleSignup[],
  t: Thresholds,
): WeekSummary {
  const inWeek = shifts.filter((s) => countsAsShift(s) && weekOf(s.localDate) === week);
  const byId = new Map(inWeek.map((s) => [s.id, s]));
  const mine = signups.filter((s) => s.personId === person.id && counts(s) && byId.has(s.shiftId));
  const planned = mine.length;
  const summary: WeekSummary = { week, calendarShifts: inWeek.length, planned, checked: false, warnings: [] };
  if (person.kind === "VOLUNTEER" || inWeek.length < t.minCalendarShiftsForWeeklyCheck) return summary;
  const max = person.kind === "MENTOR" ? t.mentorMaxShiftsPerWeek : t.maxShiftsPerWeek;
  const over: Warning[] =
    max > 0 && planned > max
      ? [{ rule: "WEEKLY_MAXIMUM", scope: week, shortBy: planned - max, message: `${planned} shifts is more than ${max} a week.` }]
      : [];
  if (person.kind === "MENTOR") return { ...summary, warnings: over };
  summary.checked = true;

  const min = person.isLeadOrAssistant ? t.leadMinShiftsPerWeek : t.minShiftsPerWeek;
  if (planned < min) {
    summary.warnings.push({
      rule: "WEEKLY_MINIMUM",
      scope: week,
      shortBy: min - planned,
      message: `${planned} of the ${min} shifts a week${person.isLeadOrAssistant ? " leads need" : " needed"}.`,
    });
  }
  const onRequiredDay = (localDate: string) => t.requiredWeekdays.includes(weekdayOf(parseDateOnly(localDate)));
  if (t.requiredWeekdays.length > 0 && inWeek.some((s) => onRequiredDay(s.localDate))) {
    if (!mine.some((s) => onRequiredDay(byId.get(s.shiftId)!.localDate))) {
      summary.warnings.push({
        rule: "REQUIRED_WEEKDAY",
        scope: week,
        shortBy: 1,
        message: `No ${weekdayList(t.requiredWeekdays)} shift this week.`,
      });
    }
  }
  summary.warnings.push(...over);
  return summary;
}
