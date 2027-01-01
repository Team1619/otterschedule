"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/action-form";
import { audit } from "@/lib/audit";
import { newCalendarToken } from "@/lib/calendar/feed";
import { prisma } from "@/lib/db";
import { canViewSomeSubteam, canManageSubteam } from "@/lib/permissions";
import { requireAllowed } from "@/lib/session";
import { targetErrors, targetsOf } from "@/lib/rules/targets";
import { getActiveSeason } from "@/lib/season";
import { readStarChart } from "@/lib/skills/star-chart";

const NOT_YOURS: ActionState = { ok: false, message: "Only this subteam's leads, its mentors and planners can do that." };

/** A subteam's leads (or a planner) create or replace its calendar link; the old one stops working. */
export async function makeSubteamCalendarLink(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requireAllowed(canViewSomeSubteam);
  const subteamId = String(form.get("subteamId") ?? "");
  if (!canManageSubteam(viewer, subteamId)) return NOT_YOURS;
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
  if (!canManageSubteam(viewer, subteamId)) return NOT_YOURS;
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

/**
 * Member targets per shift: minimum, goal, optimal and cap. Setting them on a subteam
 * without any makes it a core subteam (Coverage colors, Member gaps, the cap warning).
 * For the subteam's leads and mentors, and planners.
 */
export async function updateMemberTargets(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requireAllowed(canViewSomeSubteam);
  const season = await getActiveSeason();
  const id = String(form.get("id") ?? "");
  if (!canManageSubteam(viewer, id)) return NOT_YOURS;
  const subteam = season && (await prisma.subteam.findFirst({ where: { id, seasonId: season.id, archivedAt: null } }));
  if (!subteam) return { ok: false, message: "That subteam no longer exists." };
  const before = targetsOf(subteam);
  const num = (k: string) => {
    const raw = String(form.get(k) ?? "").trim();
    return raw === "" ? NaN : Number(raw);
  };
  const t = { min: num("memberMin"), goal: num("memberGoal"), optimal: num("memberOptimal"), cap: num("memberCap") };
  const errors = targetErrors(t);
  if (errors.length) return { ok: false, errors };
  await prisma.$transaction(async (tx) => {
    await tx.subteam.update({
      where: { id: subteam.id },
      data: { memberMin: t.min, memberGoal: t.goal, memberOptimal: t.optimal, memberCap: t.cap },
    });
    await audit(tx, { actorId: viewer.id, entityType: "Subteam", entityId: subteam.id, action: "member-targets", before, after: t });
  });
  revalidatePath("/", "layout");
  return { ok: true, message: "Saved." };
}

/** Removes a subteam's member targets: it stops being a core subteam. */
export async function clearMemberTargets(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requireAllowed(canViewSomeSubteam);
  const season = await getActiveSeason();
  const id = String(form.get("id") ?? "");
  if (!canManageSubteam(viewer, id)) return NOT_YOURS;
  const subteam = season && (await prisma.subteam.findFirst({ where: { id, seasonId: season.id, archivedAt: null } }));
  if (!subteam) return { ok: false, message: "That subteam no longer exists." };
  await prisma.$transaction(async (tx) => {
    await tx.subteam.update({ where: { id: subteam.id }, data: { memberMin: null, memberGoal: null, memberOptimal: null, memberCap: null } });
    await audit(tx, { actorId: viewer.id, entityType: "Subteam", entityId: subteam.id, action: "member-targets-clear", before: targetsOf(subteam) });
  });
  revalidatePath("/", "layout");
  return { ok: true, message: "Targets removed." };
}
