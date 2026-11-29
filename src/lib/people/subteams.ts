import "server-only";
import type { Prisma } from "@/generated/prisma/client";

/**
 * Sets a person's own subteams in the active season: memberships not chosen are removed (a
 * lead role stays only on a kept subteam), the rest are created or updated, roster imports
 * leave them alone from now on, and upcoming signups under a subteam they left move to the
 * primary one. Returns how many signups moved. Call inside a transaction.
 */
export async function applyOwnSubteams(
  tx: Prisma.TransactionClient,
  input: { personId: string; seasonId: string; primary: string; secondary: string[]; now?: Date },
): Promise<number> {
  const { personId, seasonId, primary, secondary } = input;
  const wanted = [primary, ...secondary];
  await tx.subteamMembership.deleteMany({ where: { personId, subteam: { seasonId }, subteamId: { notIn: wanted } } });
  for (const subteamId of wanted) {
    await tx.subteamMembership.upsert({
      where: { personId_subteamId: { personId, subteamId } },
      update: { isPrimary: subteamId === primary },
      create: { personId, subteamId, isPrimary: subteamId === primary },
    });
  }
  await tx.person.update({ where: { id: personId }, data: { subteamsChosen: true } });
  const moved = await tx.signup.updateMany({
    where: { personId, status: "PLANNED", shift: { startsAt: { gt: input.now ?? new Date() }, seasonId }, subteamId: { notIn: wanted } },
    data: { subteamId: primary },
  });
  return moved.count;
}
