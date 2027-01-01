"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/action-form";
import { adminEmailsFromEnv } from "@/lib/admin-config";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { deleteBlockers } from "@/lib/people/delete";
import { setKind } from "@/lib/people/kind";
import { cleanPronouns, planAdminSubteams, planRoleRequest } from "@/lib/people/profile";
import { reencodePhoto } from "@/lib/images/reencode";
import { domainList, onTeamDomain, rosterEmailDomains } from "@/lib/roster/config";
import { getActiveSeason } from "@/lib/season";
import { requireAdmin } from "@/lib/session";

// Admins manage everything about a person. Each action is audited with the admin's name.
// Roster fields (names, email, kind, subteams, lead roles, flags) are set again by the next
// roster CSV import, as for planners' imports.

const personOf = (form: FormData) => String(form.get("personId") ?? "");
const done = (personId: string, message: string): ActionState => {
  revalidatePath("/", "layout");
  revalidatePath(`/admin/people/${personId}`);
  return { ok: true, message };
};
const oneLine = (v: FormDataEntryValue | null) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();

/** Shown name, roster name, pronouns and email. A new email unlinks their sign-in and signs them out. */
export async function adminUpdateProfile(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const personId = personOf(form);
  const before = await prisma.person.findUnique({ where: { id: personId } });
  if (!before) return { ok: false, message: "That person no longer exists." };
  const displayName = oneLine(form.get("displayName"));
  const rosterName = oneLine(form.get("rosterName"));
  const email = oneLine(form.get("email")).toLowerCase();
  const pronouns = cleanPronouns(form.get("pronouns"));
  const errors: string[] = [];
  if (!displayName || displayName.length > 100) errors.push("Name: 1 to 100 characters.");
  if (!rosterName || rosterName.length > 100) errors.push("Roster name: 1 to 100 characters.");
  const domains = rosterEmailDomains();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push("Email: not an email address.");
  else if (!onTeamDomain(email, domains)) errors.push(`Email: must be a ${domainList(domains, "@")} address.`);
  if (!pronouns.ok) errors.push(pronouns.message);
  if (errors.length || !pronouns.ok) return { ok: false, errors };
  if (email !== before.email && (await prisma.person.findUnique({ where: { email } }))) return { ok: false, message: `${email} belongs to someone else.` };

  await prisma.$transaction(async (tx) => {
    const emailChanged = email !== before.email;
    await tx.person.update({
      where: { id: personId },
      data: {
        displayName,
        rosterName,
        nameChosen: displayName !== rosterName,
        pronouns: pronouns.pronouns,
        email,
        // Their sign-in belonged to the old address: they sign in again with the new one.
        ...(emailChanged ? { userId: null } : {}),
      },
    });
    if (emailChanged && before.userId) await tx.session.deleteMany({ where: { userId: before.userId } });
    await audit(tx, {
      actorId: admin.id,
      entityType: "Person",
      entityId: personId,
      action: "admin-profile",
      before: { displayName: before.displayName, rosterName: before.rosterName, pronouns: before.pronouns, email: before.email },
      after: { displayName, rosterName, pronouns: pronouns.pronouns, email },
    });
  });
  return done(personId, "Saved.");
}

