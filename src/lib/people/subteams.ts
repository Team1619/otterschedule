import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { keepSignupsOnSubteams } from "@/lib/signups/subteams";

/**
 * Sets a person's own subteams in the active season: memberships not chosen are removed (a
 * lead role stays only on a kept subteam), the rest are created or updated, roster imports
 * leave them alone from now on, and upcoming signups lose the subteams they left (one left with
 * none moves to the primary subteam). Returns how many signups changed. Call inside a transaction.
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
  const r = await keepSignupsOnSubteams(tx, { personId, seasonId, keep: wanted, fallback: primary, dropNote: "Left the subteam", now: input.now });
  return r.moved;
}
