"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/action-form";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { getActiveSeason } from "@/lib/season";
import { requirePlanner } from "@/lib/session";
import { isAllowedWebhook, sendSlack } from "@/lib/slack/send";
import { targetErrors, targetsOf } from "@/lib/rules/targets";


async function load(form: FormData) {
  const season = await getActiveSeason();
  if (!season) return null;
  return prisma.subteam.findFirst({ where: { id: String(form.get("id") ?? ""), seasonId: season.id } });
}

/** Slack channel and webhook (write-only: blank keeps it). */
export async function updateSubteam(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requirePlanner();
  const subteam = await load(form);
  if (!subteam) return { ok: false, message: "That subteam no longer exists." };
  const channel = String(form.get("slackChannel") ?? "").trim().replace(/^#/, "").slice(0, 80);
  const webhook = String(form.get("slackWebhookUrl") ?? "").trim();
  const clear = form.get("clearWebhook") === "on";
  if (webhook && !isAllowedWebhook(webhook)) {
    return { ok: false, message: "That is not a Slack incoming webhook URL (https://hooks.slack.com/services/…)." };
  }
  const data = {
    slackChannel: channel || null,
    ...(clear ? { slackWebhookUrl: null } : webhook ? { slackWebhookUrl: webhook } : {}),
  };
  await prisma.$transaction(async (tx) => {
    await tx.subteam.update({ where: { id: subteam.id }, data });
    // The webhook is a secret: the audit row records only whether it was set.
    const mask = (v: string | null | undefined) => (v ? "set" : "not set");
    await audit(tx, {
      actorId: viewer.id,
      entityType: "Subteam",
      entityId: subteam.id,
      action: "update",
      before: { slackChannel: subteam.slackChannel, webhook: mask(subteam.slackWebhookUrl) },
      after: {
        slackChannel: data.slackChannel,
        webhook: mask("slackWebhookUrl" in data ? data.slackWebhookUrl : subteam.slackWebhookUrl),
      },
    });
  });
  revalidatePath("/", "layout");
  return { ok: true, message: "Saved." };
}

/**
 * Member targets per shift: minimum, goal, optimal and cap. Only the core
 * subteams have them, so a subteam without targets cannot be given any here.
 */
export async function updateMemberTargets(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requirePlanner();
  const subteam = await load(form);
  if (!subteam) return { ok: false, message: "That subteam no longer exists." };
  const before = targetsOf(subteam);
  if (!before) return { ok: false, message: "This subteam has no member targets." };
  const num = (k: string) => {
    const raw = String(form.get(k) ?? "").trim();
    return raw === "" ? NaN : Number(raw);
  };
  const t = { min: num("memberMin"), goal: num("memberGoal"), optimal: num("memberOptimal"), cap: num("memberCap") };
  const errors = targetErrors(t);
  if (errors.length) return { ok: false, errors };
  await prisma.$transaction(async (tx) => {
    await tx.subteam.update({
      where: { id: subteam.id },
      data: { memberMin: t.min, memberGoal: t.goal, memberOptimal: t.optimal, memberCap: t.cap },
    });
    await audit(tx, { actorId: viewer.id, entityType: "Subteam", entityId: subteam.id, action: "member-targets", before, after: t });
  });
  revalidatePath("/", "layout");
  return { ok: true, message: "Saved." };
}

export async function testSubteamWebhook(_prev: ActionState, form: FormData): Promise<ActionState> {
  await requirePlanner();
  const subteam = await load(form);
  if (!subteam?.slackWebhookUrl) return { ok: false, message: "No webhook is set for this subteam." };
  const [result] = await sendSlack([
    { webhook: subteam.slackWebhookUrl, text: `Test message from OtterSchedule for ${subteam.name}. Late-drop alerts and reminders will appear here.` },
  ]);
  if (result !== "sent") {
    return { ok: false, message: "Slack did not accept the message. Check the webhook URL, then save it again." };
  }
  return { ok: true, message: "Sent. It should be in the channel now." };
}
