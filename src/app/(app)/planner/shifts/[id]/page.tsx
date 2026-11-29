import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Banner, Card, FilterChip, TextField } from "@/components/m3";
import { PageHeader } from "@/components/page-header";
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
  return (
    <section className="space-y-6">
      <PageHeader
        title={shift.name}
        back={{ href: `/calendar?view=week&date=${formatDateOnly(shift.localDate)}#team-calendar`, label: "Calendar" }}
      >
        <p>
          {formatLongDate(shift.localDate)} ·{" "}
          <time data-numeric>
            {formatTime(shift.startLocal)}–{formatTime(shift.endLocal)}
          </time>
          {shift.status === "CANCELLED" ? " · Cancelled" : ""}
        </p>
        <p>
          From {shift.template ? `template "${shift.template.name}"` : shift.specialDate ? "an exception special date" : "a removed template"}
          {" · "}
          {shift._count.signups} signups
          {shift.manualOverride ? " · Edited by hand" : ""}
        </p>
      </PageHeader>

      {started ? (
        <Banner tone="info">This shift has started, so it can no longer be changed.</Banner>
      ) : (
        <>
          <Card variant="filled" className="max-w-xl space-y-4">
            <h2 className="text-title-m text-on-surface">Change this shift only</h2>
            <ActionForm action={editShift} testId="edit-shift">
              <input type="hidden" name="id" value={shift.id} />
              <TextField label="Name" name="name" defaultValue={shift.name} required />
              <div className="grid grid-cols-2 gap-3">
                <TextField label="Start" name="startLocal" type="time" defaultValue={shift.startLocal} required />
                <TextField label="End" name="endLocal" type="time" defaultValue={shift.endLocal} required />
              </div>
              <fieldset>
                <legend className="mb-2 text-title-s text-on-surface">Meals served</legend>
                <div className="flex gap-2">
                  {(["LUNCH", "DINNER"] as const).map((m) => (
                    <FilterChip key={m} name="meals" value={m} defaultChecked={shift.meals.includes(m)}>
                      {m === "LUNCH" ? "Lunch" : "Dinner"}
                    </FilterChip>
                  ))}
                </div>
              </fieldset>
            </ActionForm>
          </Card>
          <div className="flex flex-wrap items-start gap-3">
            {shift.status === "OPEN" ? (
              <ActionForm
                action={cancelShift}
                submitLabel="Cancel this shift"
                submitVariant="outlined"
                submitIcon="event_busy"
                testId="cancel-shift"
                confirm={
                  shift._count.signups
                    ? { title: "Cancel this shift?", body: `${shift._count.signups} people signed up.`, confirmLabel: "Cancel shift" }
                    : undefined
                }
              >
                <input type="hidden" name="id" value={shift.id} />
              </ActionForm>
            ) : planned ? (
              <ActionForm action={reopenShift} submitLabel="Reopen this shift" submitVariant="tonal" submitIcon="refresh" testId="reopen-shift">
                <input type="hidden" name="id" value={shift.id} />
              </ActionForm>
            ) : (
              <Banner tone="info" testId="not-planned">
                The calendar no longer has this shift, so it cannot be reopened. Add an exception shift on Special dates
                instead.
              </Banner>
            )}
            {shift.manualOverride && (shift.templateId || shift.specialDateId) && (
              <ActionForm action={resetShift} submitLabel="Reset to template" submitVariant="text" submitIcon="refresh" testId="reset-shift">
                <input type="hidden" name="id" value={shift.id} />
              </ActionForm>
            )}
          </div>
        </>
      )}
    </section>
  );
}
