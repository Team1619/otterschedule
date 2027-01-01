"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/action-form";
import { loadAppSettings } from "@/lib/app-settings";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";

/** Whether members and mentors can still use Repeat weekly for themselves after the signup deadline. */
export async function setRepeatAfterDeadline(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const repeatAfterDeadline = form.get("repeatAfterDeadline") === "on";
  const current = await loadAppSettings();
  await prisma.$transaction(async (tx) => {
    await tx.appSettings.upsert({
      where: { id: 1 },
      update: { repeatAfterDeadline },
      // The first save keeps the server's settings that live on the same row.
      create: { id: 1, repeatAfterDeadline, plannersWebhook: current.plannersWebhook, remindersEnabled: current.remindersEnabled },
    });
    await audit(tx, {
      actorId: viewer.id,
      entityType: "AppSettings",
      entityId: "1",
      action: "repeat-after-deadline",
      before: { repeatAfterDeadline: current.repeatAfterDeadline },
      after: { repeatAfterDeadline },
    });
  });
  revalidatePath("/", "layout");
  return {
    ok: true,
    message: repeatAfterDeadline ? "Repeat weekly stays open after the signup deadline." : "Repeat weekly closes at the signup deadline.",
  };
}
