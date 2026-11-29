import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { isPlanner, type Viewer } from "@/lib/permissions";

/**
 * The signed-in roster member, or null. Checked on every request: a signed-in account whose
 * Person is missing or inactive gets no access.
 */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const person = await prisma.person.findUnique({
    where: { userId: session.user.id },
    select: {
      id: true,
      displayName: true,
      kind: true,
      isPlanner: true,
      isMealCoordinator: true,
      active: true,
      memberships: {
        where: { subteam: { season: { isActive: true } } },
        select: { role: true, isPrimary: true, subteam: { select: { id: true, name: true } } },
        orderBy: [{ isPrimary: "desc" }, { subteam: { name: "asc" } }],
      },
    },
  });
  if (!person || !person.active) return null;
  const { active: _active, ...viewer } = person;
  return viewer;
});

export async function requireViewer(): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect("/login");
  return viewer;
}

/** Use on pages and actions a viewer may not reach: responds 404 so nothing leaks. */
export async function requireAllowed(check: (v: Viewer) => boolean): Promise<Viewer> {
  const viewer = await requireViewer();
  if (!check(viewer)) notFound();
  return viewer;
}

/** For planner pages and every planner server action. */
export function requirePlanner(): Promise<Viewer> {
  return requireAllowed(isPlanner);
}
