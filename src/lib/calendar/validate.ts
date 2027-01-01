/**
 * Validation for the planner's season settings, shift templates and special dates.
 * Pure: takes plain values, returns either parsed data or a list of messages.
 */
import * as z from "zod";
import { isDateOnly, isTime, parseDateOnly, timeToMinutes } from "@/lib/dates";

const dateOnly = z.string().trim().refine(isDateOnly, "Enter a date (YYYY-MM-DD).");
const time = z.string().trim().refine(isTime, "Enter a time as HH:MM (24-hour).");
const intIn = (min: number, max: number) =>
  z.coerce.number().int(`Enter a whole number from ${min} to ${max}.`).min(min).max(max);

export type Result<T> = { ok: true; data: T } | { ok: false; errors: string[] };

function fromZod<T>(r: z.ZodSafeParseResult<T>): Result<T> {
  if (r.success) return { ok: true, data: r.data };
  return {
    ok: false,
    errors: r.error.issues.map((i) => (i.path.length ? `${labelFor(String(i.path[0]))}: ${i.message}` : i.message)),
  };
}

const LABELS: Record<string, string> = {
  name: "Name",
  kickoff: "Kickoff",
  startDate: "Season start",
  endDate: "Season end",
  signupOpens: "Signup opens",
  signupDeadline: "Signup deadline",
  minMentorsPerShift: "Minimum mentors per shift",
  minShiftsPerWeek: "Member minimum shifts per week",
  leadMinShiftsPerWeek: "Lead minimum shifts per week",
  maxShiftsPerWeek: "Member maximum shifts per week",
  longRunDays: "Member days in a row",
  mentorMaxShiftsPerWeek: "Mentor maximum shifts per week",
  mentorLongRunDays: "Mentor days in a row",
  minCalendarShiftsForWeeklyCheck: "Skip weekly checks below",
  lateDropWindowHours: "Late-drop window",
  weekdays: "Days",
  startTime: "Start",
  endTime: "End",
  code: "Code",
  date: "Date",
  endDateRange: "Until",
  type: "Type",
  label: "Label",
};
const labelFor = (k: string) => LABELS[k] ?? k;

// --- Season settings --------------------------------------------------------

export const seasonSchema = z
  .object({
    name: z.string().trim().min(1, "Required.").max(100),
    kickoff: dateOnly,
    startDate: dateOnly,
    endDate: dateOnly,
    signupOpens: dateOnly,
    signupDeadline: dateOnly,
    minMentorsPerShift: intIn(1, 10),
    minShiftsPerWeek: intIn(0, 20),
    leadMinShiftsPerWeek: intIn(0, 20),
    maxShiftsPerWeek: intIn(1, 30),
    longRunDays: intIn(0, 60),
    mentorMaxShiftsPerWeek: intIn(0, 30),
    mentorLongRunDays: intIn(0, 60),
    requiredWeekdays: z.array(intIn(0, 6)).transform((d) => [...new Set(d)].sort()),
    minCalendarShiftsForWeeklyCheck: intIn(0, 30),
    lateDropWindowHours: intIn(0, 168),
    reminderTime: time,
    deadlineReminderDays: intIn(0, 60),
  })
  .superRefine((s, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: "custom", message });
    if (s.endDate < s.startDate) issue("Season end must be on or after the season start.");
    if (s.kickoff < s.startDate || s.kickoff > s.endDate) issue("Kickoff must fall within the season.");
    if (s.signupDeadline < s.signupOpens) issue("Signup deadline must be on or after signup opens.");
    if (s.signupOpens > s.endDate) issue("Signup must open before the season ends.");
    if (s.maxShiftsPerWeek < s.minShiftsPerWeek) issue("Member maximum must be at least the member minimum.");
    if (s.longRunDays === 1 || s.mentorLongRunDays === 1) issue("Days in a row must be at least 2, or 0 to turn it off.");
    if (s.maxShiftsPerWeek < s.leadMinShiftsPerWeek) issue("Member maximum must be at least the lead minimum.");
  });

export type SeasonInput = z.infer<typeof seasonSchema>;

export function validateSeason(input: unknown): Result<SeasonInput> {
  return fromZod(seasonSchema.safeParse(input));
}

// --- Shift templates ---------------------------------------------------------------

export const templateSchema = z
  .object({
    name: z.string().trim().min(1, "Required.").max(80),
    weekdays: z.array(intIn(0, 6)).min(1, "Pick at least one day."),
    startTime: time,
    endTime: time,
    code: z.enum(["M", "A", "E"]).nullable(),
    meals: z.array(z.enum(["LUNCH", "DINNER"])),
  })
  .superRefine((t, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: "custom", message });
    if (isTime(t.startTime) && isTime(t.endTime) && timeToMinutes(t.endTime) <= timeToMinutes(t.startTime)) {
      issue("End must be after start (shifts do not run past midnight).");
    }
    if (!t.code) issue("Shifts need a code (M, A or E).");
  })
  .transform((t) => ({
    ...t,
    weekdays: [...new Set(t.weekdays)].sort((a, b) => a - b),
    meals: [...new Set(t.meals)],
  }));

