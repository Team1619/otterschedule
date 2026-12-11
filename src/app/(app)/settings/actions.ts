"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/action-form";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { canEditFood, canSignUp } from "@/lib/permissions";
import { readFoodFields, saveFood } from "@/lib/people/food";
import { loadFoodOptions } from "@/lib/food-options";
import { cleanPreferredName, cleanPronouns, planRoleRequest, planSubteams } from "@/lib/people/profile";
import { reencodePhoto } from "@/lib/images/reencode";
import { notifyRoleRequest, recordRoleRequest } from "@/lib/people/requests";
import { applyOwnSubteams } from "@/lib/people/subteams";
import { getActiveSeason } from "@/lib/season";
import { requireViewer } from "@/lib/session";

// Every action here changes only the signed-in person: the id comes from the session.

const done = (message: string): ActionState => {
  revalidatePath("/", "layout");
  return { ok: true, message };
};

/** Preferred name (blank: the roster's) and pronouns. */
export async function updateProfile(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requireViewer();
  const name = cleanPreferredName(form.get("preferredName"));
  const pronouns = cleanPronouns(form.get("pronouns"));
  const errors = [name, pronouns].flatMap((r) => (r.ok ? [] : [r.message]));
  if (errors.length || !name.ok || !pronouns.ok) return { ok: false, errors };
  await prisma.$transaction(async (tx) => {
    const before = await tx.person.findUniqueOrThrow({ where: { id: viewer.id }, select: { displayName: true, rosterName: true, nameChosen: true, pronouns: true } });
    const data = { displayName: name.name ?? before.rosterName, nameChosen: name.name !== null, pronouns: pronouns.pronouns };
    await tx.person.update({ where: { id: viewer.id }, data });
    await audit(tx, { actorId: viewer.id, entityType: "Person", entityId: viewer.id, action: "profile-update", before, after: data });
  });
  return done("Saved.");
}

export async function uploadPhoto(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requireViewer();
  const file = form.get("photo");
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: "Choose a picture." };
  const r = await reencodePhoto(new Uint8Array(await file.arrayBuffer()));
  if (!r.ok) return { ok: false, message: r.message };
  const bytes = r.bytes;
  const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
  await prisma.$transaction(async (tx) => {
    await tx.personPhoto.upsert({
      where: { personId: viewer.id },
      update: { contentType: r.contentType, data: bytes, hash, source: "UPLOAD" },
      create: { personId: viewer.id, contentType: r.contentType, data: bytes, hash, source: "UPLOAD" },
    });
    await audit(tx, { actorId: viewer.id, entityType: "Person", entityId: viewer.id, action: "photo-upload", after: { contentType: r.contentType, bytes: bytes.length } });
  });
  return done("Picture saved.");
}

/** Removes the picture and stops importing one from the sign-in provider. */
export async function removePhoto(): Promise<ActionState> {
  const viewer = await requireViewer();
  await prisma.$transaction(async (tx) => {
    await tx.personPhoto.deleteMany({ where: { personId: viewer.id } });
    await tx.person.update({ where: { id: viewer.id }, data: { photoOptOut: true } });
    await audit(tx, { actorId: viewer.id, entityType: "Person", entityId: viewer.id, action: "photo-remove" });
  });
  return done("Picture removed.");
}

/** Lets the sign-in provider's picture come back at the next sign-in. */
export async function allowProviderPhoto(): Promise<ActionState> {
  const viewer = await requireViewer();
  await prisma.person.update({ where: { id: viewer.id }, data: { photoOptOut: false } });
  return done("Your sign-in picture will be used the next time you sign in.");
}

/**
 * The person's own primary and secondary subteams. Roster imports leave them alone from now
 * on. Upcoming signups under a subteam they leave move to their primary subteam.
 */
export async function updateSubteams(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requireViewer();
  if (!canSignUp(viewer)) return { ok: false, message: "Only members and mentors are on subteams." };
  const season = await getActiveSeason();
  if (!season) return { ok: false, message: "There is no active season." };
  const seasonSubteams = await prisma.subteam.findMany({ where: { seasonId: season.id, archivedAt: null }, select: { id: true } });
  const current = await prisma.subteamMembership.findMany({ where: { personId: viewer.id, subteam: { seasonId: season.id } } });
  const plan = planSubteams({
    current,
    seasonSubteamIds: seasonSubteams.map((s) => s.id),
    primary: String(form.get("primary") ?? ""),
    secondary: form.getAll("secondary").map(String),
  });
  if (!plan.ok) return { ok: false, message: plan.message };
  const moved = await prisma.$transaction(async (tx) => {
    const count = await applyOwnSubteams(tx, { personId: viewer.id, seasonId: season.id, primary: plan.primary, secondary: plan.secondary });
    await audit(tx, {
      actorId: viewer.id,
      entityType: "Person",
      entityId: viewer.id,
      action: "subteams-update",
      before: current.map((m) => ({ subteamId: m.subteamId, isPrimary: m.isPrimary })),
      after: { primary: plan.primary, secondary: plan.secondary, signupsMoved: count },
    });
    return count;
  });
  return done(moved ? `Subteams saved. ${moved} upcoming ${moved === 1 ? "signup moved" : "signups moved"} to your primary subteam.` : "Subteams saved.");
}

/** Asks a planner for another kind or lead role; what already matches is not asked for. */
export async function requestRole(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requireViewer();
  const role = planRoleRequest({ kind: String(form.get("kind") ?? ""), leadRole: String(form.get("leadRole") ?? "NONE") });
  if (!role.ok) return { ok: false, message: role.message };
  const season = await getActiveSeason();
  await prisma.$transaction(async (tx) => {
    await recordRoleRequest(tx, { personId: viewer.id, seasonId: season?.id ?? null, pending: false, currentKind: viewer.kind, kind: role.kind, leadRole: role.leadRole });
    await audit(tx, { actorId: viewer.id, entityType: "Person", entityId: viewer.id, action: "role-request", after: role });
  });
  const asked = await prisma.person.count({ where: { id: viewer.id, OR: [{ requestedKind: { not: null } }, { memberships: { some: { requestedRole: { not: null } } } }] } });
  if (asked) await notifyRoleRequest(viewer.id);
  return done(asked ? "Sent to the planners." : "That is already your role.");
}

export async function withdrawRoleRequest(): Promise<ActionState> {
  const viewer = await requireViewer();
  await prisma.$transaction([
    prisma.person.update({ where: { id: viewer.id }, data: { requestedKind: null } }),
    prisma.subteamMembership.updateMany({ where: { personId: viewer.id }, data: { requestedRole: null } }),
  ]);
  return done("Request withdrawn.");
}

/** The person's own food allergies, diets and note. Roster imports leave them alone from now on. */
export async function updateFood(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requireViewer();
  if (!canEditFood(viewer, viewer)) return { ok: false, message: "Only members and mentors eat at shift meals." };
  const r = readFoodFields(await loadFoodOptions(prisma), form);
  if (!r.ok) return { ok: false, message: r.message };
  await prisma.$transaction((tx) => saveFood(tx, { actorId: viewer.id, personId: viewer.id, food: r.food }));
  return done("Saved.");
}