/** Kind and the planner, team lead, meal coordinator and admin flags. */
export async function adminUpdateRoles(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const personId = personOf(form);
  const before = await prisma.person.findUnique({ where: { id: personId } });
  if (!before) return { ok: false, message: "That person no longer exists." };
  const kind = planRoleRequest({ kind: String(form.get("kind") ?? ""), leadRole: "NONE" });
  if (!kind.ok) return { ok: false, message: kind.message };
  const isPlanner = form.get("isPlanner") === "on";
  const isMealCoordinator = form.get("isMealCoordinator") === "on";
  const isTeamLead = form.get("isTeamLead") === "on";
  const isAdmin = form.get("isAdmin") === "on";
  if (isPlanner && kind.kind !== "MENTOR") return { ok: false, message: "Only mentors can be planners." };
  if (isTeamLead && kind.kind !== "MEMBER") return { ok: false, message: "Only members can be team leads. Mentors already see every member." };
  if (before.pending && (isPlanner || isAdmin)) return { ok: false, message: "Let them in on Requests first." };
  if (personId === admin.id && before.isAdmin && !isAdmin) return { ok: false, message: "You can't remove your own admin rights. Ask another admin." };
  const season = await getActiveSeason();
  await prisma.$transaction(async (tx) => {
    if (kind.kind !== before.kind) await setKind(tx, personId, kind.kind, admin.displayName, season?.id ?? null);
    await tx.person.update({ where: { id: personId }, data: { isPlanner, isMealCoordinator, isTeamLead, isAdmin } });
    await audit(tx, {
      actorId: admin.id,
      entityType: "Person",
      entityId: personId,
      action: "admin-roles",
      before: { kind: before.kind, isPlanner: before.isPlanner, isMealCoordinator: before.isMealCoordinator, isTeamLead: before.isTeamLead, isAdmin: before.isAdmin },
      after: { kind: kind.kind, isPlanner, isMealCoordinator, isTeamLead, isAdmin },
    });
  });
  return done(personId, "Roles saved.");
}

/** Subteams and lead roles. Upcoming signups under a removed subteam move to the primary one. */
export async function adminUpdateSubteams(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const personId = personOf(form);
  const season = await getActiveSeason();
  if (!season) return { ok: false, message: "There is no active season." };
  const person = await prisma.person.findUnique({ where: { id: personId }, select: { kind: true } });
  if (!person) return { ok: false, message: "That person no longer exists." };
  const current = await prisma.subteamMembership.findMany({ where: { personId, subteam: { seasonId: season.id } } });
  const seasonSubteams = (await prisma.subteam.findMany({ where: { seasonId: season.id, archivedAt: null }, select: { id: true } })).map((s) => s.id);
  const plan = planAdminSubteams({
    kind: person.kind,
    seasonSubteamIds: seasonSubteams,
    rows: current.map((m) => ({ subteamId: m.subteamId, remove: form.get(`remove-${m.subteamId}`) === "on", role: String(form.get(`role-${m.subteamId}`) ?? m.role) })),
    primary: String(form.get("primary") ?? ""),
    add: String(form.get("add") ?? ""),
  });
  if (!plan.ok) return { ok: false, message: plan.message };
  const wanted = plan.memberships.map((m) => m.subteamId);
  const primary = plan.memberships.find((m) => m.isPrimary)?.subteamId;
  const moved = await prisma.$transaction(async (tx) => {
    await tx.subteamMembership.deleteMany({ where: { personId, subteam: { seasonId: season.id }, subteamId: { notIn: wanted } } });
    for (const m of plan.memberships) {
      await tx.subteamMembership.upsert({
        where: { personId_subteamId: { personId, subteamId: m.subteamId } },
        update: { isPrimary: m.isPrimary, role: m.role, requestedRole: null },
        create: { personId, subteamId: m.subteamId, isPrimary: m.isPrimary, role: m.role },
      });
    }
    const upcoming = { personId, status: "PLANNED" as const, shift: { startsAt: { gt: new Date() }, seasonId: season.id }, subteamId: { notIn: wanted } };
    const count = primary
      ? (await tx.signup.updateMany({ where: upcoming, data: { subteamId: primary } })).count
      : (await tx.signup.updateMany({ where: upcoming, data: { status: "DROPPED", reasonNote: "Removed from the subteam", droppedAt: new Date() } })).count;
    await audit(tx, {
      actorId: admin.id,
      entityType: "Person",
      entityId: personId,
      action: "admin-subteams",
      before: current.map((m) => ({ subteamId: m.subteamId, isPrimary: m.isPrimary, role: m.role })),
      after: { memberships: plan.memberships, signupsMoved: count },
    });
    return count;
  });
  return done(personId, moved ? `Subteams saved. ${moved} upcoming ${moved === 1 ? "signup" : "signups"} ${primary ? "moved to their primary subteam" : "dropped"}.` : "Subteams saved.");
}

