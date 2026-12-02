import { notFound } from "next/navigation";
import { EmptyState } from "@/components/m3";
import { RepeatNotices } from "@/components/repeat-notices";
import { PersonWeek } from "@/components/person-week";
import { mondayOf, pickDate } from "@/lib/calendar/weeks";
import { zonedDate } from "@/lib/dates";
import { canSignUp } from "@/lib/permissions";
import { getActiveSeason } from "@/lib/season";
import { requireAllowed } from "@/lib/session";
import { loadWeekPerson } from "@/lib/signups/load-person";
import { NoSeason } from "@/components/no-season";

export const dynamic = "force-dynamic";

export default async function MyShiftsPage({
  searchParams,
}: {
  searchParams: Promise<{ week?: string; added?: string; run?: string; undone?: string; dropped?: string; shift?: string }>;
}) {
  const viewer = await requireAllowed(canSignUp);
  const season = await getActiveSeason();
  if (!season) return <NoSeason />;
  const person = await loadWeekPerson(viewer.id, season.id);
  if (!person) notFound();
  const sp = await searchParams;
  const { week, shift } = sp;
  const monday = mondayOf(pickDate(week, zonedDate(new Date(), season.timeZone), season));

  return (
    <section className="space-y-4">
      <div className="space-y-1 pt-2">
        <h1 className="text-headline-s text-on-surface">Sign up</h1>
        <p className="text-body-m text-on-surface-variant">
          Sign up for each shift you will come to, week by week. Each signup is a commitment.
        </p>
      </div>
      <RepeatNotices personId={person.id} season={season} mode="self" params={sp} />
      {person.memberships.length === 0 ? (
        <EmptyState icon="groups" title="You are not on a subteam yet">
          Ask a planner to add you to a subteam for this season.
        </EmptyState>
      ) : (
        <PersonWeek person={person} season={season} week={monday} mode="self" basePath="/my-shifts" focusShiftId={shift} />
      )}
    </section>
  );
}
