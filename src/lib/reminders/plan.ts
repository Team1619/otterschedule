/**
 * Which Slack reminders are due. Pure. Each subteam with a
 * webhook gets, in its own channel:
 * - at 6 pm, 3 days before the signup deadline: how many of its primary members have not
 *   signed up (counts, no names);
 * - at 6 pm the evening before each meeting day: that day's shifts with the subteam's counts.
 * A reminder is due only between 6 pm and midnight of its day, so a late restart never
 * sends yesterday's reminder.
 */
import { addDays, formatDateOnly, formatLongDate, formatTime, parseDateOnly } from "@/lib/dates";

export const SEND_AT = "18:00";
export const DEADLINE_DAYS_BEFORE = 3;

export interface ReminderSubteam {
  id: string;
  name: string;
  webhook: string;
  /** Active people whose primary subteam this is (members and mentors). */
  members: string[];
}

export interface ReminderShift {
  id: string;
  localDate: string;
  name: string;
  startLocal: string;
}

export interface ReminderSignup {
  personId: string;
  shiftId: string;
  subteamId: string;
  kind: "MEMBER" | "MENTOR" | "VOLUNTEER";
}

export interface Reminder {
  key: string;
  webhook: string;
  text: string;
}

export function dueReminders(input: {
  /** Local date and time now, in the season's time zone. */
  today: string;
  timeNow: string; // HH:MM
  signupDeadline: string; // local date
  appUrl: string;
  subteams: ReminderSubteam[];
  /** Open work shifts of the season. */
  shifts: ReminderShift[];
  /** Active people's planned signups. */
  signups: ReminderSignup[];
}): Reminder[] {
  const { today, timeNow, signupDeadline, appUrl, subteams, shifts, signups } = input;
  if (timeNow < SEND_AT) return [];
  const out: Reminder[] = [];

  const deadlineDay = formatDateOnly(addDays(parseDateOnly(signupDeadline), -DEADLINE_DAYS_BEFORE));
  if (today === deadlineDay) {
    const signedUp = new Set(signups.map((s) => s.personId));
    for (const t of subteams) {
      const missing = t.members.filter((m) => !signedUp.has(m)).length;
      if (missing === 0) continue;
      out.push({
        key: `deadline:${t.id}:${today}`,
        webhook: t.webhook,
        text:
          `:calendar: Signup deadline is ${formatLongDate(parseDateOnly(signupDeadline))}. ` +
          `${missing} of ${t.members.length} people on ${t.name} have not signed up for any shifts yet. ` +
          `Leads: see who in the app. <${appUrl}/subteam|My subteam>`,
      });
    }
  }

  const tomorrow = formatDateOnly(addDays(parseDateOnly(today), 1));
  const tomorrowsShifts = shifts.filter((s) => s.localDate === tomorrow).sort((a, b) => a.startLocal.localeCompare(b.startLocal));
  if (tomorrowsShifts.length) {
    for (const t of subteams) {
      const lines = tomorrowsShifts.map((sh) => {
        const here = signups.filter((s) => s.shiftId === sh.id && s.subteamId === t.id);
        const members = here.filter((s) => s.kind === "MEMBER").length;
        const mentors = here.filter((s) => s.kind === "MENTOR").length;
        return `• ${formatTime(sh.startLocal)} ${sh.name}: ${members} member${members === 1 ? "" : "s"}, ${mentors} mentor${mentors === 1 ? "" : "s"}`;
      });
      out.push({
        key: `daybefore:${t.id}:${tomorrow}`,
        webhook: t.webhook,
        text: `:wrench: Tomorrow, ${formatLongDate(parseDateOnly(tomorrow))}, ${t.name}:\n${lines.join("\n")}\n<${appUrl}/coverage?subteam=${t.id}|Coverage>`,
      });
    }
  }
  return out;
}
