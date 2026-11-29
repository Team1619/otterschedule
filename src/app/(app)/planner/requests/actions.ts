"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/action-form";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { planRoleRequest, type Kind } from "@/lib/people/profile";
import { getActiveSeason } from "@/lib/season";
import { requirePlanner } from "@/lib/session";

type Tx = Prisma.TransactionClient;

const done = (message: string): ActionState => {
  revalidatePath("/", "layout");
  return { ok: true, message };
};

/**
 * Makes someone a member, mentor or volunteer. A new mentor is recorded as approved by this
 * planner; someone who stops being a mentor loses the planner role (mentors only); a volunteer
 * leaves their subteams and their upcoming signups are dropped, as with the roster import.
 */
async function setKind(tx: Tx, personId: string, kind: Kind, approver: string, seasonId: string | null) {
  const before = await tx.person.findUniqueOrThrow({ where: { id: personId }, select: { kind: true, approvedAt: true } });
  await tx.person.update({
    where: { id: personId },
    data: {
      kind,
      requestedKind: null,
      ...(kind === "MENTOR" && !before.approvedAt ? { approvedBy: approver, approvedAt: new Date() } : {}),
      ...(kind !== "MENTOR" ? { isPlanner: false } : {}),
    },
  });
  if (kind === "VOLUNTEER") {
    const now = new Date();
    await tx.signup.updateMany({
      where: { personId, status: "PLANNED", shift: { startsAt: { gt: now } } },
      data: { status: "DROPPED", reason: null, reasonNote: "Became a volunteer", droppedAt: now },
    });
    if (seasonId) await tx.subteamMembership.deleteMany({ where: { personId, subteam: { seasonId } } });
  }
}

/** Gives the lead role the person asked for, if it fits their kind. Returns a refusal, or null. */
async function grantLeadRole(tx: Tx, personId: string, seasonId: string | null): Promise<string | null> {
  const person = await tx.person.findUniqueOrThrow({ where: { id: personId }, select: { kind: true } });
  const asked = seasonId ? await tx.subteamMembership.findFirst({ where: { personId, subteam: { seasonId }, requestedRole: { not: null } } }) : null;
  if (!asked?.requestedRole) return null;
  const fits = planRoleRequest({ kind: person.kind, leadRole: asked.requestedRole });
  if (!fits.ok) return `${fits.message} Change their kind first.`;
  await tx.subteamMembership.update({ where: { id: asked.id }, data: { role: asked.requestedRole, requestedRole: null } });
  return null;
}

/** Lets a person waiting for approval in, as the kind chosen here, with their lead role if ticked. */
export async function approvePerson(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requirePlanner();
  const season = await getActiveSeason();
  const personId = String(form.get("personId") ?? "");
  const kind = planRoleRequest({ kind: String(form.get("kind") ?? ""), leadRole: "NONE" });
  if (!kind.ok) return { ok: false, message: kind.message };
  const person = await prisma.person.findUnique({ where: { id: personId }, select: { pending: true, active: true, displayName: true } });
  if (!person?.pending || !person.active) return { ok: false, message: "That person is not waiting for approval." };
  const acceptLead = form.get("acceptLead") === "on";
  if (acceptLead && season) {
    const asked = await prisma.subteamMembership.findFirst({ where: { personId, subteam: { seasonId: season.id }, requestedRole: { not: null } } });
    const fits = asked?.requestedRole ? planRoleRequest({ kind: kind.kind, leadRole: asked.requestedRole }) : null;
    if (fits && !fits.ok) return { ok: false, message: `${fits.message} Pick another kind, or leave the lead role unticked.` };
  }
  await prisma.$transaction(async (tx) => {
    await setKind(tx, personId, kind.kind, viewer.displayName, season?.id ?? null);
    await tx.person.update({ where: { id: personId }, data: { pending: false } });
    if (acceptLead) await grantLeadRole(tx, personId, season?.id ?? null);
    await tx.subteamMembership.updateMany({ where: { personId }, data: { requestedRole: null } });
    await audit(tx, { actorId: viewer.id, entityType: "Person", entityId: personId, action: "approve", after: { kind: kind.kind, lead: acceptLead } });
  });
  return done(`${person.displayName} is in.`);
}

/** Turns away someone waiting for approval: they can no longer sign in (like leaving the roster). */
export async function declinePerson(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requirePlanner();
  const personId = String(form.get("personId") ?? "");
  const person = await prisma.person.findUnique({ where: { id: personId }, select: { pending: true, displayName: true } });
  if (!person?.pending) return { ok: false, message: "That person is not waiting for approval." };
  await prisma.$transaction(async (tx) => {
    await tx.person.update({ where: { id: personId }, data: { active: false, pending: false, requestedKind: null } });
    await audit(tx, { actorId: viewer.id, entityType: "Person", entityId: personId, action: "decline" });
  });
  return done(`${person.displayName} was turned away.`);
}

/** Approves or declines one part of a team member's request: their kind, or their lead role. */
export async function decideRoleRequest(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requirePlanner();
  const season = await getActiveSeason();
  const personId = String(form.get("personId") ?? "");
  const part = String(form.get("part") ?? "");
  const approve = form.get("decision") === "approve";
  const person = await prisma.person.findUnique({ where: { id: personId }, select: { displayName: true, requestedKind: true, pending: true } });
  if (!person || person.pending) return { ok: false, message: "That request no longer exists." };
  if (part === "kind") {
    if (!person.requestedKind) return { ok: false, message: "That request no longer exists." };
    const kind = person.requestedKind;
    await prisma.$transaction(async (tx) => {
      if (approve) await setKind(tx, personId, kind, viewer.displayName, season?.id ?? null);
      else await tx.person.update({ where: { id: personId }, data: { requestedKind: null } });
      await audit(tx, { actorId: viewer.id, entityType: "Person", entityId: personId, action: approve ? "kind-approve" : "kind-decline", after: { kind } });
    });
    return done(approve ? `${person.displayName} is now a ${kind.toLowerCase()}.` : "Declined.");
  }
  if (part === "lead") {
    let refused: string | null = null;
    await prisma.$transaction(async (tx) => {
      if (approve) refused = await grantLeadRole(tx, personId, season?.id ?? null);
      else await tx.subteamMembership.updateMany({ where: { personId }, data: { requestedRole: null } });
      if (!refused) await audit(tx, { actorId: viewer.id, entityType: "Person", entityId: personId, action: approve ? "lead-approve" : "lead-decline" });
    });
    if (refused) return { ok: false, message: refused };
    return done(approve ? "Lead role approved." : "Declined.");
  }
  return { ok: false, message: "Unknown request." };
}
