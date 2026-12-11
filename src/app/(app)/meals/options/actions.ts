"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/action-form";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { loadFoodOptions } from "@/lib/food-options";
import { canManageFoodOptions } from "@/lib/permissions";
import { cleanFoodLabel, newFoodKey, type FoodKind } from "@/lib/rules/food";
import { requireAllowed } from "@/lib/session";

// The team's allergy and diet lists. Meal coordinators, planners and admins. Labels are not
// personal data, so the audit rows keep them; nobody's picks are recorded.

const done = (message: string): ActionState => {
  revalidatePath("/", "layout");
  return { ok: true, message };
};

/** Adds an allergy or diet at the end of its list. */
export async function addFoodOption(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requireAllowed(canManageFoodOptions);
  const kind = String(form.get("kind") ?? "") as FoodKind;
  if (kind !== "ALLERGY" && kind !== "DIET") return { ok: false, message: "Pick allergies or diets." };
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('food-options'))`;
    const r = cleanFoodLabel(form.get("label"), await loadFoodOptions(tx));
    if (!r.ok) return { ok: false, message: r.message };
    const all = await tx.foodOption.findMany({ select: { key: true, kind: true, position: true } });
    const key = newFoodKey(r.label, all.map((o) => o.key));
    const position = Math.max(-1, ...all.filter((o) => o.kind === kind).map((o) => o.position)) + 1;
    await tx.foodOption.create({ data: { key, kind, label: r.label, position } });
    await audit(tx, { actorId: viewer.id, entityType: "FoodOption", entityId: key, action: "add", after: { kind, label: r.label } });
    return done(`Added ${r.label}.`);
  });
}

/** Renames one. Its key stays, so everyone who picked it keeps it. */
export async function renameFoodOption(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requireAllowed(canManageFoodOptions);
  const key = String(form.get("key") ?? "");
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('food-options'))`;
    const before = await tx.foodOption.findUnique({ where: { key } });
    if (!before) return { ok: false, message: "It was removed meanwhile." };
    const r = cleanFoodLabel(form.get("label"), await loadFoodOptions(tx), key);
    if (!r.ok) return { ok: false, message: r.message };
    if (r.label === before.label) return { ok: true, message: "No change." };
    await tx.foodOption.update({ where: { key }, data: { label: r.label } });
    await audit(tx, { actorId: viewer.id, entityType: "FoodOption", entityId: key, action: "rename", before: { label: before.label }, after: { label: r.label } });
    return done("Renamed.");
  });
}

/** Removes one from the list and from everyone who picked it. */
export async function removeFoodOption(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requireAllowed(canManageFoodOptions);
  const key = String(form.get("key") ?? "");
  return prisma.$transaction(async (tx) => {
    const before = await tx.foodOption.findUnique({ where: { key } });
    if (!before) return { ok: true, message: "Already removed." };
    await tx.foodOption.delete({ where: { key } });
    const people = await tx.$executeRaw`
      UPDATE "Person" SET "allergens" = array_remove("allergens", ${key}), "diets" = array_remove("diets", ${key})
      WHERE ${key} = ANY("allergens") OR ${key} = ANY("diets")`;
    await audit(tx, { actorId: viewer.id, entityType: "FoodOption", entityId: key, action: "remove", before: { kind: before.kind, label: before.label }, after: { people } });
    return done(`Removed ${before.label}.`);
  });
}
