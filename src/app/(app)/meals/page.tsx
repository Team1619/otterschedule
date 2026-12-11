import { ActionForm } from "@/components/action-form";
import { Card, EmptyState, Icon, IconLink, LinkButton, TextField } from "@/components/m3";
import { PageHeader } from "@/components/page-header";
import { loadCoverage } from "@/lib/coverage/load";
import { iso, mondayOf, pickDate, weekDays } from "@/lib/calendar/weeks";
import { addDays, formatLongDate, parseDateOnly, zonedDate } from "@/lib/dates";
import { canManageFoodOptions, canSeeFoodNeeds, canViewMeals } from "@/lib/permissions";
import Link from "next/link";
import { MEAL_LABEL as LABEL, mealCounts, PROVIDER_MAX, type Meal } from "@/lib/rules/meals";
import { prisma } from "@/lib/db";
import { getActiveSeason } from "@/lib/season";
import { requireAllowed } from "@/lib/session";
import { NoSeason } from "@/components/no-season";
import { setMealProvider } from "./actions";

export const dynamic = "force-dynamic";

/**
 * Meal headcounts, and who is providing each meal. Counts only: this page never loads the names
 * of people signed up. "Provided by" is free text the coordinator types, never a person.
 */
export default async function MealsPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const viewer = await requireAllowed(canViewMeals);
  const canOpenDay = canSeeFoodNeeds(viewer);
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
  const providers = new Map(
    (
      await prisma.mealProvider.findMany({
        where: { seasonId: season.id, date: { gte: days[0], lte: days.at(-1)! } },
        select: { date: true, meal: true, provider: true },
      })
    ).map((p) => [`${iso(p.date)}:${p.meal}`, p.provider]),
  );

  return (
    <section className="space-y-4">
      <PageHeader
        title="Meal headcounts"
        actions={
          canManageFoodOptions(viewer) && (
            <LinkButton href="/meals/options" variant="outlined" icon="tune">
              Diets and allergies
            </LinkButton>
          )
        }
      >
        People signed up for the shifts that serve each meal, each counted once. Counts change as people sign up and
        drop. Note who is providing each meal, and open a day to see who is eating and their diets and allergies.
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
        <ul className="space-y-3" data-testid="meals">
          {dates.map((d) => (
            <li key={d}>
              <Card variant="outlined" className="space-y-1 p-0">
                <div className="flex items-center justify-between gap-2 pt-1 pr-1 pl-4">
                  <h2 className="text-title-m text-on-surface">{formatLongDate(parseDateOnly(d))}</h2>
                  {canOpenDay && (
                    <Link
                      href={`/meals/${d}`}
                      className="state-layer focus-ring inline-flex min-h-10 items-center gap-1 rounded-full px-3 text-label-l text-primary"
                      data-testid="meal-day-link"
                    >
                      Who&apos;s eating
                      <Icon name="chevron_right" size={18} />
                    </Link>
                  )}
                </div>
                <ul className="divide-y divide-outline-variant">
                  {(["LUNCH", "DINNER"] as Meal[])
                    .filter((m) => counts.get(d)![m])
                    .map((m) => {
                      const c = counts.get(d)![m]!;
                      const provider = providers.get(`${d}:${m}`);
                      return (
                        <li key={m} className="space-y-3 px-4 py-3" data-testid="meal-row" data-date={d} data-meal={m}>
                          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                            <span className="inline-flex items-center gap-2 text-title-s text-on-surface">
                              <Icon name="restaurant" size={18} className="text-on-surface-variant" />
                              {LABEL[m]}
                            </span>
                            <span className="text-body-m text-on-surface-variant">
                              <span className="text-title-m text-on-surface" data-testid="meal-total">
                                {c.total}
                              </span>{" "}
                              {c.total === 1 ? "person" : "people"} · {c.members} {c.members === 1 ? "member" : "members"},{" "}
                              {c.mentors} {c.mentors === 1 ? "mentor" : "mentors"}
                            </span>
                          </div>
                          <ActionForm
                            action={setMealProvider}
                            submitLabel="Save"
                            submitVariant="tonal"
                            className="flex flex-wrap items-center gap-x-2 gap-y-1 space-y-0 [&>[role=alert]]:basis-full [&>[role=status]]:basis-full"
                          >
                            <input type="hidden" name="date" value={d} />
                            <input type="hidden" name="meal" value={m} />
                            <TextField
                              label="Provided by"
                              name="provider"
                              defaultValue={provider ?? ""}
                              maxLength={PROVIDER_MAX}
                              className="min-w-48 flex-1"
                            />
                          </ActionForm>
                        </li>
                      );
                    })}
                </ul>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
