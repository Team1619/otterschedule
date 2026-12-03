"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/action-form";
import { audit } from "@/lib/audit";
import { newCalendarToken } from "@/lib/calendar/feed";
import { prisma } from "@/lib/db";
import { canHaveCalendarLink } from "@/lib/permissions";
import { requireAllowed, requirePlanner } from "@/lib/session";

/** Creates the signed-in person's calendar link, or replaces it (the old link stops working). */
export async function makeCalendarLink(_prev: ActionState, _form: FormData): Promise<ActionState> {
  const viewer = await requireAllowed(canHaveCalendarLink);
  const before = await prisma.person.findUniqueOrThrow({ where: { id: viewer.id }, select: { calendarToken: true } });
  await prisma.$transaction(async (tx) => {
    await tx.person.update({ where: { id: viewer.id }, data: { calendarToken: newCalendarToken(), calendarTokenAt: new Date() } });
    // The token is a secret: the audit row records only that it changed.
    await audit(tx, { actorId: viewer.id, entityType: "Person", entityId: viewer.id, action: before.calendarToken ? "calendar-link-reset" : "calendar-link-create" });
  });
  revalidatePath("/my-shifts/calendar-link");
  return { ok: true, message: before.calendarToken ? "New link made. The old link no longer works." : "Link made." };
}

/** A planner turns off someone's calendar link (e.g. it was shared too widely). */
export async function plannerResetCalendarLink(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requirePlanner();
  const personId = String(form.get("personId") ?? "");
  const person = await prisma.person.findUnique({ where: { id: personId }, select: { calendarToken: true } });
  if (!person) return { ok: false, message: "That person no longer exists." };
  if (!person.calendarToken) return { ok: true, message: "They have no calendar link." };
  await prisma.$transaction(async (tx) => {
    await tx.person.update({ where: { id: personId }, data: { calendarToken: null, calendarTokenAt: null } });
    await audit(tx, { actorId: viewer.id, entityType: "Person", entityId: personId, action: "calendar-link-revoke" });
  });
  revalidatePath("/", "layout");
  return { ok: true, message: "Their calendar link no longer works. They can make a new one." };
}
