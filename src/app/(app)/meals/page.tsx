import Link from "next/link";
import { loadCoverage } from "@/lib/coverage/load";
import { iso, mondayOf, pickDate, weekDays } from "@/lib/calendar/weeks";
import { addDays, formatLongDate, parseDateOnly, zonedDate } from "@/lib/dates";
import { canViewMeals } from "@/lib/permissions";
import { mealCounts, type Meal } from "@/lib/rules/meals";
import { getActiveSeason } from "@/lib/season";
import { requireAllowed } from "@/lib/session";

export const dynamic = "force-dynamic";

const LABEL: Record<Meal, string> = { LUNCH: "Lunch (12:00)", DINNER: "Dinner (5:00)" };

/** Meal headcounts. Counts only: this page never loads names. */
export default async function MealsPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  await requireAllowed(canViewMeals);
  const season = await getActiveSeason();
  if (!season) return <p>No active season yet.</p>;
  const today = zonedDate(new Date(), season.timeZone);
  const first = mondayOf(pickDate((await searchParams).week, today, season));
  // Four weeks at a time, so the coordinator can plan ahead.
  const days = [0, 1, 2, 3].flatMap((w) => weekDays(addDays(first, 7 * w)));
  const { shifts, ruleSignups } = await loadCoverage(season.id, days[0], days.at(-1)!, season.minMentorsPerShift);
  const counts = mealCounts(
    shifts.map((s) => ({ id: s.id, localDate: iso(s.localDate), type: s.type, status: s.status, meals: s.meals })),
    ruleSignups,
  );
  const dates = [...counts.keys()].sort();

  return (
    <section className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Meal headcounts</h1>
        <p className="text-sm text-muted-foreground">
          People signed up for the shifts that serve each meal, each counted once. Counts change as people sign up and
          drop. Diets and allergies stay on the meal sheet.
        </p>
      </div>
      <nav className="flex items-center justify-between text-sm" aria-label="Weeks">
        <Link href={`/meals?week=${iso(addDays(first, -28))}`} className="min-h-10 rounded-md px-3 py-2 hover:bg-muted">
          ← Earlier
        </Link>
        <span className="font-medium">From {formatLongDate(first)}</span>
        <Link href={`/meals?week=${iso(addDays(first, 28))}`} className="min-h-10 rounded-md px-3 py-2 hover:bg-muted">
          Later →
        </Link>
      </nav>
      {dates.length === 0 ? (
        <p className="text-muted-foreground">No meals in these weeks.</p>
      ) : (
        <table className="w-full text-sm" data-testid="meals">
          <thead>
            <tr className="border-b border-border text-left text-muted-foreground">
              <th className="py-2 font-medium">Date</th>
              <th className="py-2 font-medium">Meal</th>
              <th className="py-2 text-right font-medium">People</th>
              <th className="py-2 text-right font-medium">Members / mentors</th>
            </tr>
          </thead>
          <tbody>
            {dates.flatMap((d) =>
              (["LUNCH", "DINNER"] as Meal[])
                .filter((m) => counts.get(d)![m])
                .map((m) => {
                  const c = counts.get(d)![m]!;
                  return (
                    <tr key={`${d}-${m}`} className="border-b border-border" data-testid="meal-row" data-date={d} data-meal={m}>
                      <td className="py-2">{formatLongDate(parseDateOnly(d))}</td>
                      <td className="py-2">{LABEL[m]}</td>
                      <td className="py-2 text-right text-base font-semibold" data-testid="meal-total">
                        {c.total}
                      </td>
                      <td className="py-2 text-right text-muted-foreground">
                        {c.members} / {c.mentors}
                      </td>
                    </tr>
                  );
                }),
            )}
          </tbody>
        </table>
      )}
    </section>
  );
}
