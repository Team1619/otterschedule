import { notFound } from "next/navigation";
import { RepeatWeekly } from "@/components/repeat-weekly";
import { mondayOf } from "@/lib/calendar/weeks";
import { getActiveSeason } from "@/lib/season";
import { requirePlanner } from "@/lib/session";
import { loadWeekPerson } from "@/lib/signups/load-person";
import { NoSeason } from "@/components/no-season";
import { PageHeader } from "@/components/page-header";

export const dynamic = "force-dynamic";

export default async function PlannerRepeatPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requirePlanner();
  const season = await getActiveSeason();
  if (!season) return <NoSeason />;
  const { id } = await params;
  const person = await loadWeekPerson(id, season.id);
  if (!person || person.kind === "VOLUNTEER" || person.memberships.length === 0) notFound();
  const sp = await searchParams;
  // The whole season, from its first week.
  const from = mondayOf(season.startDate);
  return (
    <section className="space-y-4">
      <PageHeader title={`Repeat weekly for ${person.displayName}`} back={{ href: `/planner/people/${person.id}`, label: person.displayName }} />
      <RepeatWeekly
        person={person}
        season={season}
        from={from}
        params={sp}
        mode="planner"
        basePath={`/planner/people/${person.id}/repeat`}
        backHref={`/planner/people/${person.id}`}
      />
    </section>
  );
}
