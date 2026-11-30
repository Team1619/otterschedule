import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { roleRequestPush } from "@/lib/push/messages";
import { sendPush } from "@/lib/push/send";
import { roleChanges, type Kind, type LeadRole } from "./profile";

/**
 * Records the kind and lead role a person asked for, as requests a planner approves. A person
 * waiting for approval asks for everything; someone already on the team asks only for what
 * differs. The lead role is asked for on their primary subteam. Call inside a transaction.
 */
export async function recordRoleRequest(
  tx: Prisma.TransactionClient,
  input: { personId: string; seasonId: string | null; pending: boolean; currentKind: Kind; kind: Kind; leadRole: LeadRole },
): Promise<void> {
  const primary = input.seasonId
    ? await tx.subteamMembership.findFirst({ where: { personId: input.personId, isPrimary: true, subteam: { seasonId: input.seasonId } } })
    : null;
  const wanted = { kind: input.kind, leadRole: input.leadRole };
  const req = input.pending
    ? { requestedKind: input.kind, requestedRole: input.leadRole === "NONE" ? null : input.leadRole }
    : roleChanges({ kind: input.currentKind, leadRole: primary?.role ?? "NONE" }, wanted);
  await tx.person.update({ where: { id: input.personId }, data: { requestedKind: req.requestedKind } });
  if (input.seasonId) {
    // One open lead-role request at a time, on the primary subteam.
    await tx.subteamMembership.updateMany({ where: { personId: input.personId, subteam: { seasonId: input.seasonId } }, data: { requestedRole: null } });
    if (primary && req.requestedRole) await tx.subteamMembership.update({ where: { id: primary.id }, data: { requestedRole: req.requestedRole } });
  }
}

/** After a request is saved: tells the planners by push, if anything is asked. Never throws. */
export async function notifyRoleRequest(personId: string): Promise<void> {
  const p = await prisma.person.findUnique({
    where: { id: personId },
    select: { displayName: true, pending: true, requestedKind: true, memberships: { where: { requestedRole: { not: null } }, select: { requestedRole: true } } },
  });
  // Someone waiting to join is a join request: the planners heard about it when they signed in.
  if (!p || p.pending) return;
  const message = roleRequestPush({ name: p.displayName, kind: p.requestedKind, leadRole: p.memberships[0]?.requestedRole ?? null });
  if (message) await sendPush("ROLE_REQUEST", { planners: true, except: personId }, message);
}
