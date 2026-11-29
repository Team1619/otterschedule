import { notFound } from "next/navigation";
import { PersonWeek } from "@/components/person-week";
import { mondayOf, pickDate } from "@/lib/calendar/weeks";
import { zonedDate } from "@/lib/dates";
import { canSignUp } from "@/lib/permissions";
import { getActiveSeason } from "@/lib/season";
import { requireAllowed } from "@/lib/session";
import { loadWeekPerson } from "@/lib/signups/load-person";

export const dynamic = "force-dynamic";

export default async function MyShiftsPage({ searchParams }: { searchParams: Promise<{ week?: string; added?: string }> }) {
  const viewer = await requireAllowed(canSignUp);
  const season = await getActiveSeason();
  if (!season) return <p>No active season yet.</p>;
  const person = await loadWeekPerson(viewer.id, season.id);
  if (!person) notFound();
  const { week, added } = await searchParams;
  const addedCount = Number.parseInt(added ?? "", 10);
  const monday = mondayOf(pickDate(week, zonedDate(new Date(), season.timeZone), season));

  return (
    <section className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Sign up</h1>
        <p className="text-sm text-muted-foreground">
          Sign up for each shift you will come to, week by week. Each signup is a commitment.
        </p>
      </div>
      {addedCount > 0 && (
        <p role="status" className="rounded-md border border-primary bg-primary/5 px-3 py-2" data-testid="added-notice">
          Added {addedCount} shifts. Adjust single dates below.
        </p>
      )}
      {person.memberships.length === 0 ? (
        <p>You are not on a subteam for this season yet. Ask a planner to add you.</p>
      ) : (
        <PersonWeek person={person} season={season} week={monday} mode="self" basePath="/my-shifts" />
      )}
    </section>
  );
}
