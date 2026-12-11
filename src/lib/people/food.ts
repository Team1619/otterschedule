/**
 * Saving someone's diets and allergies from the app. From then on roster imports leave them
 * alone (foodChosen). The audit row says who changed them, never what they are.
 */
import type { Prisma } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { readFoodForm, type Food, type FoodOptions } from "@/lib/rules/food";

export async function saveFood(tx: Prisma.TransactionClient, input: { actorId: string; personId: string; food: Food }) {
  await tx.person.update({ where: { id: input.personId }, data: { ...input.food, foodChosen: true } });
  await audit(tx, {
    actorId: input.actorId,
    entityType: "Person",
    entityId: input.personId,
    action: input.actorId === input.personId ? "food-update" : "food-update-planner",
  });
}

/** The FoodFields inputs (src/components/food-fields.tsx) from a submitted form. */
export const readFoodFields = (options: FoodOptions, form: FormData) =>
  readFoodForm(options, { allergens: form.getAll("allergen"), diets: form.getAll("diet"), note: form.get("foodNote") });
