import "server-only";
import { prisma } from "@/lib/db";
import { seasonSignupProgress } from "@/lib/rules/season-signups";
import { COUNTING_STATUSES } from "@/lib/rules/types";

/**
 * The season's signup progress for planners: counts, and who has not signed up yet with
 * what the People list shows (name, pronouns, picture, type, primary subteam). Names only.
 */
export async function loadSignupProgress(seasonId: string) {
  const [people, signups] = await Promise.all([
    prisma.person.findMany({
      // People waiting for approval are not on the team yet; volunteers never sign up.
      where: { active: true, pending: false, kind: { in: ["MEMBER", "MENTOR"] } },
      orderBy: { displayName: "asc" },
      select: {
        id: true,
        displayName: true,
        pronouns: true,
        kind: true,
        photo: { select: { hash: true } },
        memberships: { where: { isPrimary: true, subteam: { seasonId } }, select: { subteam: { select: { name: true } } } },
      },
    }),
    prisma.signup.findMany({
      where: { shift: { seasonId }, status: { in: [...COUNTING_STATUSES] } },
      distinct: ["personId"],
      select: { personId: true, status: true, person: { select: { active: true } } },
    }),
  ]);
  const progress = seasonSignupProgress(
    people.map((p) => ({ personId: p.id, kind: p.kind, active: true })),
    signups.map((s) => ({ personId: s.personId, status: s.status, personActive: s.person.active })),
  );
  const byId = new Map(people.map((p) => [p.id, p]));
  return { ...progress, notSignedUp: progress.notSignedUp.map((id) => byId.get(id)!) };
}
