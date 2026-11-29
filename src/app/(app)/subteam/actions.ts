"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/action-form";
import { audit } from "@/lib/audit";
import { newCalendarToken } from "@/lib/calendar/feed";
import { prisma } from "@/lib/db";
import { canViewSomeSubteam, canViewSubteam } from "@/lib/permissions";
import { requireAllowed } from "@/lib/session";
import { readStarChart } from "@/lib/skills/star-chart";

/** A subteam's leads (or a planner) create or replace its calendar link; the old one stops working. */
export async function makeSubteamCalendarLink(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requireAllowed(canViewSomeSubteam);
  const subteamId = String(form.get("subteamId") ?? "");
  if (!canViewSubteam(viewer, subteamId)) return { ok: false, message: "Only this subteam's leads, its mentors and planners can do that." };
  const subteam = await prisma.subteam.findUnique({ where: { id: subteamId }, select: { calendarToken: true } });
  if (!subteam) return { ok: false, message: "That subteam no longer exists." };
  await prisma.$transaction(async (tx) => {
    await tx.subteam.update({ where: { id: subteamId }, data: { calendarToken: newCalendarToken(), calendarTokenAt: new Date() } });
    await audit(tx, { actorId: viewer.id, entityType: "Subteam", entityId: subteamId, action: subteam.calendarToken ? "calendar-link-reset" : "calendar-link-create" });
  });
  revalidatePath("/subteam");
  return { ok: true, message: subteam.calendarToken ? "New link made. The old link no longer works." : "Link made." };
}

/**
 * Star Chart import: replaces the season's machine sign-offs with the file's, and
 * records when and by whom. For the subteam's leads and planners. All or nothing.
 */
export async function importStarChart(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requireAllowed(canViewSomeSubteam);
  const subteamId = String(form.get("subteamId") ?? "");
  if (!canViewSubteam(viewer, subteamId)) return { ok: false, message: "Only this subteam's leads, its mentors and planners can do that." };
  const subteam = await prisma.subteam.findUnique({ where: { id: subteamId }, select: { seasonId: true, requiredSkills: true } });
  if (!subteam || subteam.requiredSkills.length === 0) return { ok: false, message: "This subteam does not track skills." };
  const file = form.get("file");
  const text = file instanceof File && file.size > 0 ? (file.size > 1_000_000 ? null : await file.text()) : String(form.get("csv") ?? "");
  if (text === null) return { ok: false, message: "The file is too large." };
  const { rows, errors } = readStarChart(text, subteam.requiredSkills);
  if (errors.length) return { ok: false, errors: errors.map((e) => `Line ${e.line}: ${e.message}`) };
  const people = await prisma.person.findMany({ where: { email: { in: rows.map((r) => r.email) }, active: true }, select: { id: true, email: true } });
  const idOf = new Map(people.map((p) => [p.email, p.id]));
  const missing = rows.filter((r) => !idOf.has(r.email));
  if (missing.length) return { ok: false, errors: missing.map((r) => `Line ${r.line}: ${r.email} is not an active roster member.`) };

  const now = new Date();
  const grants = rows.flatMap((r) => r.skills.map((qualification) => ({ personId: idOf.get(r.email)!, qualification, seasonId: subteam.seasonId, importedAt: now, importedById: viewer.id, grantedBy: "Star Chart" })));
  await prisma.$transaction(async (tx) => {
    await tx.qualificationGrant.deleteMany({ where: { seasonId: subteam.seasonId, qualification: { in: subteam.requiredSkills } } });
    if (grants.length) await tx.qualificationGrant.createMany({ data: grants });
    await audit(tx, { actorId: viewer.id, entityType: "Subteam", entityId: subteamId, action: "star-chart-import", after: { people: rows.length, signOffs: grants.length } });
  });
  revalidatePath("/", "layout");
  return { ok: true, message: `Imported ${grants.length} sign-offs for ${rows.length} people. The previous Star Chart was replaced.` };
}