/** Deactivates (no sign-in, upcoming signups dropped, as when they leave the roster) or reactivates someone. */
export async function adminSetActive(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const personId = personOf(form);
  const active = form.get("active") === "yes";
  if (personId === admin.id && !active) return { ok: false, message: "You can't deactivate yourself." };
  const person = await prisma.person.findUnique({ where: { id: personId }, select: { userId: true, displayName: true } });
  if (!person) return { ok: false, message: "That person no longer exists." };
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.person.update({ where: { id: personId }, data: { active, ...(active ? {} : { pending: false }) } });
    if (!active) {
      await tx.signup.updateMany({
        where: { personId, status: "PLANNED", shift: { startsAt: { gt: now } } },
        data: { status: "DROPPED", reason: null, reasonNote: "Deactivated", droppedAt: now },
      });
      if (person.userId) await tx.session.deleteMany({ where: { userId: person.userId } });
    }
    await audit(tx, { actorId: admin.id, entityType: "Person", entityId: personId, action: active ? "admin-reactivate" : "admin-deactivate" });
  });
  return done(personId, active ? `${person.displayName} can sign in again.` : `${person.displayName} is deactivated.`);
}

/**
 * Deletes someone for good: the person, their sign-in account and sessions, picture, subteams,
 * push devices and calendar link. Only for someone with no shift history (see deleteBlockers);
 * the rest are deactivated instead. The audit keeps their name and kind, never their email.
 */
export async function adminDeletePerson(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const personId = personOf(form);
  const p = await prisma.person.findUnique({
    where: { id: personId },
    select: { email: true, displayName: true, kind: true, pending: true, userId: true, _count: { select: { signups: true } } },
  });
  if (!p) return { ok: false, message: "That person no longer exists." };
  const self = personId === admin.id;
  const blockers = deleteBlockers({
    self,
    adminViaServer: adminEmailsFromEnv().has(p.email.toLowerCase()),
    signups: p._count.signups,
    signupsForOthers: await prisma.signup.count({ where: { createdById: personId, personId: { not: personId } } }),
  });
  if (blockers.length) return { ok: false, message: [...blockers, ...(self ? [] : ["Deactivate them instead."])].join(" ") };
  try {
    await prisma.$transaction(async (tx) => {
      await tx.person.delete({ where: { id: personId } });
      if (p.userId) await tx.user.delete({ where: { id: p.userId } });
      await audit(tx, { actorId: admin.id, entityType: "Person", entityId: personId, action: "admin-delete", before: { displayName: p.displayName, kind: p.kind, pending: p.pending } });
    });
  } catch {
    // A signup made for them meanwhile keeps them (the database refuses the delete).
    return { ok: false, message: "They now have shift history and can't be deleted. Deactivate them instead." };
  }
  revalidatePath("/", "layout");
  redirect("/admin/people?deleted=1");
}

/** Ends every session of theirs: they must sign in again. */
export async function adminSignOutEverywhere(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const personId = personOf(form);
  const person = await prisma.person.findUnique({ where: { id: personId }, select: { userId: true } });
  if (!person) return { ok: false, message: "That person no longer exists." };
  const n = person.userId ? (await prisma.session.deleteMany({ where: { userId: person.userId } })).count : 0;
  await prisma.$transaction(async (tx) => {
    await audit(tx, { actorId: admin.id, entityType: "Person", entityId: personId, action: "admin-sign-out", after: { sessions: n } });
  });
  return done(personId, n ? `Signed out of ${n} ${n === 1 ? "session" : "sessions"}.` : "They were not signed in.");
}

/** Uploads a picture for them. */
export async function adminUploadPhoto(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const personId = personOf(form);
  const file = form.get("photo");
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: "Choose a picture." };
  const r = await reencodePhoto(new Uint8Array(await file.arrayBuffer()));
  if (!r.ok) return { ok: false, message: r.message };
  const bytes = r.bytes;
  const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
  await prisma.$transaction(async (tx) => {
    const data = { contentType: r.contentType, data: bytes, hash, source: "UPLOAD" as const };
    await tx.personPhoto.upsert({ where: { personId }, update: data, create: { personId, ...data } });
    await audit(tx, { actorId: admin.id, entityType: "Person", entityId: personId, action: "admin-photo-upload" });
  });
  return done(personId, "Picture saved.");
}
