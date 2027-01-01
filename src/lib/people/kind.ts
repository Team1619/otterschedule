import type { Prisma } from "@/generated/prisma/client";
import type { Kind } from "./profile";

/**
 * Makes someone a member, mentor or volunteer. A new mentor is recorded as approved by
 * `approver`; someone who stops being a mentor loses the planner role (mentors only); a
 * volunteer leaves their subteams and their upcoming signups are dropped, as with the roster
 * import. Call inside a transaction.
 */
export async function setKind(tx: Prisma.TransactionClient, personId: string, kind: Kind, approver: string, seasonId: string | null) {
  const before = await tx.person.findUniqueOrThrow({ where: { id: personId }, select: { approvedAt: true } });
  await tx.person.update({
    where: { id: personId },
    data: {
      kind,
      requestedKind: null,
      ...(kind === "MENTOR" && !before.approvedAt ? { approvedBy: approver, approvedAt: new Date() } : {}),
      ...(kind !== "MENTOR" ? { isPlanner: false } : {}),
      ...(kind !== "MEMBER" ? { isTeamLead: false } : {}),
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
