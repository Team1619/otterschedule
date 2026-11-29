"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/action-form";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";

async function setAdmin(personId: string, isAdmin: boolean): Promise<ActionState> {
  const viewer = await requireAdmin();
  const person = await prisma.person.findUnique({ where: { id: personId }, select: { id: true, displayName: true, active: true, isAdmin: true } });
  if (!person || !person.active) return { ok: false, message: "That person is not on the roster." };
  if (!isAdmin && person.id === viewer.id) return { ok: false, message: "You can't remove your own admin rights. Ask another admin." };
  if (person.isAdmin === isAdmin) return { ok: true };
  await prisma.$transaction(async (tx) => {
    await tx.person.update({ where: { id: person.id }, data: { isAdmin } });
    await audit(tx, {
      actorId: viewer.id,
      entityType: "Person",
      entityId: person.id,
      action: isAdmin ? "admin-grant" : "admin-revoke",
      before: { isAdmin: !isAdmin },
      after: { isAdmin },
    });
  });
  revalidatePath("/admin", "layout");
  return { ok: true, message: isAdmin ? `${person.displayName} is now an admin.` : `${person.displayName} is no longer an admin.` };
}

export async function grantAdmin(_prev: ActionState, form: FormData): Promise<ActionState> {
  return setAdmin(String(form.get("personId") ?? ""), true);
}

export async function revokeAdmin(_prev: ActionState, form: FormData): Promise<ActionState> {
  return setAdmin(String(form.get("personId") ?? ""), false);
}

