import { notFound } from "next/navigation";
import { Card, EmptyState, Icon, IconLink } from "@/components/m3";
import { PageHeader } from "@/components/page-header";
import { loadCoverage } from "@/lib/coverage/load";
import { iso, mondayOf } from "@/lib/calendar/weeks";
import { addDays, formatLongDate, isDateOnly, parseDateOnly } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { canSeeFoodNeeds, kindLabel, type PersonKind } from "@/lib/permissions";
import { ALLERGEN_WORD, DIET_WORD, hasFoodNeeds, mealNeeds, type Eater } from "@/lib/rules/food";
import { MEAL_LABEL, mealPeople, type Meal } from "@/lib/rules/meals";
import { getActiveSeason } from "@/lib/season";
import { requireAllowed } from "@/lib/session";
import { NoSeason } from "@/components/no-season";

export const dynamic = "force-dynamic";

/**
 * One day's meals: who is eating each one, by name, and the allergies and diets to plan for.
 * Meal coordinators, planners and admins only. Names and food needs never leave this page.
 */
export default async function MealDayPage({ params }: { params: Promise<{ date: string }> }) {
  await requireAllowed(canSeeFoodNeeds);
  const season = await getActiveSeason();
  if (!season) return <NoSeason />;
  const { date } = await params;
  if (!isDateOnly(date)) notFound();
  const day = parseDateOnly(date);
  const { shifts, ruleSignups } = await loadCoverage(season.id, day, day, season.minMentorsPerShift);
  const byMeal = mealPeople(
    shifts.map((s) => ({ id: s.id, localDate: iso(s.localDate), status: s.status, meals: s.meals })),
    ruleSignups,
  ).get(date);
  const meals = (["LUNCH", "DINNER"] as Meal[]).filter((m) => byMeal?.has(m));
  const ids = [...new Set(meals.flatMap((m) => [...byMeal!.get(m)!.keys()]))];
  const [people, providers] = await Promise.all([
    prisma.person.findMany({
      where: { id: { in: ids } },
      select: { id: true, displayName: true, kind: true, allergens: true, diets: true, foodNote: true },
    }),
    prisma.mealProvider.findMany({ where: { seasonId: season.id, date: day }, select: { meal: true, provider: true } }),
  ]);
  const person = new Map(people.map((p) => [p.id, p]));
  const back = `/meals?week=${iso(mondayOf(day))}`;

  return (
    <section className="space-y-4">
      <PageHeader title={formatLongDate(day)} back={{ href: back, label: "Meals" }}>
        Who is eating, from the shifts they signed up for, and the allergies and diets to plan for. It changes as people
        sign up and drop. Only meal coordinators and planners see this page.
      </PageHeader>
      <nav className="flex items-center justify-between gap-1" aria-label="Days">
        <IconLink href={`/meals/${iso(addDays(day, -1))}`} icon="chevron_left" label="Day before" />
        <IconLink href={`/meals/${iso(addDays(day, 1))}`} icon="chevron_right" label="Day after" />
      </nav>
      {meals.length === 0 ? (
        <EmptyState icon="restaurant" title="No meals this day">
          Meals are served on full days and weekend shifts.
        </EmptyState>
      ) : (
        meals.map((m) => {
          const who = byMeal!.get(m)!;
          const eaters: (Eater & { kind: PersonKind })[] = [...who.keys()]
            .map((id) => person.get(id))
            .filter((p) => p !== undefined)
            .map((p) => ({ id: p.id, name: p.displayName, kind: p.kind, allergens: p.allergens, diets: p.diets, foodNote: p.foodNote }))
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
          const needs = mealNeeds(eaters);
          const members = eaters.filter((e) => e.kind === "MEMBER").length;
          const mentors = eaters.filter((e) => e.kind === "MENTOR").length;
          const provider = providers.find((p) => p.meal === m)?.provider;
          const none = !needs.allergens.length && !needs.diets.length && !needs.notes.length;
          return (
            <Card key={m} variant="outlined" className="space-y-4 p-4" data-testid="meal-day" data-meal={m}>
              <div className="space-y-1">
                <h2 className="flex items-center gap-2 text-title-l text-on-surface">
                  <Icon name="restaurant" className="text-on-surface-variant" />
                  {MEAL_LABEL[m]}
                </h2>
                <p className="text-body-m text-on-surface-variant">
                  <span className="text-title-m text-on-surface" data-testid="meal-day-total">
                    {eaters.length}
                  </span>{" "}
                  {eaters.length === 1 ? "person" : "people"} · {members} {members === 1 ? "member" : "members"}, {mentors}{" "}
                  {mentors === 1 ? "mentor" : "mentors"}
                  {provider ? ` · Provided by ${provider}` : ""}
                </p>
              </div>

              <div className="space-y-2" data-testid="meal-needs">
                <h3 className="text-title-s text-on-surface">Plan for</h3>
                {none ? (
                  <p className="text-body-m text-on-surface-variant">Nobody eating has noted an allergy or diet.</p>
                ) : (
                  <ul className="divide-y divide-outline-variant rounded-shape-md bg-surface-container-low">
                    {needs.allergens.map((g) => (
                      <li key={g.allergen} className="flex items-start gap-3 px-3 py-2" data-testid="need" data-need={g.allergen}>
                        <Icon name="warning" size={20} className="mt-0.5 shrink-0 text-error" />
                        <span className="min-w-0 flex-1">
                          <span className="block text-title-s text-on-surface">
                            {ALLERGEN_WORD[g.allergen]} allergy · {g.names.length}
                          </span>
                          <span className="block text-body-m text-on-surface-variant">{g.names.join(", ")}</span>
                        </span>
                      </li>
                    ))}
                    {needs.diets.map((g) => (
                      <li key={g.diet} className="flex items-start gap-3 px-3 py-2" data-testid="need" data-need={g.diet}>
                        <Icon name="restaurant" size={20} className="mt-0.5 shrink-0 text-on-surface-variant" />
                        <span className="min-w-0 flex-1">
                          <span className="block text-title-s text-on-surface">
                            {DIET_WORD[g.diet]} · {g.names.length}
                          </span>
                          <span className="block text-body-m text-on-surface-variant">{g.names.join(", ")}</span>
                        </span>
                      </li>
                    ))}
                    {needs.notes.map((n) => (
                      <li key={n.name} className="flex items-start gap-3 px-3 py-2" data-testid="need-note">
                        <Icon name="info" size={20} className="mt-0.5 shrink-0 text-on-surface-variant" />
                        <span className="min-w-0 flex-1 text-body-m text-on-surface">
                          <span className="text-title-s">{n.name}:</span> {n.note}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-2">
                <h3 className="text-title-s text-on-surface">Eating</h3>
                <ul className="grid gap-x-6 gap-y-1 medium:grid-cols-2" data-testid="meal-eaters">
                  {eaters.map((e) => (
                    <li key={e.id} className="text-body-m" data-testid="eater">
                      <span className="text-on-surface">{e.name}</span>
                      <span className="text-on-surface-variant">
                        {" "}
                        · {kindLabel(e.kind)}
                        {hasFoodNeeds(e)
                          ? ` · ${[...e.allergens.map((a) => ALLERGEN_WORD[a]), ...e.diets.map((d) => DIET_WORD[d])].join(", ") || "see note"}`
                          : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </Card>
          );
        })
      )}
    </section>
  );
}
