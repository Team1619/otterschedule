import { notFound } from "next/navigation";
import { ActionForm, Field, inputClass } from "@/components/action-form";
import { BackLink } from "@/components/back-link";
import { isStillPlanned } from "@/lib/calendar/apply";
import { prisma } from "@/lib/db";
import { formatDateOnly, formatLongDate, formatTime, hasStarted } from "@/lib/dates";
import { requirePlanner } from "@/lib/session";
import { cancelShift, editShift, reopenShift, resetShift } from "../actions";

export const dynamic = "force-dynamic";

export default async function EditShiftPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePlanner();
  const { id } = await params;
  const shift = await prisma.shift.findUnique({
    where: { id },
    include: {
      template: { select: { name: true } },
      specialDate: { select: { label: true } },
      season: { select: { minMentorsPerShift: true } },
      _count: { select: { signups: true } },
    },
  });
  if (!shift) notFound();
  const started = hasStarted(shift.startsAt);
  const planned = await isStillPlanned(prisma, shift);
  const back = <BackLink href={`/calendar?view=week&date=${formatDateOnly(shift.localDate)}#team-calendar`} label="Calendar" />;

  return (
    <section className="space-y-4">
      {back}
      <div>
        <h1 className="text-2xl font-semibold">{shift.name}</h1>
        <p className="text-muted-foreground">
          {formatLongDate(shift.localDate)} · {formatTime(shift.startLocal)}–{formatTime(shift.endLocal)}
          {shift.status === "CANCELLED" ? " · Cancelled" : ""}
        </p>
        <p className="text-sm text-muted-foreground">
          From {shift.template ? `template "${shift.template.name}"` : shift.specialDate ? "an exception special date" : "a removed template"}
          {" · "}
          {shift._count.signups} signups
          {shift.manualOverride ? " · Edited by hand" : ""}
        </p>
      </div>

      {started ? (
        <p>This shift has started, so it can no longer be changed.</p>
      ) : (
        <>
          <div className="rounded-md border border-border p-3">
            <h2 className="mb-3 font-medium">Change this shift only</h2>
            <ActionForm action={editShift} testId="edit-shift">
              <input type="hidden" name="id" value={shift.id} />
              <Field label="Name">
                <input name="name" defaultValue={shift.name} required className={inputClass} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Start">
                  <input name="startLocal" type="time" defaultValue={shift.startLocal} required className={inputClass} />
                </Field>
                <Field label="End">
                  <input name="endLocal" type="time" defaultValue={shift.endLocal} required className={inputClass} />
                </Field>
              </div>
              {shift.type === "WORK_SHIFT" && (
                <fieldset>
                  <legend className="mb-1 text-sm font-medium">Meals served</legend>
                  <div className="flex gap-2">
                    {(["LUNCH", "DINNER"] as const).map((m) => (
                      <label key={m} className="flex min-h-11 items-center gap-1 rounded-md border border-border px-3">
                        <input type="checkbox" name="meals" value={m} defaultChecked={shift.meals.includes(m)} />
                        {m === "LUNCH" ? "Lunch" : "Dinner"}
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
            </ActionForm>
          </div>
          <div className="flex flex-wrap gap-3">
            {shift.status === "OPEN" ? (
              <ActionForm
                action={cancelShift}
                submitLabel="Cancel this shift"
                testId="cancel-shift"
                confirm={shift._count.signups ? `${shift._count.signups} people signed up. Cancel this shift?` : undefined}
              >
                <input type="hidden" name="id" value={shift.id} />
              </ActionForm>
            ) : planned ? (
              <ActionForm action={reopenShift} submitLabel="Reopen this shift" testId="reopen-shift">
                <input type="hidden" name="id" value={shift.id} />
              </ActionForm>
            ) : (
              <p className="text-sm text-muted-foreground" data-testid="not-planned">
                The calendar no longer has this shift, so it cannot be reopened. Add an exception shift on Special
                dates instead.
              </p>
            )}
            {shift.manualOverride && (shift.templateId || shift.specialDateId) && (
              <ActionForm action={resetShift} submitLabel="Reset to template" testId="reset-shift">
                <input type="hidden" name="id" value={shift.id} />
              </ActionForm>
            )}
          </div>
        </>
      )}
    </section>
  );
}
