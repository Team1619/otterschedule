import "server-only";
import { prisma } from "@/lib/db";
import type { WeekPerson } from "@/components/person-week";

/** A roster person with their memberships in the given season, for the week schedule. */
export async function loadWeekPerson(personId: string, seasonId: string): Promise<(WeekPerson & { active: boolean; email: string }) | null> {
  return prisma.person.findUnique({
    where: { id: personId },
    select: {
      id: true,
      displayName: true,
      email: true,
      kind: true,
      active: true,
      memberships: {
        where: { subteam: { seasonId } },
        orderBy: [{ isPrimary: "desc" }, { subteam: { name: "asc" } }],
        select: { isPrimary: true, role: true, subteam: { select: { id: true, name: true } } },
      },
    },
  });
}
