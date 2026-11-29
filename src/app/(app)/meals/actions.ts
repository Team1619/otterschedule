"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/action-form";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { isDateOnly, parseDateOnly } from "@/lib/dates";
import { canViewMeals } from "@/lib/permissions";
import { cleanProvider, type Meal } from "@/lib/rules/meals";
import { getActiveSeason } from "@/lib/season";
import { requireAllowed } from "@/lib/session";

/** Sets or clears who is providing one meal. Meal coordinators and planners only. */
export async function setMealProvider(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requireAllowed(canViewMeals);
  const season = await getActiveSeason();
  if (!season) return { ok: false, message: "There is no active season." };
  const date = String(form.get("date") ?? "");
  const meal = String(form.get("meal") ?? "") as Meal;
  if (!isDateOnly(date) || !["LUNCH", "DINNER"].includes(meal)) return { ok: false, message: "That meal does not exist." };
  const day = parseDateOnly(date);
  const served = await prisma.shift.count({ where: { seasonId: season.id, localDate: day, status: "OPEN", meals: { has: meal } } });
  if (!served) return { ok: false, message: "No shift serves that meal on that day." };
  const r = cleanProvider(form.get("provider"));
  if (!r.ok) return { ok: false, message: r.message };

  const key = { seasonId_date_meal: { seasonId: season.id, date: day, meal } };
  await prisma.$transaction(async (tx) => {
    const before = await tx.mealProvider.findUnique({ where: key });
    if (r.provider === null) {
      if (before) await tx.mealProvider.delete({ where: key });
    } else {
      await tx.mealProvider.upsert({
        where: key,
        update: { provider: r.provider, updatedById: viewer.id },
        create: { seasonId: season.id, date: day, meal, provider: r.provider, updatedById: viewer.id },
      });
    }
    await audit(tx, {
      actorId: viewer.id,
      entityType: "MealProvider",
      entityId: `${date}:${meal}`,
      action: r.provider === null ? "clear" : "set",
      before: { provider: before?.provider ?? null },
      after: { provider: r.provider },
    });
  });
  revalidatePath("/meals");
  return { ok: true, message: r.provider === null ? "Cleared." : "Saved." };
}
