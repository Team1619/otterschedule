import { ActionForm } from "@/components/action-form";
import { FilterChip, TextField } from "@/components/m3";
import { PageHeader } from "@/components/page-header";
import { formatDateOnly, WEEKDAYS, zonedDate } from "@/lib/dates";
import { getActiveSeason } from "@/lib/season";
import { requirePlanner } from "@/lib/session";
import { updateSeason } from "../actions";
import { NoSeason } from "@/components/no-season";

export const dynamic = "force-dynamic";

export default async function SeasonSettingsPage() {
  await requirePlanner();
  const s = await getActiveSeason();
  if (!s) return <NoSeason />;
  const num = (name: string, label: string, value: number, hint?: string) => (
    <TextField label={label} name={name} type="number" inputMode="numeric" defaultValue={value} required supportingText={hint} />
  );
  const date = (name: string, label: string, value: string, hint?: string) => (
    <TextField label={label} name={name} type="date" defaultValue={value} required supportingText={hint} />
  );
  const group = "grid gap-4 rounded-shape-md border border-outline-variant p-4 pt-2 medium:grid-cols-2";
  const legend = "px-1 text-title-s text-on-surface";
  return (
    <section className="space-y-6">
      <PageHeader title="Season settings" back={{ href: "/planner", label: "Planner" }}>
        Time zone: {s.timeZone}
      </PageHeader>
      <ActionForm action={updateSeason} testId="season-form" className="max-w-3xl space-y-6">
        <TextField label="Name" name="name" defaultValue={s.name} required />
        <fieldset className={group}>
          <legend className={legend}>Dates</legend>
          {date("kickoff", "Kickoff", formatDateOnly(s.kickoff))}
          {date("startDate", "Season start", formatDateOnly(s.startDate))}
          {date("endDate", "Season end", formatDateOnly(s.endDate))}
          {date("signupOpens", "Signup opens", zonedDate(s.signupOpens, s.timeZone), "From the start of this day")}
          {date("signupDeadline", "Signup deadline", zonedDate(s.signupDeadline, s.timeZone), "Until the end of this day")}
        </fieldset>
        <fieldset className={group}>
          <legend className={legend}>Rules</legend>
          {num("minMentorsPerShift", "Minimum mentors per shift", s.minMentorsPerShift, "The safety rule: fewer flags the shift and alerts planners.")}
          {num("minShiftsPerWeek", "Member minimum shifts per week", s.minShiftsPerWeek)}
          {num("leadMinShiftsPerWeek", "Lead and assistant-lead minimum per week", s.leadMinShiftsPerWeek)}
          {num(
            "minCalendarShiftsForWeeklyCheck",
            "Skip weekly checks in weeks with fewer shifts than",
            s.minCalendarShiftsForWeeklyCheck,
          )}
          {num("lateDropWindowHours", "Late-drop window (hours before a shift)", s.lateDropWindowHours)}
          <fieldset className="medium:col-span-2" data-testid="required-weekdays">
            <legend className="mb-2 text-body-m text-on-surface">Members need a shift on one of these days each week</legend>
            <div className="flex flex-wrap gap-2">
              {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                <FilterChip key={d} name="requiredWeekdays" value={d} defaultChecked={s.requiredWeekdays.includes(d)}>
                  {WEEKDAYS[d]}
                </FilterChip>
              ))}
            </div>
            <p className="mt-2 text-body-s text-on-surface-variant">Leave all unticked to turn this rule off.</p>
          </fieldset>
        </fieldset>
        <fieldset className={group} data-testid="burnout-limits">
          <legend className={legend}>Burnout warnings</legend>
          <p className="text-body-m text-on-surface-variant medium:col-span-2">
            Past these, people are warned when they sign up and listed under Worth a check-in. They never block a signup.
          </p>
          {num("maxShiftsPerWeek", "Members: most shifts in a week", s.maxShiftsPerWeek)}
          {num("longRunDays", "Members: days in a row that are too many", s.longRunDays, "0 turns it off")}
          {num("mentorMaxShiftsPerWeek", "Mentors: most shifts in a week", s.mentorMaxShiftsPerWeek, "0 turns it off")}
          {num("mentorLongRunDays", "Mentors: days in a row that are too many", s.mentorLongRunDays, "0 turns it off")}
        </fieldset>
        <fieldset className={group}>
          <legend className={legend}>Slack reminders</legend>
          <TextField label="Send at" name="reminderTime" type="time" defaultValue={s.reminderTime} required supportingText="Team time" />
          {num("deadlineReminderDays", "Signup reminder, days before the deadline", s.deadlineReminderDays)}
        </fieldset>
      </ActionForm>
    </section>
  );
}
