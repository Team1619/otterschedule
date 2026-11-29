"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/action-form";
import { loadAppSettings } from "@/lib/app-settings";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { isAllowedWebhook, sendSlack } from "@/lib/slack/send";

/** The planners' Slack webhook (write-only: blank keeps it) and the reminders switch. */
export async function updateNotifications(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requireAdmin();
  const webhook = String(form.get("plannersWebhook") ?? "").trim();
  const clear = form.get("clearWebhook") === "on";
  if (webhook && !isAllowedWebhook(webhook)) {
    return { ok: false, message: "That is not a Slack incoming webhook URL (https://hooks.slack.com/services/…)." };
  }
  const before = await loadAppSettings();
  // The first save copies the server's webhook in, so saving the switch never loses it.
  const plannersWebhook = clear ? null : webhook || before.plannersWebhook;
  const remindersEnabled = form.get("remindersEnabled") === "on";
  await prisma.$transaction(async (tx) => {
    await tx.appSettings.upsert({
      where: { id: 1 },
      update: { plannersWebhook, remindersEnabled },
      create: { id: 1, plannersWebhook, remindersEnabled },
    });
    // The webhook is a secret: the audit row records only whether it was set.
    const mask = (v: string | null) => (v ? "set" : "not set");
    await audit(tx, {
      actorId: viewer.id,
      entityType: "AppSettings",
      entityId: "1",
      action: "update",
      before: { plannersWebhook: mask(before.plannersWebhook), remindersEnabled: before.remindersEnabled },
      after: { plannersWebhook: mask(plannersWebhook), remindersEnabled },
    });
  });
  revalidatePath("/admin", "layout");
  revalidatePath("/planner/subteams");
  return { ok: true, message: "Notification settings saved." };
}

export async function testPlannersWebhook(): Promise<ActionState> {
  await requireAdmin();
  const { plannersWebhook } = await loadAppSettings();
  if (!plannersWebhook) return { ok: false, message: "No planners' webhook is set." };
  const [r] = await sendSlack([
    { webhook: plannersWebhook, text: "Test message from OtterSchedule. Mentor alerts for planners will appear here." },
  ]);
  return r === "sent" ? { ok: true, message: "Test message sent." } : { ok: false, message: "Slack did not accept the message. Check the webhook." };
}
