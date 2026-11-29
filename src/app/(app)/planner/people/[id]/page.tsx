import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { BackLink } from "@/components/back-link";
import { plannerResetCalendarLink } from "@/app/(app)/my-shifts/calendar-link/actions";
import { prisma } from "@/lib/db";
import { PersonWeek } from "@/components/person-week";
import { mondayOf, pickDate } from "@/lib/calendar/weeks";
import { zonedDate } from "@/lib/dates";
import { kindLabel } from "@/lib/permissions";
import { getActiveSeason } from "@/lib/season";
import { requirePlanner } from "@/lib/session";
import { loadWeekPerson } from "@/lib/signups/load-person";

export const dynamic = "force-dynamic";

export default async function PlannerPersonPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ week?: string; added?: string }>;
}) {
  await requirePlanner();
  const season = await getActiveSeason();
  if (!season) return <p>No active season yet.</p>;
  const { id } = await params;
  const person = await loadWeekPerson(id, season.id);
  if (!person || person.kind === "VOLUNTEER") notFound();
  const { week, added } = await searchParams;
  const addedCount = Number.parseInt(added ?? "", 10);
  const monday = mondayOf(pickDate(week, zonedDate(new Date(), season.timeZone), season));

  return (
    <section className="space-y-4">
      <BackLink href="/planner/people" label="People" />
      <div>
        <h1 className="text-2xl font-semibold" data-testid="person-name">
          {person.displayName}
        </h1>
        <p className="text-sm text-muted-foreground">
          {kindLabel(person.kind)} · {person.email}
          {person.active ? "" : " · Inactive"}
          {person.memberships.length ? ` · ${person.memberships.map((m) => m.subteam.name).join(", ")}` : ""}
        </p>
        <p className="text-sm text-muted-foreground">
          Your changes are recorded with your name. You will be warned before saving anything that breaks a rule.
        </p>
      </div>
      {addedCount > 0 && (
        <p role="status" className="rounded-md border border-primary bg-primary/5 px-3 py-2" data-testid="added-notice">
          Added {addedCount} shifts.
        </p>
      )}
      {/* Only whether a link exists is read here, never the link itself. */}
      {(await prisma.person.count({ where: { id: person.id, calendarToken: { not: null } } })) > 0 && (
        <ActionForm
          action={plannerResetCalendarLink}
          submitLabel="Turn off their calendar link"
          confirm="Their parent calendar link stops working. They can make a new one."
          testId="planner-reset-link"
        >
          <input type="hidden" name="personId" value={person.id} />
        </ActionForm>
      )}
      <PersonWeek person={person} season={season} week={monday} mode="planner" basePath={`/planner/people/${person.id}`} />
    </section>
  );
}
