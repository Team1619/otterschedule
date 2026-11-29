"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/action-form";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { requirePlanner } from "@/lib/session";
import { getTeam } from "@/lib/team";
import { validateTeam } from "@/lib/team-config";

/** Saves the team's name, number and brand color (one row, id 1). Planners only. */
export async function updateTeam(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requirePlanner();
  const r = validateTeam({ teamNumber: form.get("teamNumber"), teamName: form.get("teamName"), brandColor: form.get("brandColor") });
  if (!r.ok) return { ok: false, errors: r.errors };

  const before = await getTeam();
  await prisma.$transaction(async (tx) => {
    const after = await tx.teamSettings.upsert({ where: { id: 1 }, update: r.data, create: { id: 1, ...r.data } });
    await audit(tx, { actorId: viewer.id, entityType: "TeamSettings", entityId: "1", action: "update", before, after });
  });
  revalidatePath("/", "layout");
  return { ok: true, message: "Team settings saved." };
}
