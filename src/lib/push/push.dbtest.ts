/**
 * Push notifications against a real database: who gets them, that devices that are gone are
 * forgotten, the server key, and that a drop's reason never goes out. Fake data only.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { prisma } from "@/lib/db";
import { addSignup, dropSignup } from "@/lib/signups/service";
import { deliverEach, GoneError, RefusedError, sendPush, setPushSender, vapidKeys } from "./send";

const ENDPOINT = "https://fcm.googleapis.com/fcm/send/e2e-push-";
const pushed: { endpoint: string; payload: { title: string; body: string; url: string } }[] = [];
let gone = new Set<string>();
let refused = new Set<string>();

let plannerA: string;
let plannerB: string;
let member: string;

async function subscribe(personId: string, name: string) {
  await prisma.pushSubscription.create({ data: { personId, endpoint: ENDPOINT + name, p256dh: "p".repeat(65), auth: "a".repeat(16) } });
}

beforeAll(async () => {
  process.env.BETTER_AUTH_SECRET ||= "push-dbtest-secret-fake-0123456789";
  const planners = await prisma.person.findMany({ where: { isPlanner: true, active: true, kind: "MENTOR" }, orderBy: { id: "asc" }, take: 2 });
  [plannerA, plannerB] = planners.map((p) => p.id);
  member = (await prisma.person.findFirstOrThrow({ where: { kind: "MEMBER", active: true, isAdmin: false }, orderBy: { id: "asc" } })).id;
  setPushSender(async (sub, payload) => {
    if (gone.has(sub.endpoint)) throw new GoneError("410");
    if (refused.has(sub.endpoint)) throw new RefusedError(403, "the key in the authorization header does not correspond to the sender ID used to subscribe this user.");
    pushed.push({ endpoint: sub.endpoint, payload: JSON.parse(payload) });
  });
});
beforeEach(async () => {
  pushed.length = 0;
  gone = new Set();
  refused = new Set();
  await prisma.pushSubscription.deleteMany({ where: { endpoint: { startsWith: ENDPOINT } } });
});
afterAll(async () => {
  setPushSender(null);
  await prisma.pushSubscription.deleteMany({ where: { endpoint: { startsWith: ENDPOINT } } });
  await prisma.person.updateMany({ where: { id: { in: [plannerA, plannerB, member] } }, data: { pushOff: [] } });
  await prisma.appSettings.deleteMany();
  await prisma.$disconnect();
});

describe("push notifications", () => {
  it("makes one server key, keeps it, stores the private half sealed, and keeps the environment's Slack fallback", async () => {
    await prisma.appSettings.deleteMany();
    process.env.SLACK_WEBHOOK_PLANNERS = "https://hooks.slack.com/services/T/PLANNERS/push";
    try {
      const [a, b] = await Promise.all([vapidKeys(), vapidKeys()]);
      expect(a).toEqual(b);
      const row = await prisma.appSettings.findUniqueOrThrow({ where: { id: 1 } });
      expect(row.vapidPublicKey).toBe(a.publicKey);
      expect(row.vapidPrivateKey).not.toContain(a.privateKey);
      expect(row.plannersWebhook).toBe("https://hooks.slack.com/services/T/PLANNERS/push");
    } finally {
      delete process.env.SLACK_WEBHOOK_PLANNERS;
    }
  });

  it("goes to planners' devices, not to someone who turned the topic off, not to members", async () => {
    await subscribe(plannerA, "a");
    await subscribe(plannerB, "b");
    await subscribe(member, "m");
    await prisma.person.update({ where: { id: plannerB }, data: { pushOff: ["JOIN_REQUEST"] } });
    const n = await sendPush("JOIN_REQUEST", { planners: true }, { title: "T", body: "B", url: "/planner/requests", tag: "requests" });
    expect(n).toBe(1);
    expect(pushed.map((p) => p.endpoint)).toEqual([ENDPOINT + "a"]);
    expect(pushed[0].payload).toMatchObject({ title: "T", url: "/planner/requests" });
    // The person who caused it is left out.
    pushed.length = 0;
    expect(await sendPush("ROLE_REQUEST", { planners: true, except: plannerA }, { title: "T", body: "B", url: "/", tag: "x" })).toBe(1);
    expect(pushed.map((p) => p.endpoint)).toEqual([ENDPOINT + "b"]);
  });

  it("forgets a device the push service says is gone", async () => {
    await subscribe(plannerA, "gone");
    gone.add(ENDPOINT + "gone");
    expect(await sendPush("JOIN_REQUEST", { planners: true }, { title: "T", body: "B", url: "/", tag: "x" })).toBe(0);
    expect(await prisma.pushSubscription.count({ where: { endpoint: ENDPOINT + "gone" } })).toBe(0);
  });

  it("says how each device went: a refused one is kept, with the push service's status; a gone one is forgotten", async () => {
    await subscribe(plannerA, "ok");
    await subscribe(plannerA, "refused");
    await subscribe(plannerA, "gone");
    refused.add(ENDPOINT + "refused");
    gone.add(ENDPOINT + "gone");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const subs = await prisma.pushSubscription.findMany({ where: { personId: plannerA, endpoint: { startsWith: ENDPOINT } }, orderBy: { endpoint: "asc" } });
      const results = await deliverEach(subs, { title: "T", body: "B", url: "/", tag: "x" });
      expect(results).toEqual([
        { endpoint: ENDPOINT + "gone", result: "gone" },
        { endpoint: ENDPOINT + "ok", result: "sent" },
        { endpoint: ENDPOINT + "refused", result: "failed", status: 403 },
      ]);
      expect((await prisma.pushSubscription.findMany({ where: { endpoint: { startsWith: ENDPOINT } }, orderBy: { endpoint: "asc" } })).map((s) => s.endpoint)).toEqual([
        ENDPOINT + "ok",
        ENDPOINT + "refused",
      ]);
      // The log says which service and what it answered, never the device's address.
      const logged = warn.mock.calls.map((c) => c.join(" ")).join("\n");
      expect(logged).toContain("fcm.googleapis.com");
      expect(logged).toContain("403: the key in the authorization header does not correspond");
      expect(logged).not.toContain("e2e-push-refused");
    } finally {
      warn.mockRestore();
    }
  });

  it("a new server key after BETTER_AUTH_SECRET changes; the old devices are forgotten", async () => {
    const before = await vapidKeys();
    await subscribe(plannerA, "old");
    const saved = process.env.BETTER_AUTH_SECRET;
    process.env.BETTER_AUTH_SECRET = "a-different-secret-for-this-test-only";
    try {
      const after = await vapidKeys();
      expect(after.publicKey).not.toBe(before.publicKey);
      expect(await prisma.pushSubscription.count({ where: { endpoint: ENDPOINT + "old" } })).toBe(0);
    } finally {
      process.env.BETTER_AUTH_SECRET = saved;
      await prisma.appSettings.update({ where: { id: 1 }, data: { vapidPublicKey: null, vapidPrivateKey: null } });
    }
  });

  it("a late mentor drop tells planners the shift is short, and the subteam's leads who dropped, never why", async () => {
    // A February 2027 shift nobody signed up for; the signup deadline is Dec 31, 2026.
    const shift = await prisma.shift.findFirstOrThrow({
      where: { localDate: { gte: new Date("2027-02-15T00:00:00Z") }, status: "OPEN", signups: { none: {} } },
      orderBy: { startsAt: "asc" },
    });
    const min = (await prisma.season.findUniqueOrThrow({ where: { id: shift.seasonId } })).minMentorsPerShift;
    const mentor = await prisma.subteamMembership.findFirstOrThrow({
      where: { isPrimary: true, person: { kind: "MENTOR", isPlanner: false, active: true } },
      orderBy: { personId: "asc" },
    });
    const lead = await prisma.subteamMembership.findFirst({
      where: { subteamId: mentor.subteamId, role: { in: ["LEAD", "ASSISTANT_LEAD", "LEAD_MENTOR"] }, person: { active: true }, personId: { not: mentor.personId } },
    });
    try {
      await subscribe(plannerA, "a");
      if (lead) await subscribe(lead.personId, "lead");
      await addSignup({ id: mentor.personId, asPlanner: false }, { personId: mentor.personId, shiftId: shift.id, subteamIds: [mentor.subteamId] });
      const s = await prisma.signup.findFirstOrThrow({ where: { shiftId: shift.id, personId: mentor.personId } });
      const r = await dropSignup({ id: mentor.personId, asPlanner: false }, { signupId: s.id, reason: "SICK", note: "SECRET flu" }, new Date("2027-01-15T19:00:00Z"));
      expect(r.ok).toBe(true);
      const short = pushed.filter((p) => p.payload.title === "Shift short of mentors");
      expect(short.map((p) => p.endpoint)).toContain(ENDPOINT + "a");
      expect(short[0].payload.body).toContain(`now has 0 mentors (needs ${min})`);
      expect(short[0].payload.url).toBe(`/coverage/shift/${shift.id}`);
      if (lead) expect(pushed.some((p) => p.endpoint === ENDPOINT + "lead" && p.payload.title.startsWith("Drop:"))).toBe(true);
      for (const p of pushed) expect(JSON.stringify(p.payload)).not.toMatch(/SECRET|Sick|SICK/);
    } finally {
      await prisma.signup.deleteMany({ where: { shiftId: shift.id, personId: mentor.personId } });
    }
  });
});
