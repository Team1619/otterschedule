import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { BackLink } from "@/components/back-link";
import { Banner } from "@/components/m3";
import { plannerResetCalendarLink } from "@/app/(app)/my-shifts/calendar-link/actions";
import { prisma } from "@/lib/db";
import { PersonWeek } from "@/components/person-week";
import { mondayOf, pickDate } from "@/lib/calendar/weeks";
import { zonedDate } from "@/lib/dates";
import { kindLabel } from "@/lib/permissions";
import { getActiveSeason } from "@/lib/season";
import { requirePlanner } from "@/lib/session";
import { loadWeekPerson } from "@/lib/signups/load-person";
import { NoSeason } from "@/components/no-season";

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
  if (!season) return <NoSeason />;
  const { id } = await params;
  const person = await loadWeekPerson(id, season.id);
  if (!person || person.kind === "VOLUNTEER") notFound();
  const { week, added } = await searchParams;
  const addedCount = Number.parseInt(added ?? "", 10);
  const monday = mondayOf(pickDate(week, zonedDate(new Date(), season.timeZone), season));

  return (
    <section className="space-y-6">
      <div className="space-y-1 pt-2">
        <BackLink href="/planner/people" label="People" />
        <h1 className="text-headline-s text-on-surface" data-testid="person-name">
          {person.displayName}
        </h1>
        <p className="text-body-m text-on-surface-variant">
          {kindLabel(person.kind)} · {person.email}
          {person.active ? "" : " · Inactive"}
          {person.memberships.length ? ` · ${person.memberships.map((m) => m.subteam.name).join(", ")}` : ""}
        </p>
      </div>
      <Banner tone="info">
        Your changes are recorded with your name. You will be warned before saving anything that breaks a rule.
      </Banner>
      {addedCount > 0 && (
        <Banner tone="success" testId="added-notice">
          Added {addedCount} shifts.
        </Banner>
      )}
      {/* Only whether a link exists is read here, never the link itself. */}
      {(await prisma.person.count({ where: { id: person.id, calendarToken: { not: null } } })) > 0 && (
        <ActionForm
          action={plannerResetCalendarLink}
          submitLabel="Turn off their calendar link"
          submitVariant="outlined"
          submitIcon="link"
          confirm={{
            title: "Turn off their calendar link?",
            body: "Their parent calendar link stops working. They can make a new one.",
            confirmLabel: "Turn off",
          }}
          testId="planner-reset-link"
        >
          <input type="hidden" name="personId" value={person.id} />
        </ActionForm>
      )}
      <PersonWeek person={person} season={season} week={monday} mode="planner" basePath={`/planner/people/${person.id}`} />
    </section>
  );
}
