import { notFound } from "next/navigation";
import { RepeatWeekly } from "@/components/repeat-weekly";
import { mondayOf } from "@/lib/calendar/weeks";
import { canSignUp } from "@/lib/permissions";
import { getActiveSeason } from "@/lib/season";
import { requireAllowed } from "@/lib/session";
import { loadWeekPerson } from "@/lib/signups/load-person";
import { afterDeadline, repeatOpen } from "@/lib/signups/service";
import { NoSeason } from "@/components/no-season";
import { EmptyState } from "@/components/m3";
import { PageHeader } from "@/components/page-header";
import { LastRun, RepeatModeSwitch, StopRepeating } from "@/components/stop-repeating";

export const dynamic = "force-dynamic";

export default async function RepeatPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await requireAllowed(canSignUp);
  const season = await getActiveSeason();
  if (!season) return <NoSeason />;
  const person = await loadWeekPerson(viewer.id, season.id);
  if (!person || person.memberships.length === 0) notFound();
  const params = await searchParams;
  const stop = params.action === "stop";
  const header = (
    <>
      <PageHeader title="Repeat weekly" back={{ href: "/my-shifts", label: "Sign up" }} />
      <RepeatModeSwitch basePath="/my-shifts/repeat" stop={stop} />
    </>
  );
  // Stop repeating stays open after the signup deadline: it drops, with a reason, like single drops.
  if (stop) {
    return (
      <section className="space-y-4">
        {header}
        <StopRepeating person={person} season={season} params={params} mode="self" basePath="/my-shifts/repeat" backHref="/my-shifts" />
      </section>
    );
  }
  // Adding is for oneself only through the signup deadline, unless an admin keeps it open;
  // planners keep it.
  const now = new Date();
  if (!(await repeatOpen(season, now))) {
    return (
      <section className="space-y-4">
        {header}
        <EmptyState icon="event_busy" title="Repeat weekly is closed">
          <p data-testid="repeat-closed">
            Repeat weekly closed at the signup deadline. Add or change single shifts on{" "}
            <a href="/my-shifts" className="text-primary underline">
              Sign up
            </a>
            , or stop a weekly shift with Stop repeating.
          </p>
        </EmptyState>
      </section>
    );
  }
  // The whole season, from its first week.
  const from = mondayOf(season.startDate);
  return (
    <section className="space-y-4">
      {header}
      {/* Undo closes at the deadline even when adding stays open. */}
      {!afterDeadline(season, now) && <LastRun personId={person.id} seasonId={season.id} mode="self" />}
      <RepeatWeekly person={person} season={season} from={from} params={params} mode="self" basePath="/my-shifts/repeat" backHref="/my-shifts" />
    </section>
  );
}
