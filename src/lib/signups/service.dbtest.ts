/**
 * The signup service against a real database: the checks that only matter with real rows,
 * real constraints and real concurrency. Uses the seeded fake roster and cleans up after itself.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { prisma } from "@/lib/db";
import { setSlackSender } from "@/lib/slack/send";
import { addSignup, changeSubteams, dropSignup, markLate, undoSignup, UNDO_SIGNUP_MINUTES } from "./service";

const self = (id: string) => ({ id, asPlanner: false });
const planner = (id: string) => ({ id, asPlanner: true });

interface P {
  id: string;
  subteamId: string;
}
let members: P[]; // same primary subteam
let mentors: P[];
let plannerId: string;
let shiftA: string; // Tue Feb 9, 2027 evening
let shiftB: string; // Thu Feb 11, 2027 evening
let everyone: string[];
// The planners' webhook the Slack tests expect. A saved setting wins over SLACK_WEBHOOK_PLANNERS,
// and using the dev app saves one (opening Settings creates the row, with no webhook), so these
// tests set the saved one and put it back after.
const PLANNERS_HOOK = "https://hooks.slack.com/services/T/PLANNERS/x";
let savedHook: { had: boolean; value: string | null };

async function cleanup() {
  const mine = { personId: { in: everyone } };
  await prisma.signup.deleteMany({ where: mine });
}

beforeAll(async () => {
  const primaries = await prisma.subteamMembership.findMany({
    where: { isPrimary: true, person: { active: true } },
    include: { person: { select: { id: true, kind: true, isPlanner: true } } },
    orderBy: { person: { displayName: "asc" } },
  });
  const memberRows = primaries.filter((m) => m.person.kind === "MEMBER");
  const bySubteam = new Map<string, P[]>();
  for (const m of memberRows) bySubteam.set(m.subteamId, [...(bySubteam.get(m.subteamId) ?? []), { id: m.personId, subteamId: m.subteamId }]);
  members = [...bySubteam.values()].find((list) => list.length >= 3)!.slice(0, 3);
  mentors = primaries.filter((m) => m.person.kind === "MENTOR" && !m.person.isPlanner).slice(0, 12).map((m) => ({ id: m.personId, subteamId: m.subteamId }));
  plannerId = primaries.find((m) => m.person.isPlanner)!.personId;
  const shift = async (date: string) =>
    (await prisma.shift.findFirstOrThrow({ where: { localDate: new Date(`${date}T00:00:00Z`) } })).id;
  shiftA = await shift("2027-02-09");
  shiftB = await shift("2027-02-11");
  everyone = [...members, ...mentors].map((p) => p.id);
  const row = await prisma.appSettings.findUnique({ where: { id: 1 } });
  savedHook = { had: !!row, value: row?.plannersWebhook ?? null };
  await prisma.appSettings.upsert({ where: { id: 1 }, update: { plannersWebhook: PLANNERS_HOOK }, create: { id: 1, plannersWebhook: PLANNERS_HOOK } });
});
beforeEach(cleanup);
afterAll(async () => {
  await cleanup();
  if (savedHook.had) await prisma.appSettings.update({ where: { id: 1 }, data: { plannersWebhook: savedHook.value } });
  else await prisma.appSettings.delete({ where: { id: 1 } });
  await prisma.$disconnect();
});

const signUp = (p: P, shiftId = shiftA) => addSignup(self(p.id), { personId: p.id, shiftId, subteamIds: [p.subteamId] });
const signupOf = (p: P, shiftId = shiftA) => prisma.signup.findUniqueOrThrow({ where: { personId_shiftId: { personId: p.id, shiftId } } });

describe("people edit only their own signups", () => {
  it("refuses every change to someone else's signup, and leaves it untouched", async () => {
    const [a, b] = members;
    expect((await signUp(a)).ok).toBe(true);
    const s = await signupOf(a);
    const asB = self(b.id);

    expect(await addSignup(asB, { personId: a.id, shiftId: shiftB, subteamIds: [a.subteamId] })).toMatchObject({ ok: false });
    expect(await dropSignup(asB, { signupId: s.id, reason: "SICK", note: null })).toMatchObject({ ok: false, message: expect.stringMatching(/own/) });
    expect(await markLate(asB, { signupId: s.id, note: null })).toMatchObject({ ok: false });
    expect(await changeSubteams(asB, { signupId: s.id, subteamIds: [b.subteamId] })).toMatchObject({ ok: false });

    const after = await signupOf(a);
    expect(after).toMatchObject({ status: "PLANNED", reason: null, subteamId: a.subteamId });
    expect(await prisma.signup.count({ where: { personId: a.id } })).toBe(1);
  });

});

describe("many people at once", () => {
  it("twelve mentors signing up for the same shift at the same moment all succeed", async () => {
    const results = await Promise.all(mentors.map((m) => signUp(m)));
    expect(results.filter((r) => !r.ok)).toEqual([]);
    expect(await prisma.signup.count({ where: { shiftId: shiftA, personId: { in: mentors.map((m) => m.id) }, status: "PLANNED" } })).toBe(mentors.length);
  });

  it("a double tap signs up once", async () => {
    const [a] = members;
    const results = await Promise.all([signUp(a), signUp(a), signUp(a)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await prisma.signup.count({ where: { personId: a.id, shiftId: shiftA } })).toBe(1);
  });

});

describe("planner warnings on the two-mentor rule", () => {
  it("a deactivated mentor does not count: dropping the only active mentor warns that none are left", async () => {
    const [m1, m2] = mentors;
    await signUp(m1);
    await signUp(m2);
    await prisma.person.update({ where: { id: m2.id }, data: { active: false } });
    try {
      const r = await dropSignup(planner(plannerId), { signupId: (await signupOf(m1)).id, reason: "CONFLICT", note: null });
      expect(r).toMatchObject({ ok: false });
      expect("warnings" in r && r.warnings).toMatchObject([{ rule: "TWO_MENTORS", message: expect.stringContaining("(0)") }]);
    } finally {
      await prisma.person.update({ where: { id: m2.id }, data: { active: true } });
    }
  });

  it("warns when a planner drops the last mentor from a shift that was already short", async () => {
    const [m] = mentors;
    await signUp(m);
    const r = await dropSignup(planner(plannerId), { signupId: (await signupOf(m)).id, reason: "CONFLICT", note: null });
    expect(r).toMatchObject({ ok: false });
    expect("warnings" in r && r.warnings.map((w) => w.rule)).toEqual(["TWO_MENTORS"]);
    expect((await signupOf(m)).status).toBe("PLANNED"); // nothing saved without confirmation
  });
});

describe("Slack alerts", () => {
  const posted: { webhook: string; text: string }[] = [];
  beforeEach(() => {
    posted.length = 0;
    setSlackSender(async (webhook, text) => {
      posted.push({ webhook, text });
    });
  });
  afterAll(() => {
    setSlackSender(null);
  });

  // The signup deadline is Dec 31, 2026; the test shifts are in February 2027.
  const AFTER_DEADLINE = new Date("2027-01-15T19:00:00Z");
  const withSubteamWebhook = async (subteamId: string, fn: () => Promise<void>) => {
    await prisma.subteam.update({ where: { id: subteamId }, data: { slackWebhookUrl: "https://hooks.slack.com/services/T/SUBTEAM/y" } });
    try {
      await fn();
    } finally {
      await prisma.subteam.update({ where: { id: subteamId }, data: { slackWebhookUrl: null } });
    }
  };

  it("through the deadline, a drop needs no reason and nobody is notified", async () => {
    const [m1, m2] = mentors;
    await signUp(m1);
    await signUp(m2);
    const before = new Date("2026-12-20T19:00:00Z");
    const r = await dropSignup(self(m1.id), { signupId: (await signupOf(m1)).id, reason: null, note: null }, before);
    expect(r.ok).toBe(true);
    expect(await signupOf(m1)).toMatchObject({ status: "DROPPED", reason: null, reasonNote: null });
    expect(posted).toEqual([]); // even though the shift now has one mentor
  });

  it("after the deadline, a drop needs a reason: sick or conflict", async () => {
    const [a] = members;
    await signUp(a);
    const id = (await signupOf(a)).id;
    expect(await dropSignup(self(a.id), { signupId: id, reason: null, note: null }, AFTER_DEADLINE)).toMatchObject({ ok: false, message: expect.stringMatching(/reason/) });
    expect(await dropSignup(self(a.id), { signupId: id, reason: "LATE", note: null }, AFTER_DEADLINE)).toMatchObject({ ok: false });
    expect((await signupOf(a)).status).toBe("PLANNED");
    expect((await dropSignup(self(a.id), { signupId: id, reason: "SICK", note: "x" }, AFTER_DEADLINE)).ok).toBe(true);
    expect(await signupOf(a)).toMatchObject({ status: "DROPPED", reason: "SICK", reasonNote: "x" });
  });

  it("after the deadline, a mentor drop that leaves fewer than two mentors also alerts planners, without the reason", async () => {
    const [m1, m2] = mentors;
    await signUp(m1);
    await signUp(m2);
    await dropSignup(self(m1.id), { signupId: (await signupOf(m1)).id, reason: "SICK", note: "SECRET flu" }, AFTER_DEADLINE);
    const toPlanners = posted.filter((p) => p.text.includes("now has 1 mentor (needs 2)"));
    expect(toPlanners).toHaveLength(1);
    expect(toPlanners[0].webhook).toContain("PLANNERS");
    for (const p of posted) expect(p.text).not.toMatch(/SECRET|Sick|SICK/);
  });

  it("after the deadline, every drop goes to the subteam's channel naming its leads; two-plus mentors left means no planner alert", async () => {
    const [m1, m2, m3] = mentors;
    for (const m of [m1, m2, m3]) await signUp(m);
    await dropSignup(self(m1.id), { signupId: (await signupOf(m1)).id, reason: "SICK", note: null }, AFTER_DEADLINE);
    expect(posted.filter((p) => p.text.includes("needs 2"))).toEqual([]);
    const [a] = members;
    await signUp(a);
    const subteam = await prisma.subteam.findUniqueOrThrow({ where: { id: a.subteamId } });
    posted.length = 0;
    await withSubteamWebhook(a.subteamId, async () => {
      await dropSignup(self(a.id), { signupId: (await signupOf(a)).id, reason: "CONFLICT", note: "SECRET dentist" }, AFTER_DEADLINE);
    });
    expect(posted).toHaveLength(1);
    expect(posted[0].webhook).toContain("SUBTEAM");
    expect(posted[0].text).toContain(`(${subteam.name}) dropped`);
    expect(posted[0].text).toContain("Leads:");
    expect(posted[0].text).not.toMatch(/Late drop|SECRET|Conflict|CONFLICT/);
  });

  it("a drop within 24 hours of the start is marked as a late drop", async () => {
    const [a] = members;
    await signUp(a);
    const shift = await prisma.shift.findUniqueOrThrow({ where: { id: shiftA } });
    await withSubteamWebhook(a.subteamId, async () => {
      const fiveHoursBefore = new Date(shift.startsAt.getTime() - 5 * 3_600_000);
      await dropSignup(self(a.id), { signupId: (await signupOf(a)).id, reason: "CONFLICT", note: null }, fiveHoursBefore);
    });
    expect(posted).toHaveLength(1);
    expect(posted[0].text).toContain("*Late drop:*");
    expect(posted[0].text).toContain("5 hours before it starts. Leads:");
  });

  it("nothing is sent when the change is refused", async () => {
    const [a, b] = members;
    await signUp(a);
    await dropSignup(self(b.id), { signupId: (await signupOf(a)).id, reason: "SICK", note: null }, AFTER_DEADLINE);
    expect(posted).toEqual([]);
  });
});

describe("the subteam member cap", () => {
  // Give the test members' subteam a cap of 2 for these tests, then put back what was there.
  let saved: { memberMin: number | null; memberGoal: number | null; memberOptimal: number | null; memberCap: number | null };
  beforeAll(async () => {
    saved = await prisma.subteam.findUniqueOrThrow({
      where: { id: members[0].subteamId },
      select: { memberMin: true, memberGoal: true, memberOptimal: true, memberCap: true },
    });
    await prisma.subteam.update({ where: { id: members[0].subteamId }, data: { memberMin: 1, memberGoal: 1, memberOptimal: 2, memberCap: 2 } });
  });
  afterAll(async () => {
    await prisma.subteam.update({ where: { id: members[0].subteamId }, data: saved });
  });

  it("the database keeps a subteam's targets all four or none, and in order", async () => {
    const id = members[0].subteamId;
    await expect(prisma.subteam.update({ where: { id }, data: { memberCap: null } })).rejects.toThrow();
    await expect(prisma.subteam.update({ where: { id }, data: { memberMin: 3 } })).rejects.toThrow(); // above the goal of 1
    await expect(prisma.subteam.update({ where: { id }, data: { memberMin: -1 } })).rejects.toThrow();
    expect(await prisma.subteam.findUniqueOrThrow({ where: { id }, select: { memberMin: true, memberCap: true } })).toEqual({ memberMin: 1, memberCap: 2 });
  });

  it("a member at the cap is warned, and saved only on confirming; it never blocks", async () => {
    const [a, b, c] = members;
    expect((await signUp(a)).ok).toBe(true);
    expect((await signUp(b)).ok).toBe(true);
    const r = await signUp(c);
    expect(r).toMatchObject({ ok: false, warnings: [{ rule: "SUBTEAM_CAP", message: expect.stringMatching(/already has 2 members on this shift/) }] });
    expect(await prisma.signup.count({ where: { personId: c.id, shiftId: shiftA } })).toBe(0);
    expect((await addSignup(self(c.id), { personId: c.id, shiftId: shiftA, subteamIds: [c.subteamId], confirmed: true })).ok).toBe(true);
    expect((await signupOf(c)).status).toBe("PLANNED");
  });

  it("counts members only: mentors under the subteam never fill the cap, and a mentor is never warned", async () => {
    const [a, b] = members;
    for (const m of mentors.slice(0, 3)) {
      await prisma.signup.create({ data: { personId: m.id, shiftId: shiftA, subteamId: a.subteamId, createdById: m.id } });
    }
    expect((await signUp(a)).ok).toBe(true);
    expect((await signUp(b)).ok).toBe(true); // 1 member + 3 mentors: not at the cap
  });

  it("a planner adding a member past the cap is warned, and the confirmed edit is logged", async () => {
    const [a, b, c] = members;
    await signUp(a);
    await signUp(b);
    const asPlanner = planner(plannerId);
    const r = await addSignup(asPlanner, { personId: c.id, shiftId: shiftA, subteamIds: [c.subteamId] });
    expect(r).toMatchObject({ ok: false });
    expect("warnings" in r && r.warnings.map((w) => w.rule)).toContain("SUBTEAM_CAP");
    expect((await addSignup(asPlanner, { personId: c.id, shiftId: shiftA, subteamIds: [c.subteamId], confirmed: true })).ok).toBe(true);
    const row = await signupOf(c);
    expect(row.createdById).toBe(plannerId);
    expect(await prisma.auditLog.count({ where: { entityId: row.id, actorId: plannerId, action: "signup" } })).toBe(1);
  });
});

describe("undo a sign-up (the snackbar after a one-tap sign-up)", () => {
  const posted: string[] = [];
  beforeEach(() => {
    posted.length = 0;
    setSlackSender(async (_w, text) => {
      posted.push(text);
    });
  });
  afterAll(() => {
    setSlackSender(null);
  });
  const undo = (p: P, signupId: string, now?: Date) => undoSignup(self(p.id), { signupId }, now);

  it("returns the new signup's id, and an undo removes it as if it never happened", async () => {
    const [a] = members;
    const r = await signUp(a);
    expect(r).toMatchObject({ ok: true, signupId: expect.any(String) });
    const id = (r as { signupId: string }).signupId;
    expect(await undo(a, id)).toMatchObject({ ok: true });
    expect(await prisma.signup.findUnique({ where: { id } })).toBeNull();
    const log = await prisma.auditLog.findFirst({ where: { entityId: id }, orderBy: { createdAt: "desc" } });
    expect(log?.action).toBe("signup-undo");
  });

  it("undoing a re-signup puts the dropped row back as it was, reason included", async () => {
    const [a] = members;
    await signUp(a);
    const id = (await signupOf(a)).id;
    await dropSignup(self(a.id), { signupId: id, reason: "CONFLICT", note: "a note" }, new Date("2027-01-15T19:00:00Z"));
    const dropped = await signupOf(a);
    await signUp(a);
    expect((await undo(a, id)).ok).toBe(true);
    expect(await signupOf(a)).toMatchObject({ status: "DROPPED", reason: "CONFLICT", reasonNote: "a note", droppedAt: dropped.droppedAt });
  });

  it("only the person, only right after, and only while nothing else changed it", async () => {
    const [a, b] = members;
    await signUp(a);
    const id = (await signupOf(a)).id;
    expect(await undoSignup(self(b.id), { signupId: id })).toMatchObject({ ok: false });
    const later = new Date(Date.now() + (UNDO_SIGNUP_MINUTES + 1) * 60_000);
    expect(await undo(a, id, later)).toMatchObject({ ok: false, message: expect.stringMatching(/Too late/) });
    await markLate(self(a.id), { signupId: id, note: null });
    expect(await undo(a, id)).toMatchObject({ ok: false, message: expect.stringMatching(/changed/) });
    expect((await signupOf(a)).status).toBe("PLANNED");
    // A planner's sign-up for someone is not theirs to undo from a snackbar either.
    const [, , c] = members;
    await addSignup(planner(plannerId), { personId: c.id, shiftId: shiftA, subteamIds: [c.subteamId], confirmed: true });
    expect(await undo(c, (await signupOf(c)).id)).toMatchObject({ ok: false });
  });

  it("through the deadline nobody is told; after it, a mentor's undo that leaves the shift short alerts planners", async () => {
    const [m1, m2] = mentors;
    await signUp(m1);
    const r = await signUp(m2);
    const id = (r as { signupId: string }).signupId;
    // The test shifts are after the Dec 31, 2026 deadline: pretend the sign-up happened just
    // before an undo on Jan 15.
    const at = new Date("2027-01-15T19:00:00Z");
    await prisma.auditLog.updateMany({ where: { entityId: id, action: "signup" }, data: { createdAt: new Date(at.getTime() - 60_000) } });
    expect((await undo(m2, id, at)).ok).toBe(true);
    expect(posted.filter((t) => t.includes("now has 1 mentor (needs 2)"))).toHaveLength(1);
  });
});