export type TemplateInput = z.infer<typeof templateSchema>;

export function validateTemplate(input: unknown): Result<TemplateInput> {
  return fromZod(templateSchema.safeParse(input));
}

// --- Special dates --------------------------------------------------------------

/**
 * No-meeting and full-day markers: one date or a range, at most one marker per date.
 * Exceptions: one date, with the one-off shift's times, code and meals. Any number of
 * exceptions may share a date with each other and with a marker.
 */
export const specialDateSchema = z
  .object({
    type: z.enum(["NO_MEETING", "FULL_DAY", "EXCEPTION"]),
    date: dateOnly,
    endDateRange: z.union([dateOnly, z.literal("")]).optional(),
    label: z.string().trim().max(100).default(""),
    startTime: z.union([time, z.literal("")]).optional(),
    endTime: z.union([time, z.literal("")]).optional(),
    code: z.union([z.enum(["M", "A", "E"]), z.literal("")]).optional(),
    meals: z.array(z.enum(["LUNCH", "DINNER"])).default([]),
    mealsServed: z.boolean().default(true),
  })
  .superRefine((s, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: "custom", message });
    // A No meeting day may be unlabelled: it then reads plain "No shifts".
    if (s.type !== "NO_MEETING" && !s.label) ctx.addIssue({ code: "custom", message: "Required.", path: ["label"] });
    if (s.endDateRange && s.endDateRange < s.date) issue("The range must end on or after its first date.");
    if (s.type === "EXCEPTION") {
      if (s.endDateRange && s.endDateRange !== s.date) issue("An exception is for one date. Add one per date.");
      if (!s.startTime || !s.endTime) issue("An exception shift needs a start and an end time.");
      else if (timeToMinutes(s.endTime) <= timeToMinutes(s.startTime)) issue("End must be after start.");
      if (!s.code) issue("An exception shift needs a code (M, A or E).");
    }
  });

export type SpecialDateInput = z.infer<typeof specialDateSchema>;

export type ValidSpecialDates =
  | { type: "NO_MEETING"; label: string; dates: Date[] }
  | { type: "FULL_DAY"; label: string; dates: Date[]; mealsServed: boolean }
  | {
      type: "EXCEPTION";
      label: string;
      dates: [Date];
      startTime: string;
      endTime: string;
      code: "M" | "A" | "E";
      meals: ("LUNCH" | "DINNER")[];
    };

/**
 * Validates a special-date entry against the season and the markers already set.
 * A date holds at most one no-meeting/full-day marker: a special date always wins over the
 * weekly pattern, so two markers on one day would contradict each other.
 */
export function validateSpecialDates(
  input: unknown,
  season: { startDate: Date; endDate: Date },
  existingMarkers: { date: Date; type: string }[],
): Result<ValidSpecialDates> {
  const r = fromZod(specialDateSchema.safeParse(input));
  if (!r.ok) return r;
  const v = r.data;
  const first = parseDateOnly(v.date);
  const last = v.type !== "EXCEPTION" && v.endDateRange ? parseDateOnly(v.endDateRange) : first;
  const dates: Date[] = [];
  for (let d = first; d <= last; d = new Date(d.getTime() + 86_400_000)) dates.push(d);
  if (dates.length > 60) return { ok: false, errors: ["A range can cover at most 60 days."] };

  const errors: string[] = [];
  if (dates.some((d) => d < season.startDate || d > season.endDate)) errors.push("Every date must fall within the season.");
  if (v.type !== "EXCEPTION") {
    const taken = new Set(existingMarkers.filter((e) => e.type !== "EXCEPTION").map((e) => e.date.toISOString().slice(0, 10)));
    const clashes = dates.filter((d) => taken.has(d.toISOString().slice(0, 10)));
    if (clashes.length) {
      errors.push(
        `Already marked: ${clashes.map((d) => d.toISOString().slice(0, 10)).join(", ")}. Remove the existing entry first.`,
      );
    }
  }
  if (errors.length) return { ok: false, errors };
  if (v.type === "EXCEPTION") {
    return {
      ok: true,
      data: {
        type: "EXCEPTION",
        label: v.label,
        dates: [first],
        startTime: v.startTime!,
        endTime: v.endTime!,
        code: v.code as "M" | "A" | "E",
        meals: [...new Set(v.meals)],
      },
    };
  }
  if (v.type === "FULL_DAY") return { ok: true, data: { type: "FULL_DAY", label: v.label, dates, mealsServed: v.mealsServed } };
  return { ok: true, data: { type: "NO_MEETING", label: v.label, dates } };
}
