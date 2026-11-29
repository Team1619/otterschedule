import { notFound } from "next/navigation";
import { RepeatWeekly } from "@/components/repeat-weekly";
import { mondayOf } from "@/lib/calendar/weeks";
import { canSignUp } from "@/lib/permissions";
import { getActiveSeason } from "@/lib/season";
import { requireAllowed } from "@/lib/session";
import { loadWeekPerson } from "@/lib/signups/load-person";
import { afterDeadline } from "@/lib/signups/service";

export const dynamic = "force-dynamic";

export default async function RepeatPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await requireAllowed(canSignUp);
  const season = await getActiveSeason();
  if (!season) return <p>No active season yet.</p>;
  const person = await loadWeekPerson(viewer.id, season.id);
  if (!person || person.memberships.length === 0) notFound();
  const params = await searchParams;
  // For oneself only through the signup deadline; planners keep it.
  if (afterDeadline(season, new Date())) {
    return (
      <section className="space-y-4">
        <h1 className="text-2xl font-semibold">Repeat weekly</h1>
        <p data-testid="repeat-closed">
          Repeat weekly closed at the signup deadline. Add or change single shifts on{" "}
          <a href="/my-shifts" className="text-primary underline">
            Sign up
          </a>
          .
        </p>
      </section>
    );
  }
  // The whole season, from its first week.
  const from = mondayOf(season.startDate);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Repeat weekly</h1>
      <RepeatWeekly person={person} season={season} from={from} params={params} mode="self" basePath="/my-shifts/repeat" backHref="/my-shifts" />
    </section>
  );
}
