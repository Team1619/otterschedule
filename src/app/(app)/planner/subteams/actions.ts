"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/action-form";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { getActiveSeason } from "@/lib/season";
import { requirePlanner } from "@/lib/session";
import { isAllowedWebhook, sendSlack } from "@/lib/slack/send";
import { targetErrors, targetsOf } from "@/lib/rules/targets";
import { archiveSubteam as archive, cleanSubteamName } from "@/lib/subteams/manage";
import { underSubteam } from "@/lib/signups/subteams";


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
 * Member targets per shift: minimum, goal, optimal and cap. Setting them on a subteam
 * without any makes it a core subteam (Coverage colors, Member gaps, the cap warning).
 */
export async function updateMemberTargets(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requirePlanner();
  const subteam = await load(form);
  if (!subteam) return { ok: false, message: "That subteam no longer exists." };
  const before = targetsOf(subteam);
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

/** Removes a subteam's member targets: it stops being a core subteam. */
export async function clearMemberTargets(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requirePlanner();
  const subteam = await load(form);
  if (!subteam) return { ok: false, message: "That subteam no longer exists." };
  await prisma.$transaction(async (tx) => {
    await tx.subteam.update({ where: { id: subteam.id }, data: { memberMin: null, memberGoal: null, memberOptimal: null, memberCap: null } });
    await audit(tx, { actorId: viewer.id, entityType: "Subteam", entityId: subteam.id, action: "member-targets-clear", before: targetsOf(subteam) });
  });
  revalidatePath("/", "layout");
  return { ok: true, message: "Targets removed." };
}

const taken = (e: unknown) => typeof e === "object" && e !== null && "code" in e && (e as { code?: string }).code === "P2002";

export async function addSubteam(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requirePlanner();
  const season = await getActiveSeason();
  if (!season) return { ok: false, message: "There is no active season." };
  const name = cleanSubteamName(form.get("name"));
  if (!name.ok) return { ok: false, message: name.message };
  try {
    await prisma.$transaction(async (tx) => {
      const created = await tx.subteam.create({ data: { seasonId: season.id, name: name.name } });
      await audit(tx, { actorId: viewer.id, entityType: "Subteam", entityId: created.id, action: "create", after: { name: name.name } });
    });
  } catch (e) {
    if (taken(e)) return { ok: false, message: `There is already a subteam called ${name.name} (it may be archived).` };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: true, message: `${name.name} added.` };
}

export async function renameSubteam(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requirePlanner();
  const subteam = await load(form);
  if (!subteam) return { ok: false, message: "That subteam no longer exists." };
  const name = cleanSubteamName(form.get("name"));
  if (!name.ok) return { ok: false, message: name.message };
  if (name.name === subteam.name) return { ok: true };
  try {
    await prisma.$transaction(async (tx) => {
      await tx.subteam.update({ where: { id: subteam.id }, data: { name: name.name } });
      await audit(tx, { actorId: viewer.id, entityType: "Subteam", entityId: subteam.id, action: "rename", before: { name: subteam.name }, after: { name: name.name } });
    });
  } catch (e) {
    if (taken(e)) return { ok: false, message: `There is already a subteam called ${name.name}.` };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Renamed. The roster CSV must use the new name." };
}

export async function archiveSubteamAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requirePlanner();
  const subteam = await load(form);
  if (!subteam || subteam.archivedAt) return { ok: false, message: "That subteam no longer exists." };
  const r = await prisma.$transaction(async (tx) => {
    const result = await archive(tx, subteam.id);
    await audit(tx, { actorId: viewer.id, entityType: "Subteam", entityId: subteam.id, action: "archive", after: { ...result } });
    return result;
  });
  revalidatePath("/", "layout");
  const parts = [`${r.members} ${r.members === 1 ? "person" : "people"} left it`];
  if (r.moved) parts.push(`${r.moved} upcoming ${r.moved === 1 ? "signup" : "signups"} moved to primary subteams`);
  if (r.dropped) parts.push(`${r.dropped} dropped`);
  return { ok: true, message: `${subteam.name} archived: ${parts.join(", ")}.` };
}

export async function restoreSubteam(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requirePlanner();
  const subteam = await load(form);
  if (!subteam?.archivedAt) return { ok: false, message: "That subteam is not archived." };
  await prisma.$transaction(async (tx) => {
    await tx.subteam.update({ where: { id: subteam.id }, data: { archivedAt: null } });
    await audit(tx, { actorId: viewer.id, entityType: "Subteam", entityId: subteam.id, action: "restore" });
  });
  revalidatePath("/", "layout");
  return { ok: true, message: `${subteam.name} restored. Add people back through the roster or their Settings.` };
}

/** Deletes a subteam that was never used: nobody on it and no signup under it, ever. */
export async function deleteSubteam(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requirePlanner();
  const subteam = await load(form);
  if (!subteam) return { ok: false, message: "That subteam no longer exists." };
  const [members, signups] = await Promise.all([
    prisma.subteamMembership.count({ where: { subteamId: subteam.id } }),
    prisma.signup.count({ where: underSubteam(subteam.id) }),
  ]);
  if (members || signups) return { ok: false, message: "This subteam has been used. Archive it instead." };
  await prisma.$transaction(async (tx) => {
    await tx.subteam.delete({ where: { id: subteam.id } });
    await audit(tx, { actorId: viewer.id, entityType: "Subteam", entityId: subteam.id, action: "delete", before: { name: subteam.name } });
  });
  revalidatePath("/", "layout");
  return { ok: true, message: `${subteam.name} deleted.` };
}
