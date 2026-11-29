import { ActionForm, Field, inputClass } from "@/components/action-form";
import { prisma } from "@/lib/db";
import { formatTime, WEEKDAYS } from "@/lib/dates";
import { getActiveSeason } from "@/lib/season";
import { requirePlanner } from "@/lib/session";
import { deleteTemplate, saveTemplate } from "@/app/(app)/planner/actions";
import { countSignedUpFutureShifts } from "@/lib/calendar/apply";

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
  if (!season) return <p>No active season yet.</p>;
  const templates = await prisma.shiftTemplate.findMany({
    where: { seasonId: season.id, type: "WORK_SHIFT" },
  });
  // Sort by first weekday (Mon first), then start time.
  const firstDay = (t: Template) => Math.min(...t.weekdays.map((d) => DAY_ORDER.indexOf(d)));
  templates.sort((a, b) => firstDay(a) - firstDay(b) || a.startTime.localeCompare(b.startTime));
  const signedUp = new Map(
    await Promise.all(templates.map(async (t) => [t.id, await countSignedUpFutureShifts(prisma, { templateId: t.id })] as const)),
  );
  const deleteWarning = (t: Template) => {
    const n = signedUp.get(t.id) ?? 0;
    return n
      ? `Delete "${t.name}"? ${n} upcoming shifts have signups and will be cancelled; the rest are removed.`
      : `Delete "${t.name}"? Its upcoming shifts are removed.`;
  };

  return (
    <div className="space-y-4">
      {templates.length === 0 && <p className="text-muted-foreground">None yet.</p>}
      <ul className="space-y-2" data-testid="template-list">
        {templates.map((t) => (
          <li key={t.id} className="rounded-md border border-border">
            <details>
              <summary className="cursor-pointer px-3 py-2">
                <span className="font-medium">{t.name}</span>
                <span className="block text-sm text-muted-foreground">
                  {describeDays(t.weekdays)} · {formatTime(t.startTime)}–{formatTime(t.endTime)}
                  {t.code ? ` · ${t.code}` : ""}
                  {t.meals.length ? ` · ${t.meals.map((m) => MEAL_LABEL[m]).join(", ")}` : ""}
                </span>
              </summary>
              <div className="space-y-4 border-t border-border p-3">
                <TemplateFields template={t} />
                <ActionForm action={deleteTemplate} submitLabel="Delete" confirm={deleteWarning(t)}>
                  <input type="hidden" name="id" value={t.id} />
                </ActionForm>
              </div>
            </details>
          </li>
        ))}
      </ul>
      <div className="rounded-md border border-border p-3">
        <h2 className="mb-3 font-medium">Add a shift template</h2>
        <TemplateFields />
      </div>
    </div>
  );
}

function TemplateFields({ template }: { template?: Template }) {
  const t = template;
  return (
    <ActionForm
      action={saveTemplate}
      submitLabel={t ? "Save" : "Add"}
      testId={t ? undefined : "add-template"}
      resetOnSuccess={!t}
    >
      {t && <input type="hidden" name="id" value={t.id} />}
      <Field label="Name">
        <input name="name" defaultValue={t?.name} required className={inputClass} />
      </Field>
      <fieldset>
        <legend className="mb-1 text-sm font-medium">Days</legend>
        <div className="flex flex-wrap gap-2">
          {DAY_ORDER.map((d) => (
            <label key={d} className="flex min-h-11 items-center gap-1 rounded-md border border-border px-3">
              <input type="checkbox" name="weekdays" value={d} defaultChecked={t?.weekdays.includes(d)} />
              {WEEKDAYS[d]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Start">
          <input name="startTime" type="time" defaultValue={t?.startTime} required className={inputClass} />
        </Field>
        <Field label="End">
          <input name="endTime" type="time" defaultValue={t?.endTime} required className={inputClass} />
        </Field>
      </div>
      <Field label="Code">
        <select name="code" defaultValue={t?.code ?? "E"} className={inputClass}>
          <option value="M">M (morning)</option>
          <option value="A">A (afternoon)</option>
          <option value="E">E (evening)</option>
        </select>
      </Field>
      <fieldset>
        <legend className="mb-1 text-sm font-medium">Meals served</legend>
        <div className="flex gap-2">
          {(["LUNCH", "DINNER"] as const).map((m) => (
            <label key={m} className="flex min-h-11 items-center gap-1 rounded-md border border-border px-3">
              <input type="checkbox" name="meals" value={m} defaultChecked={t?.meals.includes(m)} />
              {MEAL_LABEL[m]}
            </label>
          ))}
        </div>
      </fieldset>
    </ActionForm>
  );
}
