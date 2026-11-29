import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { prisma } from "@/lib/db";
import { setSlackSender } from "@/lib/slack/send";
import { runReminders } from "./run";

describe("reminder runner", () => {
  const posted: { webhook: string; text: string }[] = [];
  afterAll(async () => {
    setSlackSender(null);
    await prisma.subteam.updateMany({ where: { name: "Fabrication" }, data: { slackWebhookUrl: null } });
    await prisma.sentReminder.deleteMany({ where: { key: { contains: "2027-01-30" } } });
    await prisma.appSettings.deleteMany();
    await prisma.$disconnect();
  });

  it("sends the evening-before reminder once, even when run twice or at the same time", async () => {
    setSlackSender(async (webhook, text) => {
      posted.push({ webhook, text });
    });
    await prisma.subteam.updateMany({ where: { name: "Fabrication" }, data: { slackWebhookUrl: "https://hooks.slack.com/services/T/FAB/test" } });
    await prisma.sentReminder.deleteMany({ where: { key: { contains: "2027-01-30" } } });

    const friday6pm = new Date("2027-01-30T01:05:00Z"); // Fri Jan 29, 6:05 pm MST
    const [a, b] = await Promise.all([runReminders(friday6pm), runReminders(friday6pm)]);
    expect(a + b).toBe(1);
    expect(await runReminders(friday6pm)).toBe(0);
    expect(posted).toHaveLength(1);
    expect(posted[0].webhook).toContain("FAB");
    expect(posted[0].text).toContain("Tomorrow, Sat, Jan 30, 2027, Fabrication:");

    // If Slack is unreachable the reminder is not lost: it goes out at the next check.
    await prisma.sentReminder.deleteMany({ where: { key: { contains: "2027-01-30" } } });
    posted.length = 0;
    setSlackSender(async () => {
      throw new Error("Slack is down");
    });
    expect(await runReminders(friday6pm)).toBe(0);
    expect(await prisma.sentReminder.count({ where: { key: { contains: "2027-01-30" } } })).toBe(0);
    setSlackSender(async (webhook, text) => {
      posted.push({ webhook, text });
    });
    expect(await runReminders(friday6pm)).toBe(1);
    expect(posted).toHaveLength(1);

    // Before 6 pm nothing is due.
    expect(await runReminders(new Date("2027-01-30T00:30:00Z"))).toBe(0);
  });

  it("sends nothing while an admin has turned reminders off", async () => {
    setSlackSender(async (webhook, text) => {
      posted.push({ webhook, text });
    });
    await prisma.subteam.updateMany({ where: { name: "Fabrication" }, data: { slackWebhookUrl: "https://hooks.slack.com/services/T/FAB/test" } });
    await prisma.sentReminder.deleteMany({ where: { key: { contains: "2027-01-30" } } });
    posted.length = 0;
    const friday6pm = new Date("2027-01-30T01:05:00Z");

    await prisma.appSettings.upsert({ where: { id: 1 }, update: { remindersEnabled: false }, create: { id: 1, remindersEnabled: false } });
    expect(await runReminders(friday6pm)).toBe(0);
    expect(posted).toHaveLength(0);

    await prisma.appSettings.update({ where: { id: 1 }, data: { remindersEnabled: true } });
    expect(await runReminders(friday6pm)).toBe(1);
  });
});
