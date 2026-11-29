import { EmptyState, Icon, IconLink } from "@/components/m3";
import { PageHeader } from "@/components/page-header";
import { loadCoverage } from "@/lib/coverage/load";
import { iso, mondayOf, pickDate, weekDays } from "@/lib/calendar/weeks";
import { addDays, formatLongDate, parseDateOnly, zonedDate } from "@/lib/dates";
import { canViewMeals } from "@/lib/permissions";
import { mealCounts, type Meal } from "@/lib/rules/meals";
import { getActiveSeason } from "@/lib/season";
import { requireAllowed } from "@/lib/session";
import { NoSeason } from "@/components/no-season";

export const dynamic = "force-dynamic";

const LABEL: Record<Meal, string> = { LUNCH: "Lunch (12:00)", DINNER: "Dinner (5:00)" };

/** Meal headcounts. Counts only: this page never loads names. */
export default async function MealsPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  await requireAllowed(canViewMeals);
  const season = await getActiveSeason();
  if (!season) return <NoSeason />;
  const today = zonedDate(new Date(), season.timeZone);
  const first = mondayOf(pickDate((await searchParams).week, today, season));
  // Four weeks at a time, so the coordinator can plan ahead.
  const days = [0, 1, 2, 3].flatMap((w) => weekDays(addDays(first, 7 * w)));
  const { shifts, ruleSignups } = await loadCoverage(season.id, days[0], days.at(-1)!, season.minMentorsPerShift);
  const counts = mealCounts(
    shifts.map((s) => ({ id: s.id, localDate: iso(s.localDate), status: s.status, meals: s.meals })),
    ruleSignups,
  );
  const dates = [...counts.keys()].sort();

  return (
    <section className="space-y-4">
      <PageHeader title="Meal headcounts">
        People signed up for the shifts that serve each meal, each counted once. Counts change as people sign up and
        drop. Diets and allergies stay on the meal sheet.
      </PageHeader>
      <nav className="flex items-center justify-between gap-1" aria-label="Weeks">
        <IconLink href={`/meals?week=${iso(addDays(first, -28))}`} icon="chevron_left" label="Earlier weeks" />
        <span className="text-title-m text-on-surface">From {formatLongDate(first)}</span>
        <IconLink href={`/meals?week=${iso(addDays(first, 28))}`} icon="chevron_right" label="Later weeks" />
      </nav>
      {dates.length === 0 ? (
        <EmptyState icon="restaurant" title="No meals in these weeks">
          Meals are served on full days and weekend shifts. Use the arrows to look further ahead.
        </EmptyState>
      ) : (
        <div className="overflow-hidden rounded-shape-md border border-outline-variant">
          <table className="w-full text-body-m" data-testid="meals">
            <thead className="bg-surface-container text-left text-on-surface-variant">
              <tr>
                <th scope="col" className="px-4 py-3 text-title-s">Date</th>
                <th scope="col" className="px-2 py-3 text-title-s">Meal</th>
                <th scope="col" className="px-2 py-3 text-right text-title-s">People</th>
                <th scope="col" className="px-4 py-3 text-right text-title-s">Members / mentors</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {dates.flatMap((d) =>
                (["LUNCH", "DINNER"] as Meal[])
                  .filter((m) => counts.get(d)![m])
                  .map((m) => {
                    const c = counts.get(d)![m]!;
                    return (
                      <tr key={`${d}-${m}`} data-testid="meal-row" data-date={d} data-meal={m}>
                        <td className="px-4 py-3 text-on-surface">{formatLongDate(parseDateOnly(d))}</td>
                        <td className="px-2 py-3 text-on-surface">
                          <span className="inline-flex items-center gap-1">
                            <Icon name="restaurant" size={18} className="text-on-surface-variant" />
                            {LABEL[m]}
                          </span>
                        </td>
                        <td className="px-2 py-3 text-right text-title-m text-on-surface" data-testid="meal-total">
                          {c.total}
                        </td>
                        <td className="px-4 py-3 text-right text-on-surface-variant">
                          {c.members} / {c.mentors}
                        </td>
                      </tr>
                    );
                  }),
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
