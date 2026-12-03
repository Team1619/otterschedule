/**
 * Coverage's gap lists, grouped by week so a long season reads at a glance: "Week of Jan 11:
 * Mon 11, Tue 12, Thu 14". Weeks start on Monday; no year (it is one season). Pure; dates are
 * YYYY-MM-DD.
 */
import { mondayOfDate } from "@/lib/home";

export interface WeekGroup<T> {
  /** The week's Monday. */
  monday: string;
  items: T[];
}

const utc = (date: string) => new Date(`${date}T00:00:00Z`);
const fmt = (date: string, o: Intl.DateTimeFormatOptions) => utc(date).toLocaleDateString("en-US", { ...o, timeZone: "UTC" });

/** Items grouped by the week of their date, soonest first; within a week, by date. */
export function byWeek<T>(items: T[], dateOf: (t: T) => string): WeekGroup<T>[] {
  const weeks = new Map<string, T[]>();
  for (const t of [...items].sort((a, b) => dateOf(a).localeCompare(dateOf(b)))) {
    const monday = mondayOfDate(dateOf(t));
    weeks.set(monday, [...(weeks.get(monday) ?? []), t]);
  }
  return [...weeks].sort(([a], [b]) => a.localeCompare(b)).map(([monday, list]) => ({ monday, items: list }));
}

/** "Week of Jan 11". */
export function weekLabel(monday: string): string {
  return `Week of ${fmt(monday, { month: "short", day: "numeric" })}`;
}

/**
 * The days of one week, short: "Mon 11, Tue 12, Thu 14". The month is named only where it
 * differs from the week's Monday ("Mon 29, Thu Apr 1").
 */
export function dayList(dates: string[], monday: string): string {
  const month = monday.slice(0, 7);
  return dates
    .map((d) => `${fmt(d, { weekday: "short" })} ${d.slice(0, 7) === month ? Number(d.slice(8)) : fmt(d, { month: "short", day: "numeric" })}`)
    .join(", ");
}

/** "Sat, Jan 9". */
export function shortDate(date: string): string {
  return fmt(date, { weekday: "short", month: "short", day: "numeric" });
}
