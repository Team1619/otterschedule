import { ActionForm, Field, inputClass } from "@/components/action-form";
import { BackLink } from "@/components/back-link";
import { formatDateOnly, zonedDate } from "@/lib/dates";
import { getActiveSeason } from "@/lib/season";
import { requirePlanner } from "@/lib/session";
import { updateSeason } from "../actions";

export const dynamic = "force-dynamic";

export default async function SeasonSettingsPage() {
  await requirePlanner();
  const s = await getActiveSeason();
  if (!s) return <p>No active season yet.</p>;
  const num = (name: string, label: string, value: number, hint?: string) => (
    <Field label={label} hint={hint}>
      <input name={name} type="number" inputMode="numeric" defaultValue={value} required className={inputClass} />
    </Field>
  );
  const date = (name: string, label: string, value: string, hint?: string) => (
    <Field label={label} hint={hint}>
      <input name={name} type="date" defaultValue={value} required className={inputClass} />
    </Field>
  );
  return (
    <section className="space-y-4">
      <BackLink />
      <h1 className="text-2xl font-semibold">Season settings</h1>
      <ActionForm action={updateSeason} testId="season-form">
        <Field label="Name">
          <input name="name" defaultValue={s.name} required className={inputClass} />
        </Field>
        <p className="text-sm text-muted-foreground">Time zone: {s.timeZone}</p>
        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="mb-2 font-medium">Dates</legend>
          {date("kickoff", "Kickoff", formatDateOnly(s.kickoff))}
          {date("startDate", "Season start", formatDateOnly(s.startDate))}
          {date("endDate", "Season end", formatDateOnly(s.endDate))}
          {date("signupOpens", "Signup opens", zonedDate(s.signupOpens, s.timeZone), "From the start of this day")}
          {date("signupDeadline", "Signup deadline", zonedDate(s.signupDeadline, s.timeZone), "Until the end of this day")}
        </fieldset>
        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="mb-2 font-medium">Rules</legend>
          {num("minMentorsPerShift", "Minimum mentors per shift", s.minMentorsPerShift)}
          {num("minShiftsPerWeek", "Member minimum shifts per week", s.minShiftsPerWeek)}
          {num("leadMinShiftsPerWeek", "Lead and assistant-lead minimum per week", s.leadMinShiftsPerWeek)}
          {num("maxShiftsPerWeek", "Member maximum per week (warning)", s.maxShiftsPerWeek)}
          {num(
            "minCalendarShiftsForWeeklyCheck",
            "Skip weekly checks in weeks with fewer shifts than",
            s.minCalendarShiftsForWeeklyCheck,
          )}
          {num("lateDropWindowHours", "Late-drop window (hours before a shift)", s.lateDropWindowHours)}
          <label className="flex min-h-11 items-center gap-2 sm:col-span-2">
            <input name="requireTueOrThu" type="checkbox" defaultChecked={s.requireTueOrThu} className="size-5" />
            <span>Members need a Tuesday or Thursday shift each week</span>
          </label>
        </fieldset>
      </ActionForm>
    </section>
  );
}
