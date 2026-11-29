import { ActionForm, Field, inputClass } from "@/components/action-form";
import { BackLink } from "@/components/back-link";
import { prisma } from "@/lib/db";
import { formatDateOnly, formatLongDate, formatTime } from "@/lib/dates";
import { getActiveSeason } from "@/lib/season";
import { requirePlanner } from "@/lib/session";
import { addSpecialDates, deleteSpecialDate, setMealsServed } from "../actions";

export const dynamic = "force-dynamic";

const TYPE_LABEL = { NO_MEETING: "No meeting", FULL_DAY: "Full day", EXCEPTION: "Exception shift" } as const;

export default async function SpecialDatesPage() {
  await requirePlanner();
  const season = await getActiveSeason();
  if (!season) return <p>No active season yet.</p>;
  const dates = await prisma.specialDate.findMany({
    where: { seasonId: season.id },
    orderBy: [{ date: "asc" }, { startTime: "asc" }],
    include: { shift: { select: { _count: { select: { signups: true } } } } },
  });
  const min = formatDateOnly(season.startDate);
  const max = formatDateOnly(season.endDate);

  return (
    <section className="space-y-4">
      <BackLink />
      <div>
        <h1 className="text-2xl font-semibold">Special dates</h1>
        <p className="text-muted-foreground">
          A special date always wins over the weekly pattern. <strong>No meeting</strong>: no shifts
          that day. <strong>Full day</strong>: that day&apos;s shifts are replaced by the Saturday M, A and E shifts, with their meals unless
          you turn meals off (spring break has none).           <strong>Exception shift</strong>: one extra one-off shift, even on a
          No meeting day.
        </p>
      </div>

      {dates.length === 0 ? (
        <p className="text-muted-foreground">No dates marked.</p>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border" data-testid="special-dates">
          {dates.map((d) => {
            const signups = d.shift?._count.signups ?? 0;
            return (
              <li key={d.id} className="flex items-center justify-between gap-2 px-3 py-2">
                <span>
                  <span className="block">{formatLongDate(d.date)}</span>
                  <span className="block text-sm text-muted-foreground">
                    {TYPE_LABEL[d.type]}
                    {d.label ? ` · ${d.label}` : ""}
                    {d.type === "FULL_DAY" ? (d.mealsServed ? " · meals served" : " · no meals") : ""}
                    {d.type === "EXCEPTION" && d.startTime && d.endTime
                      ? ` · ${formatTime(d.startTime)}–${formatTime(d.endTime)} · ${d.code}`
                      : ""}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                {d.type === "FULL_DAY" && (
                  <ActionForm
                    action={setMealsServed}
                    submitLabel={d.mealsServed ? "Meals off" : "Meals on"}
                    testId="meals-switch"
                    className="space-y-1"
                  >
                    <input type="hidden" name="id" value={d.id} />
                    {!d.mealsServed && <input type="hidden" name="mealsServed" value="on" />}
                  </ActionForm>
                )}
                <ActionForm
                  action={deleteSpecialDate}
                  submitLabel="Remove"
                  className="space-y-1"
                  confirm={signups ? `This exception shift has ${signups} signups. Remove it and cancel the shift?` : undefined}
                >
                  <input type="hidden" name="id" value={d.id} />
                </ActionForm>
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <div className="rounded-md border border-border p-3">
        <h2 className="mb-3 font-medium">Mark a date or a range</h2>
        <ActionForm action={addSpecialDates} submitLabel="Add" testId="add-special-date" resetOnSuccess>
          <Field label="Type">
            <select name="type" className={inputClass} defaultValue="NO_MEETING">
              <option value="NO_MEETING">No meeting</option>
              <option value="FULL_DAY">Full day (Saturday schedule)</option>
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date">
              <input name="date" type="date" required min={min} max={max} className={inputClass} />
            </Field>
            <Field label="Until (optional)" hint="For a range">
              <input name="endDateRange" type="date" min={min} max={max} className={inputClass} />
            </Field>
          </div>
          <Field
            label="Label"
            hint="E.g. Presidents' Day, Denver Regional. Needed for a full day. A No meeting day with a label reads “No shifts – label”; without one, just “No shifts”."
          >
            <input name="label" maxLength={100} className={inputClass} />
          </Field>
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" name="mealsServed" defaultChecked className="size-5" />
            <span>Meals served (full days only)</span>
          </label>
        </ActionForm>
      </div>

      <div className="rounded-md border border-border p-3">
        <h2 className="mb-1 font-medium">Add an exception shift</h2>
        <p className="mb-3 text-sm text-muted-foreground">
          A one-off shift on one date, e.g. a small group meeting during a regional.
        </p>
        <ActionForm action={addSpecialDates} submitLabel="Add" testId="add-exception" resetOnSuccess>
          <input type="hidden" name="type" value="EXCEPTION" />
          <Field label="Date">
            <input name="date" type="date" required min={min} max={max} className={inputClass} />
          </Field>
          <Field label="Name" hint="Shown on the calendar">
            <input name="label" required className={inputClass} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start">
              <input name="startTime" type="time" required className={inputClass} />
            </Field>
            <Field label="End">
              <input name="endTime" type="time" required className={inputClass} />
            </Field>
          </div>
          <Field label="Code">
            <select name="code" defaultValue="E" className={inputClass}>
              <option value="M">M (morning)</option>
              <option value="A">A (afternoon)</option>
              <option value="E">E (evening)</option>
            </select>
          </Field>
          <fieldset>
            <legend className="mb-1 text-sm font-medium">Meals served</legend>
            <div className="flex gap-2">
              <label className="flex min-h-11 items-center gap-1 rounded-md border border-border px-3">
                <input type="checkbox" name="meals" value="LUNCH" /> Lunch
              </label>
              <label className="flex min-h-11 items-center gap-1 rounded-md border border-border px-3">
                <input type="checkbox" name="meals" value="DINNER" /> Dinner
              </label>
            </div>
          </fieldset>
        </ActionForm>
      </div>
    </section>
  );
}
