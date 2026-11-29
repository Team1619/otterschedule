import { notFound } from "next/navigation";
import { RepeatWeekly } from "@/components/repeat-weekly";
import { mondayOf } from "@/lib/calendar/weeks";
import { canSignUp } from "@/lib/permissions";
import { getActiveSeason } from "@/lib/season";
import { requireAllowed } from "@/lib/session";
import { loadWeekPerson } from "@/lib/signups/load-person";
import { afterDeadline } from "@/lib/signups/service";
import { NoSeason } from "@/components/no-season";
import { EmptyState } from "@/components/m3";
import { PageHeader } from "@/components/page-header";

export const dynamic = "force-dynamic";

export default async function RepeatPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await requireAllowed(canSignUp);
  const season = await getActiveSeason();
  if (!season) return <NoSeason />;
  const person = await loadWeekPerson(viewer.id, season.id);
  if (!person || person.memberships.length === 0) notFound();
  const params = await searchParams;
  // For oneself only through the signup deadline; planners keep it.
  if (afterDeadline(season, new Date())) {
    return (
      <section className="space-y-4">
        <PageHeader title="Repeat weekly" back={{ href: "/my-shifts", label: "Sign up" }} />
        <EmptyState icon="event_busy" title="Repeat weekly is closed">
          <p data-testid="repeat-closed">
            Repeat weekly closed at the signup deadline. Add or change single shifts on{" "}
            <a href="/my-shifts" className="text-primary underline">
              Sign up
            </a>
            .
          </p>
        </EmptyState>
      </section>
    );
  }
  // The whole season, from its first week.
  const from = mondayOf(season.startDate);
  return (
    <section className="space-y-4">
      <PageHeader title="Repeat weekly" back={{ href: "/my-shifts", label: "Sign up" }} />
      <RepeatWeekly person={person} season={season} from={from} params={params} mode="self" basePath="/my-shifts/repeat" backHref="/my-shifts" />
    </section>
  );
}
