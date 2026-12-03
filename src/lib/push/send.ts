import "server-only";
import webpush from "web-push";
import type { PushTopic } from "@/generated/prisma/enums";
import { adminEmailsFromEnv } from "@/lib/admin-config";
import { loadAppSettings } from "@/lib/app-settings";
import { getBrand } from "@/lib/brand/assets";
import { prisma } from "@/lib/db";
import { open, seal } from "@/lib/sign-in/secret-box";
import { appUrl } from "@/lib/slack/send";
import type { PushMessage } from "./messages";

/**
 * Web Push: notifications to the browsers and phones where people turned them on (Settings).
 * Sent only after the change is saved, like Slack; a failure is logged and never undoes or
 * blocks the change. A device the push service reports gone is forgotten.
 */

const secret = () => process.env.BETTER_AUTH_SECRET ?? "";

/**
 * The server's VAPID key pair, made on first use and kept in AppSettings with the private key
 * sealed. When it cannot be unsealed (BETTER_AUTH_SECRET changed), a new pair is made and the
 * old devices are forgotten: their subscriptions belong to the old key.
 */
export async function vapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('vapid-keys'))`;
    const row = await tx.appSettings.findUnique({ where: { id: 1 }, select: { vapidPublicKey: true, vapidPrivateKey: true } });
    const privateKey = row?.vapidPrivateKey ? open(row.vapidPrivateKey, secret()) : null;
    if (row?.vapidPublicKey && privateKey) return { publicKey: row.vapidPublicKey, privateKey };
    if (row?.vapidPublicKey) {
      console.warn("Push: the VAPID key could not be read (BETTER_AUTH_SECRET changed?); made a new one. Devices must turn notifications on again.");
      await tx.pushSubscription.deleteMany({});
    }
    const keys = webpush.generateVAPIDKeys();
    const sealed = { vapidPublicKey: keys.publicKey, vapidPrivateKey: seal(keys.privateKey, secret()) };
    // Creating the row would end the environment's fallbacks, so it starts with their values.
    const s = await loadAppSettings();
    await tx.appSettings.upsert({
      where: { id: 1 },
      update: sealed,
      // REMINDERS=off forces reminders off without saving that; the saved default stays on.
      create: { id: 1, plannersWebhook: s.plannersWebhook, remindersEnabled: s.remindersForcedOff || s.remindersEnabled, ...sealed },
    });
    return keys;
  });
}

export interface Subscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

type Sender = (sub: Subscription, payload: string, keys: { publicKey: string; privateKey: string }, urgency: "normal" | "high") => Promise<void>;

/** A push service's "this subscription is gone" (expired, or turned off on the device). */
export class GoneError extends Error {}

/** A push service turned the message down, with its HTTP status and what it said. */
export class RefusedError extends Error {
  constructor(
    readonly status: number,
    readonly answer: string,
  ) {
    super(`the push service answered ${status}${answer ? `: ${answer}` : ""}`);
  }
}

const httpSender: Sender = async (sub, payload, keys, urgency) => {
  // The push service may contact this address about problems; it must be https or mailto.
  const url = appUrl();
  const subject = url.startsWith("https://") ? url : "mailto:push@otterschedule.invalid";
  try {
    await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, {
      vapidDetails: { subject, publicKey: keys.publicKey, privateKey: keys.privateKey },
      TTL: 24 * 3600,
      urgency,
      timeout: 5000,
    });
  } catch (e) {
    const { statusCode: status, body } = e as { statusCode?: number; body?: unknown };
    if (status === 404 || status === 410) throw new GoneError(String(status));
    // web-push's own message says only "Received unexpected response code"; the push
    // service's status and answer say why.
    if (status) throw new RefusedError(status, String(body ?? "").trim().slice(0, 300));
    throw e;
  }
};

let sender: Sender = httpSender;
/** Tests replace the sender to see what would be pushed. */
export function setPushSender(s: Sender | null) {
  sender = s ?? httpSender;
}

export type Recipients = { planners: true; except?: string } | { personIds: string[]; except?: string };

/** The people a push goes to: active, let in, and not having turned the topic off. */
async function recipients(topic: PushTopic, to: Recipients): Promise<string[]> {
  const who =
    "planners" in to
      ? { OR: [{ isPlanner: true, kind: "MENTOR" as const }, { isAdmin: true }, { email: { in: [...adminEmailsFromEnv()] } }] }
      : { id: { in: to.personIds } };
  const people = await prisma.person.findMany({
    where: { ...who, active: true, pending: false, NOT: { pushOff: { has: topic } } },
    select: { id: true },
  });
  return people.map((p) => p.id).filter((id) => id !== to.except);
}

/** Pushes a message to every device of everyone it is for. Never throws. Returns how many devices got it. */
export async function sendPush(topic: PushTopic, to: Recipients, message: PushMessage): Promise<number> {
  try {
    const ids = await recipients(topic, to);
    if (!ids.length) return 0;
    return await deliver(await prisma.pushSubscription.findMany({ where: { personId: { in: ids } } }), message, topic === "MENTOR_SHORT" ? "high" : "normal");
  } catch (e) {
    console.warn("Push: not sent:", e instanceof Error ? e.message : e);
    return 0;
  }
}

/** What happened to each device a push went to. */
export interface Delivery {
  endpoint: string;
  result: "sent" | "gone" | "failed";
  /** For "failed": the push service's HTTP status, when it answered. */
  status?: number;
}

/** Pushes to the given devices; forgets those that are gone. Returns how many got it. */
export async function deliver(subs: (Subscription & { id: string })[], message: PushMessage, urgency: "normal" | "high" = "normal"): Promise<number> {
  return (await deliverEach(subs, message, urgency)).filter((d) => d.result === "sent").length;
}

/** Pushes to the given devices and says how each one went; forgets those that are gone. */
export async function deliverEach(subs: (Subscription & { id: string })[], message: PushMessage, urgency: "normal" | "high" = "normal"): Promise<Delivery[]> {
  if (!subs.length) return [];
  const [keys, brand] = await Promise.all([vapidKeys(), getBrand()]);
  const payload = JSON.stringify({ ...message, icon: brand.icon });
  return Promise.all(
    subs.map(async (s): Promise<Delivery> => {
      try {
        await sender(s, payload, keys, urgency);
        await prisma.pushSubscription.update({ where: { id: s.id }, data: { lastSentAt: new Date() } });
        return { endpoint: s.endpoint, result: "sent" };
      } catch (e) {
        if (e instanceof GoneError) {
          await prisma.pushSubscription.deleteMany({ where: { id: s.id } });
          return { endpoint: s.endpoint, result: "gone" };
        }
        // The service's host says which one (Google, Mozilla, Apple, Microsoft); the rest of
        // the address identifies the device, so it stays out of the log.
        console.warn(`Push: delivery to ${new URL(s.endpoint).hostname} failed:`, e instanceof Error ? e.message : e);
        return { endpoint: s.endpoint, result: "failed", status: e instanceof RefusedError ? e.status : undefined };
      }
    }),
  );
}
