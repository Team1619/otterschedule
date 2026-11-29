import { ActionForm } from "@/components/action-form";
import { Card, Checkbox, EmptyState, FilterChip, Select, TextField } from "@/components/m3";
import { PageHeader } from "@/components/page-header";
import { prisma } from "@/lib/db";
import { formatDateOnly, formatLongDate, formatTime } from "@/lib/dates";
import { getActiveSeason } from "@/lib/season";
import { requirePlanner } from "@/lib/session";
import { addSpecialDates, deleteSpecialDate, setMealsServed } from "../actions";
import { NoSeason } from "@/components/no-season";

export const dynamic = "force-dynamic";

const TYPE_LABEL = { NO_MEETING: "No meeting", FULL_DAY: "Full day", EXCEPTION: "Exception shift" } as const;

export default async function SpecialDatesPage() {
  await requirePlanner();
  const season = await getActiveSeason();
  if (!season) return <NoSeason />;
  const dates = await prisma.specialDate.findMany({
    where: { seasonId: season.id },
    orderBy: [{ date: "asc" }, { startTime: "asc" }],
    include: { shift: { select: { _count: { select: { signups: true } } } } },
  });
  const min = formatDateOnly(season.startDate);
  const max = formatDateOnly(season.endDate);

  return (
    <section className="space-y-6">
      <PageHeader title="Special dates" back={{ href: "/planner", label: "Planner" }}>
        A special date always wins over the weekly pattern. <strong>No meeting</strong>: no shifts that day.{" "}
        <strong>Full day</strong>: that day&apos;s shifts are replaced by the Saturday M, A and E shifts, with their meals
        unless you turn meals off (spring break has none). <strong>Exception shift</strong>: one extra one-off shift,
        even on a No meeting day.
      </PageHeader>

      {dates.length === 0 ? (
        <EmptyState icon="event_busy" title="No dates marked">
          Mark holidays, competitions and breaks below.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-outline-variant rounded-shape-md border border-outline-variant" data-testid="special-dates">
          {dates.map((d) => {
            const signups = d.shift?._count.signups ?? 0;
            return (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3">
                <span className="min-w-0">
                  <span className="block text-body-l text-on-surface">{formatLongDate(d.date)}</span>
                  <span className="block text-body-m text-on-surface-variant">
                    {TYPE_LABEL[d.type]}
                    {d.label ? ` · ${d.label}` : ""}
                    {d.type === "FULL_DAY" ? (d.mealsServed ? " · meals served" : " · no meals") : ""}
                    {d.type === "EXCEPTION" && d.startTime && d.endTime
                      ? ` · ${formatTime(d.startTime)}–${formatTime(d.endTime)} · ${d.code}`
                      : ""}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  {d.type === "FULL_DAY" && (
                    <ActionForm
                      action={setMealsServed}
                      submitLabel={d.mealsServed ? "Meals off" : "Meals on"}
                      submitVariant="text"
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
                    submitVariant="text"
                    className="space-y-1"
                    confirm={
                      signups
                        ? {
                            title: "Remove this exception shift?",
                            body: `It has ${signups} signups; the shift is cancelled.`,
                            confirmLabel: "Remove",
                          }
                        : undefined
                    }
                  >
                    <input type="hidden" name="id" value={d.id} />
                  </ActionForm>
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <div className="grid gap-4 expanded:grid-cols-2">
        <Card variant="filled" className="space-y-4">
          <h2 className="text-title-m text-on-surface">Mark a date or a range</h2>
          <ActionForm action={addSpecialDates} submitLabel="Add" submitIcon="add" testId="add-special-date" resetOnSuccess>
            <Select label="Type" name="type" defaultValue="NO_MEETING">
              <option value="NO_MEETING">No meeting</option>
              <option value="FULL_DAY">Full day (Saturday schedule)</option>
            </Select>
            <div className="grid grid-cols-2 gap-3">
              <TextField label="Date" name="date" type="date" required min={min} max={max} />
              <TextField label="Until (optional)" name="endDateRange" type="date" min={min} max={max} supportingText="For a range" />
            </div>
            <TextField
              label="Label"
              name="label"
              maxLength={100}
              supportingText="E.g. Presidents' Day, Denver Regional. Needed for a full day. A No meeting day with a label reads “No shifts – label”; without one, just “No shifts”."
            />
            <Checkbox name="mealsServed" defaultChecked>
              Meals served (full days only)
            </Checkbox>
          </ActionForm>
        </Card>

        <Card variant="filled" className="space-y-4">
          <div>
            <h2 className="text-title-m text-on-surface">Add an exception shift</h2>
            <p className="text-body-m text-on-surface-variant">A one-off shift on one date, e.g. a small group meeting during a regional.</p>
          </div>
          <ActionForm action={addSpecialDates} submitLabel="Add" submitIcon="add" testId="add-exception" resetOnSuccess>
            <input type="hidden" name="type" value="EXCEPTION" />
            <TextField label="Date" name="date" type="date" required min={min} max={max} />
            <TextField label="Name" name="label" required supportingText="Shown on the calendar" />
            <div className="grid grid-cols-2 gap-3">
              <TextField label="Start" name="startTime" type="time" required />
              <TextField label="End" name="endTime" type="time" required />
            </div>
            <Select label="Code" name="code" defaultValue="E">
              <option value="M">M (morning)</option>
              <option value="A">A (afternoon)</option>
              <option value="E">E (evening)</option>
            </Select>
            <fieldset>
              <legend className="mb-2 text-title-s text-on-surface">Meals served</legend>
              <div className="flex gap-2">
                <FilterChip name="meals" value="LUNCH">
                  Lunch
                </FilterChip>
                <FilterChip name="meals" value="DINNER">
                  Dinner
                </FilterChip>
              </div>
            </fieldset>
          </ActionForm>
        </Card>
      </div>
    </section>
  );
}
