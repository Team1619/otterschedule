import "server-only";
import { prisma } from "@/lib/db";

/** skill -> active person ids holding it, for the season. */
export async function skillHolders(seasonId: string): Promise<Map<string, Set<string>>> {
  const grants = await prisma.qualificationGrant.findMany({
    where: { seasonId, person: { active: true } },
    select: { qualification: true, personId: true },
  });
  const map = new Map<string, Set<string>>();
  for (const g of grants) map.set(g.qualification, (map.get(g.qualification) ?? new Set()).add(g.personId));
  return map;
}
