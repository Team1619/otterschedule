import { ActionForm } from "@/components/action-form";
import { Card, Disclosure, Divider, EmptyState, FilterChip, Select, TextField } from "@/components/m3";
import { prisma } from "@/lib/db";
import { formatTime, WEEKDAYS } from "@/lib/dates";
import { getActiveSeason } from "@/lib/season";
import { requirePlanner } from "@/lib/session";
import { deleteTemplate, saveTemplate } from "@/app/(app)/planner/actions";
import { countSignedUpFutureShifts } from "@/lib/calendar/apply";
import { NoSeason } from "@/components/no-season";

type Template = Awaited<ReturnType<typeof prisma.shiftTemplate.findMany>>[number];

const MEAL_LABEL = { LUNCH: "Lunch", DINNER: "Dinner" } as const;
// Mon first, as on the team calendar.
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

export function describeDays(days: number[]): string {
  return DAY_ORDER.filter((d) => days.includes(d))
    .map((d) => WEEKDAYS[d])
    .join(", ");
}

/** List, edit and add shift templates for the active season. */
export async function TemplateManager() {
  await requirePlanner(); // this component reads planner data, so it checks for itself too
  const season = await getActiveSeason();
  if (!season) return <NoSeason />;
  const templates = await prisma.shiftTemplate.findMany({
    where: { seasonId: season.id },
  });
  // Sort by first weekday (Mon first), then start time.
  const firstDay = (t: Template) => Math.min(...t.weekdays.map((d) => DAY_ORDER.indexOf(d)));
  templates.sort((a, b) => firstDay(a) - firstDay(b) || a.startTime.localeCompare(b.startTime));
  const signedUp = new Map(
    await Promise.all(templates.map(async (t) => [t.id, await countSignedUpFutureShifts(prisma, { templateId: t.id })] as const)),
  );
  const deleteConfirm = (t: Template) => {
    const n = signedUp.get(t.id) ?? 0;
    return {
      title: `Delete "${t.name}"?`,
      body: n
        ? `${n} upcoming shifts have signups and will be cancelled; the rest are removed.`
        : "Its upcoming shifts are removed.",
      confirmLabel: "Delete",
    };
  };

  return (
    <div className="space-y-6">
      {templates.length === 0 && (
        <EmptyState icon="schedule" title="No shift templates yet">
          Add the weekly shifts below; the calendar is generated from them.
        </EmptyState>
      )}
      <ul className="space-y-2" data-testid="template-list">
        {templates.map((t) => (
          <li key={t.id}>
            <Disclosure
              icon="schedule"
              summary={t.name}
              supporting={
                <>
                  {describeDays(t.weekdays)} · {formatTime(t.startTime)}–{formatTime(t.endTime)}
                  {t.code ? ` · ${t.code}` : ""}
                  {t.meals.length ? ` · ${t.meals.map((m) => MEAL_LABEL[m]).join(", ")}` : ""}
                </>
              }
            >
              <div className="space-y-6">
                <TemplateFields template={t} />
                <Divider />
                <ActionForm action={deleteTemplate} submitLabel="Delete" submitVariant="outlined" submitIcon="delete" confirm={deleteConfirm(t)}>
                  <input type="hidden" name="id" value={t.id} />
                </ActionForm>
              </div>
            </Disclosure>
          </li>
        ))}
      </ul>
      <Card variant="filled" className="space-y-4">
        <h2 className="text-title-m text-on-surface">Add a shift template</h2>
        <TemplateFields />
      </Card>
    </div>
  );
}

function TemplateFields({ template }: { template?: Template }) {
  const t = template;
  return (
    <ActionForm
      action={saveTemplate}
      submitLabel={t ? "Save" : "Add"}
      submitIcon={t ? "check" : "add"}
      testId={t ? undefined : "add-template"}
      resetOnSuccess={!t}
    >
      {t && <input type="hidden" name="id" value={t.id} />}
      <TextField label="Name" name="name" defaultValue={t?.name} required />
      <fieldset>
        <legend className="mb-2 text-title-s text-on-surface">Days</legend>
        <div className="flex flex-wrap gap-2">
          {DAY_ORDER.map((d) => (
            <FilterChip key={d} name="weekdays" value={d} defaultChecked={t?.weekdays.includes(d)}>
              {WEEKDAYS[d]}
            </FilterChip>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Start" name="startTime" type="time" defaultValue={t?.startTime} required />
        <TextField label="End" name="endTime" type="time" defaultValue={t?.endTime} required />
      </div>
      <Select label="Code" name="code" defaultValue={t?.code ?? "E"}>
        <option value="M">M (morning)</option>
        <option value="A">A (afternoon)</option>
        <option value="E">E (evening)</option>
      </Select>
      <fieldset>
        <legend className="mb-2 text-title-s text-on-surface">Meals served</legend>
        <div className="flex gap-2">
          {(["LUNCH", "DINNER"] as const).map((m) => (
            <FilterChip key={m} name="meals" value={m} defaultChecked={t?.meals.includes(m)}>
              {MEAL_LABEL[m]}
            </FilterChip>
          ))}
        </div>
      </fieldset>
    </ActionForm>
  );
}
