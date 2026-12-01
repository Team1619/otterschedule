"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/action-form";
import { prisma } from "@/lib/db";
import { isPushEndpoint } from "@/lib/push/endpoint";
import { deliver } from "@/lib/push/send";
import { topicsFor } from "@/lib/push/topics";
import { requireViewer } from "@/lib/session";

/** Saves this device's push subscription for the signed-in person (Settings → Notifications). */
export async function subscribePush(sub: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }): Promise<{ ok: boolean; message?: string }> {
  const viewer = await requireViewer();
  if (!topicsFor(viewer).length) return { ok: false, message: "There are no notifications for you yet." };
  const endpoint = String(sub.endpoint ?? "");
  const p256dh = String(sub.keys?.p256dh ?? "");
  const auth = String(sub.keys?.auth ?? "");
  if (!isPushEndpoint(endpoint) || !/^[\w-]{20,200}$/.test(p256dh) || !/^[\w-]{8,100}$/.test(auth)) {
    return { ok: false, message: "This browser's push service is not supported." };
  }
  // A browser someone else used before moves to whoever turned notifications on last.
  await prisma.pushSubscription.upsert({
    where: { endpoint },
    update: { personId: viewer.id, p256dh, auth },
    create: { personId: viewer.id, endpoint, p256dh, auth },
  });
  revalidatePath("/settings");
  return { ok: true };
}

export async function unsubscribePush(endpoint: string): Promise<void> {
  const viewer = await requireViewer();
  await prisma.pushSubscription.deleteMany({ where: { endpoint: String(endpoint), personId: viewer.id } });
  revalidatePath("/settings");
}

export async function turnOffPushEverywhere(): Promise<ActionState> {
  const viewer = await requireViewer();
  const { count } = await prisma.pushSubscription.deleteMany({ where: { personId: viewer.id } });
  revalidatePath("/settings");
  return { ok: true, message: `Turned off on ${count} ${count === 1 ? "device" : "devices"}.` };
}

export async function sendTestPush(): Promise<{ ok: boolean; message: string }> {
  const viewer = await requireViewer();
  const subs = await prisma.pushSubscription.findMany({ where: { personId: viewer.id } });
  const sent = await deliver(subs, { title: "Notifications are on", body: "This is how OtterSchedule will let you know.", url: "/settings", tag: "test" });
  return sent
    ? { ok: true, message: `Sent to ${sent} ${sent === 1 ? "device" : "devices"}.` }
    : { ok: false, message: "Not sent: no device took it. Turn notifications off and on again here." };
}

/** Which topics the person gets; the rest go to pushOff. */
export async function savePushTopics(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requireViewer();
  const mine = topicsFor(viewer).map((t) => t.topic);
  const on = new Set(form.getAll("topic").map(String));
  const me = await prisma.person.findUniqueOrThrow({ where: { id: viewer.id }, select: { pushOff: true } });
  // Topics this person cannot get right now keep their setting, for when they can.
  const pushOff = [...me.pushOff.filter((t) => !mine.includes(t)), ...mine.filter((t) => !on.has(t))];
  await prisma.person.update({ where: { id: viewer.id }, data: { pushOff } });
  return { ok: true, message: "Saved." };
}
