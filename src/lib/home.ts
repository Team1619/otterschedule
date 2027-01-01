/**
 * Home: the role line (account menu) and the helpers behind the Home screen. Pure.
 */
import { kindLabel, type PersonKind, type MembershipRole } from "@/lib/permissions";

const LEAD_LABEL: Partial<Record<MembershipRole, string>> = {
  LEAD: "Lead",
  ASSISTANT_LEAD: "Assistant Lead",
  LEAD_MENTOR: "Lead Mentor",
};

/**
 * The role line: the person type, "Team lead" for a member who is one, then each lead role with its subteam ("Fabrication Lead"),
 * then "Planner", "Meal coordinator" and "Admin" where they apply. E.g. "Member · Fabrication Lead",
 * "Mentor · Robot Software Lead Mentor · Planner".
 */
export function roleLine(v: {
  kind: PersonKind;
  isPlanner: boolean;
  isMealCoordinator: boolean;
  isTeamLead?: boolean;
  isAdmin?: boolean;
  memberships: { role: MembershipRole; isPrimary: boolean; subteam: { name: string } }[];
}): string {
  const leads = [...v.memberships]
    .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.subteam.name.localeCompare(b.subteam.name))
    .flatMap((m) => (LEAD_LABEL[m.role] ? [`${m.subteam.name} ${LEAD_LABEL[m.role]}`] : []));
  return [
    kindLabel(v.kind),
    ...(v.isTeamLead && v.kind === "MEMBER" ? ["Team lead"] : []),
    ...leads,
    // Planner rights need a mentor: a flag on anyone else means nothing.
    ...(v.isPlanner && v.kind === "MENTOR" ? ["Planner"] : []),
    ...(v.isMealCoordinator ? ["Meal coordinator"] : []),
    ...(v.isAdmin ? ["Admin"] : []),
  ].join(" · ");
}

const DAY = 86_400_000;
const plus = (date: string, days: number) => new Date(new Date(`${date}T00:00:00Z`).getTime() + days * DAY).toISOString().slice(0, 10);
const weekdayShort = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
const monthDay = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** Monday of the week holding `date` (YYYY-MM-DD). */
export function mondayOfDate(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return plus(date, -((d.getUTCDay() + 6) % 7));
}

/**
 * Where the season stands, for the line under the greeting: before it starts, how long
 * until the signup deadline (or that it has passed: shifts can still be added); during it, which week of how many; after, that
 * it is over.
 */
export function seasonLine(s: { today: string; start: string; end: string; signupDeadline: string }): string {
  if (s.today > s.end) return "The season is over";
  if (s.today < s.start) {
    if (s.today > s.signupDeadline) return `Signup deadline passed, shifts can still be added · the season starts ${weekdayShort(s.start)}, ${monthDay(s.start)}`;
    const days = Math.round((Date.parse(s.signupDeadline) - Date.parse(s.today)) / DAY);
    return days === 0
      ? "The signup deadline is today"
      : `Signup deadline ${weekdayShort(s.signupDeadline)}, ${monthDay(s.signupDeadline)} · ${days} ${days === 1 ? "day" : "days"} left`;
  }
  const week = Math.floor((Date.parse(mondayOfDate(s.today)) - Date.parse(mondayOfDate(s.start))) / (7 * DAY)) + 1;
  const weeks = Math.floor((Date.parse(mondayOfDate(s.end)) - Date.parse(mondayOfDate(s.start))) / (7 * DAY)) + 1;
  return `Week ${week} of ${weeks}`;
}

export interface StripDay {
  date: string;
  /** "M", "T", ... for the narrow strip. */
  letter: string;
  dayOfMonth: number;
  isToday: boolean;
  /** Shifts on the calendar that day (open ones). */
  shifts: number;
  /** The person's planned shifts that day. */
  mine: number;
}

/** Monday to Sunday of the week holding `today`, with the calendar's and the person's shifts per day. */
export function weekStrip(today: string, calendar: { localDate: string; open: boolean }[], mine: { localDate: string }[]): StripDay[] {
  const monday = mondayOfDate(today);
  return [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const date = plus(monday, i);
    return {
      date,
      letter: "MTWTFSS"[i],
      dayOfMonth: Number(date.slice(8)),
      isToday: date === today,
      shifts: calendar.filter((s) => s.open && s.localDate === date).length,
      mine: mine.filter((s) => s.localDate === date).length,
    };
  });
}

/** "Today", "Tomorrow", or "Sat, Jan 9" for a shift's day. */
export function dayWord(date: string, today: string): string {
  if (date === today) return "Today";
  if (date === plus(today, 1)) return "Tomorrow";
  return `${weekdayShort(date)}, ${monthDay(date)}`;
}

/** "the week of Jan 4", for a week's Monday. */
export function weekOfLabel(monday: string): string {
  return `the week of ${monthDay(monday)}`;
}
