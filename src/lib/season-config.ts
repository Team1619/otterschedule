/**
 * Season config file: a team's whole season (dates, rules, subteams, shift templates and
 * special dates) as JSON, read by `npm run setup:season -- <file>` and by the dev seed.
 * Pure: parses and checks the file and returns plain data; prisma/season-setup.ts writes it.
 * An example lives in config/examples/team-1619/season.json.
 */
import { z } from "zod";
import { templateSchema } from "@/lib/calendar/validate";
import { isDateOnly, parseDateOnly, zonedTimeToUtc } from "@/lib/dates";

const dateOnly = z.string().refine(isDateOnly, "Use a date as YYYY-MM-DD.");
const timeZone = z.string().refine((tz) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}, "Use an IANA time zone such as America/Denver.");
const count = (max: number) => z.number().int().min(0).max(max);
const runDays = count(60).refine((n) => n !== 1, "Use 2 or more, or 0 to turn it off.");

const rulesSchema = z
  .object({
    minMentorsPerShift: z.number().int().min(1).max(10).default(2),
    minShiftsPerWeek: count(20).default(3),
    leadMinShiftsPerWeek: count(20).default(4),
    maxShiftsPerWeek: z.number().int().min(1).max(30).default(7),
    /** 0 turns these three off. */
    longRunDays: runDays.default(6),
    mentorMaxShiftsPerWeek: count(30).default(7),
    mentorLongRunDays: runDays.default(6),
    requiredWeekdays: z.array(z.number().int().min(0).max(6)).default([2, 4]).transform((d) => [...new Set(d)].sort()),
    minCalendarShiftsForWeeklyCheck: count(30).default(5),
    lateDropWindowHours: count(168).default(24),
    reminderTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM.").default("18:00"),
    deadlineReminderDays: count(60).default(3),
  })
  .strict();

const subteamSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    assistantLeadRequired: z.boolean().default(false),
    requiredSkills: z.array(z.string().trim().min(1)).default([]),
    /** Members per shift: minimum, goal, optimal and cap (a warning, never a block). */
    memberTargets: z
      .object({ min: count(100), goal: count(100), optimal: count(100), cap: count(100) })
      .strict()
      .refine((t) => t.min <= t.goal && t.goal <= t.optimal && t.optimal <= t.cap, "Targets must be in order: min ≤ goal ≤ optimal ≤ cap.")
      .optional(),
  })
  .strict();

const specialRangeSchema = z
  .object({
    type: z.enum(["NO_MEETING", "FULL_DAY"]),
    from: dateOnly,
    to: dateOnly,
    /** A no-meeting day may be blank (it reads plain "No shifts"); full days need a label. */
    label: z.string().trim().max(100).default(""),
    /** Full days only: whether their shifts serve meals. */
    mealsServed: z.boolean().default(true),
  })
  .strict()
  .refine((r) => r.to >= r.from, "A range must end on or after its first date.")
  .refine((r) => r.type === "NO_MEETING" || r.label !== "", "Full days need a label.");

export const seasonConfigSchema = z
  .object({
    $schema: z.string().optional(),
    name: z.string().trim().min(1).max(100),
    timeZone,
    kickoff: dateOnly,
    startDate: dateOnly,
    endDate: dateOnly,
    /** Signup opens at the start of this day and closes at the end of the deadline day, team time. */
    signupOpens: dateOnly,
    signupDeadline: dateOnly,
    rules: rulesSchema.default(rulesSchema.parse({})),
    subteams: z.array(subteamSchema).min(1, "List at least one subteam."),
    templates: z.array(templateSchema).min(1, "List at least one shift template."),
    specialDates: z.array(specialRangeSchema).default([]),
  })
  .strict()
  .superRefine((s, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: "custom", message });
    if (s.endDate < s.startDate) issue("endDate must be on or after startDate.");
    if (s.kickoff < s.startDate || s.kickoff > s.endDate) issue("kickoff must fall within the season.");
    if (s.signupDeadline < s.signupOpens) issue("signupDeadline must be on or after signupOpens.");
    if (s.rules.maxShiftsPerWeek < Math.max(s.rules.minShiftsPerWeek, s.rules.leadMinShiftsPerWeek)) {
      issue("rules.maxShiftsPerWeek must be at least both weekly minimums.");
    }
    const dupes = (names: string[]) => names.filter((n, i) => names.indexOf(n) !== i);
    for (const n of dupes(s.subteams.map((t) => t.name))) issue(`Subteam "${n}" is listed twice.`);
    for (const n of dupes(s.templates.map((t) => t.name))) issue(`Template "${n}" is listed twice.`);
    const marked = new Map<string, string>();
    for (const r of s.specialDates) {
      for (const d of expandRange(r.from, r.to)) {
        if (d < s.startDate || d > s.endDate) issue(`Special date ${d} is outside the season.`);
        if (marked.has(d)) issue(`${d} is marked twice.`);
        marked.set(d, r.type);
      }
    }
  });

export type SeasonConfig = z.infer<typeof seasonConfigSchema>;

function expandRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = parseDateOnly(from); d <= parseDateOnly(to); d = new Date(d.getTime() + 86_400_000)) {
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

/** Parses a season config (already JSON-decoded). Errors name the field they are about. */
export function parseSeasonConfig(input: unknown): { ok: true; config: SeasonConfig } | { ok: false; errors: string[] } {
  const r = seasonConfigSchema.safeParse(input);
  if (r.success) return { ok: true, config: r.data };
  return { ok: false, errors: r.error.issues.map((i) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message)) };
}

/** The Season row the config describes, with signup times as instants in the team's zone. */
export function seasonRow(c: SeasonConfig) {
  return {
    name: c.name,
    timeZone: c.timeZone,
    kickoff: parseDateOnly(c.kickoff),
    startDate: parseDateOnly(c.startDate),
    endDate: parseDateOnly(c.endDate),
    signupOpens: zonedTimeToUtc(c.signupOpens, "00:00", c.timeZone),
    signupDeadline: new Date(zonedTimeToUtc(c.signupDeadline, "23:59", c.timeZone).getTime() + 59_000),
    ...c.rules,
  };
}

export function subteamRows(c: SeasonConfig) {
  return c.subteams.map((s) => ({
    name: s.name,
    assistantLeadRequired: s.assistantLeadRequired,
    requiredSkills: s.requiredSkills,
    memberMin: s.memberTargets?.min ?? null,
    memberGoal: s.memberTargets?.goal ?? null,
    memberOptimal: s.memberTargets?.optimal ?? null,
    memberCap: s.memberTargets?.cap ?? null,
  }));
}

/** One row per marked date (ranges expanded). */
export function specialDateRows(c: SeasonConfig) {
  return c.specialDates.flatMap((r) =>
    expandRange(r.from, r.to).map((date) => ({ type: r.type, date, label: r.label, mealsServed: r.mealsServed })),
  );
}
