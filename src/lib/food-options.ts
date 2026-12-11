/** The team's allergy and diet lists (FoodOption), each in its own order. */
import type { Prisma } from "@/generated/prisma/client";
import type { FoodOptions } from "@/lib/rules/food";

export async function loadFoodOptions(db: Pick<Prisma.TransactionClient, "foodOption">): Promise<FoodOptions> {
  const all = await db.foodOption.findMany({ orderBy: [{ position: "asc" }, { label: "asc" }], select: { key: true, kind: true, label: true } });
  return { allergies: all.filter((o) => o.kind === "ALLERGY"), diets: all.filter((o) => o.kind === "DIET") };
}
