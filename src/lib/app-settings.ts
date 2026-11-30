import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/db";

/**
 * Settings admins manage in the app (Admin -> Notifications). Until an admin saves them, the
 * environment's values apply: SLACK_WEBHOOK_PLANNERS, and REMINDERS=off.
 */
export interface AppSettings {
  plannersWebhook: string | null;
  remindersEnabled: boolean;
  /** Whether REMINDERS=off on the server forces reminders off, whatever is saved. */
  remindersForcedOff: boolean;
  /** Team-email sign-ins get straight in, without waiting for a planner. */
  openJoining: boolean;
}

const envWebhook = () => process.env.SLACK_WEBHOOK_PLANNERS?.trim() || null;
const forcedOff = () => process.env.REMINDERS === "off";

/** Uncached: for the reminder loop and anything outside a request. */
export async function loadAppSettings(): Promise<AppSettings> {
  const row = await prisma.appSettings.findUnique({ where: { id: 1 } });
  return {
    plannersWebhook: row ? row.plannersWebhook : envWebhook(),
    remindersEnabled: !forcedOff() && (row?.remindersEnabled ?? true),
    remindersForcedOff: forcedOff(),
    openJoining: row?.openJoining ?? false,
  };
}

export const getAppSettings = cache(loadAppSettings);

/** The planners' Slack webhook: the saved one, else SLACK_WEBHOOK_PLANNERS, else none. */
export async function plannersWebhook(): Promise<string | null> {
  return (await getAppSettings()).plannersWebhook;
}
