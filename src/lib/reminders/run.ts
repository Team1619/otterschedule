import "server-only";
import { loadAppSettings } from "@/lib/app-settings";
import { prisma } from "@/lib/db";
import { formatDateOnly, zonedDate } from "@/lib/dates";
import { appUrl, sendSlack } from "@/lib/slack/send";
import { dueReminders } from "./plan";
import { EXTRA_SUBTEAMS, subteamIdsOf } from "@/lib/signups/subteams";

/**
 * Sends the reminders that are due and not yet sent. A reminder's key is claimed in the
 * database before it is sent, so two runs (a restart, a second server) never both send it.
 * If the post fails the claim is released, so it is retried at the next check.
 */
export async function runReminders(now: Date = new Date()): Promise<number> {
  if (!(await loadAppSettings()).remindersEnabled) return 0;
  const season = await prisma.season.findFirst({ where: { isActive: true } });
  if (!season) return 0;
  const subteams = await prisma.subteam.findMany({
    where: { seasonId: season.id, archivedAt: null, slackWebhookUrl: { not: null } },
    select: {
      id: true,
      name: true,
      slackWebhookUrl: true,
      memberships: { where: { isPrimary: true, person: { active: true, pending: false, kind: { in: ["MEMBER", "MENTOR"] } } }, select: { personId: true } },
    },
  });
  if (subteams.length === 0) return 0;
  const today = zonedDate(now, season.timeZone);
  const timeNow = new Intl.DateTimeFormat("en-GB", { timeZone: season.timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
  const shifts = await prisma.shift.findMany({
    where: { seasonId: season.id, status: "OPEN", startsAt: { gt: now } },
    select: { id: true, localDate: true, name: true, startLocal: true },
  });
  const signups = await prisma.signup.findMany({
    where: { status: "PLANNED", person: { active: true }, shift: { seasonId: season.id } },
    select: { personId: true, shiftId: true, subteamId: true, ...EXTRA_SUBTEAMS, person: { select: { kind: true } } },
  });
  const due = dueReminders({
    today,
    timeNow,
    signupDeadline: zonedDate(season.signupDeadline, season.timeZone),
    sendAt: season.reminderTime,
    deadlineDaysBefore: season.deadlineReminderDays,
    appUrl: appUrl(),
    subteams: subteams.map((t) => ({ id: t.id, name: t.name, webhook: t.slackWebhookUrl!, members: t.memberships.map((m) => m.personId) })),
    shifts: shifts.map((s) => ({ ...s, localDate: formatDateOnly(s.localDate) })),
    // A signup for two subteams is in each subteam's reminder.
    signups: signups.flatMap((s) => subteamIdsOf(s).map((subteamId) => ({ personId: s.personId, shiftId: s.shiftId, subteamId, kind: s.person.kind }))),
  });
  let sent = 0;
  for (const r of due) {
    const claimed = await prisma.$executeRaw`INSERT INTO "SentReminder" ("key", "sentAt") VALUES (${r.key}, now()) ON CONFLICT DO NOTHING`;
    if (claimed !== 1) continue;
    const [result] = await sendSlack([{ webhook: r.webhook, text: r.text }]);
    if (result === "failed") {
      // Slack was unreachable: give the claim back so the next check (10 minutes) tries again,
      // until the reminder's evening is over.
      await prisma.sentReminder.deleteMany({ where: { key: r.key } });
      continue;
    }
    sent++;
  }
  return sent;
}

let started = false;
/**
 * Checks every 10 minutes while the server runs. REMINDERS=off on the server stops the loop;
 * admins can also turn reminders off in the app (checked on each run).
 */
export function startReminderLoop() {
  if (started || process.env.REMINDERS === "off") return;
  started = true;
  const tick = () => runReminders().catch((e) => console.warn("Reminders:", e instanceof Error ? e.message : e));
  setTimeout(tick, 60_000);
  setInterval(tick, 10 * 60_000).unref?.();
}
