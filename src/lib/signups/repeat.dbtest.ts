/**
 * Undoing Repeat weekly and Stop repeating against a real database: which signups they touch,
 * the deadline windows, and what Slack hears. Uses the seeded fake roster and cleans up.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { prisma } from "@/lib/db";
import { formatDateOnly, weekdayOf } from "@/lib/dates";
import { mondayOf } from "@/lib/calendar/weeks";
import { BULK_LISTED } from "@/lib/slack/messages";
import { setSlackSender } from "@/lib/slack/send";
import { addSignup, applyRepeat, dropSignup, previewStop, stopRepeat, undoRepeat } from "./service";

const self = (id: string) => ({ id, asPlanner: false });
const planner = (id: string) => ({ id, asPlanner: true });

interface P {
  id: string;
  subteamId: string;
}
let mentor: P;
let other: P; // a second mentor on one shift
let member: P;
let plannerId: string;
let seasonId: string;
let from: string;
let slot: { templateId: string; weekday: number };
let shiftA: string; // Tue Feb 9, 2027 evening: one of the slot's shifts

// The signup deadline is Dec 31, 2026; the season's shifts run January to April 2027.
const BEFORE = new Date("2026-12-20T19:00:00Z");
const AFTER = new Date("2027-01-15T19:00:00Z");

const posted: { webhook: string; text: string }[] = [];
const PLANNERS_HOOK = "https://hooks.slack.com/services/T/PLANNERS/x";
let savedHook: { had: boolean; value: string | null };
const people = () => [mentor.id, other.id, member.id];

async function cleanup() {
  await prisma.signup.deleteMany({ where: { personId: { in: people() } } });
  await prisma.repeatRun.deleteMany({ where: { personId: { in: people() } } });
}

beforeAll(async () => {
  const primaries = await prisma.subteamMembership.findMany({
    where: { isPrimary: true, person: { active: true, isPlanner: false } },
    include: { person: { select: { kind: true } } },
    orderBy: { person: { displayName: "asc" } },
  });
  const mentors = primaries.filter((m) => m.person.kind === "MENTOR").map((m) => ({ id: m.personId, subteamId: m.subteamId }));
  [mentor, other] = mentors;
  const m = primaries.find((x) => x.person.kind === "MEMBER")!;
  member = { id: m.personId, subteamId: m.subteamId };
  plannerId = (await prisma.person.findFirstOrThrow({ where: { isPlanner: true, active: true } })).id;
  const shift = await prisma.shift.findFirstOrThrow({ where: { localDate: new Date("2027-02-09T00:00:00Z"), templateId: { not: null } }, include: { season: true } });
  shiftA = shift.id;
  seasonId = shift.seasonId;
  from = formatDateOnly(mondayOf(shift.season.startDate));
  slot = { templateId: shift.templateId!, weekday: weekdayOf(shift.localDate) };
  // A saved setting wins over SLACK_WEBHOOK_PLANNERS, so set the saved one and put it back after.
  const row = await prisma.appSettings.findUnique({ where: { id: 1 } });
  savedHook = { had: !!row, value: row?.plannersWebhook ?? null };
  await prisma.appSettings.upsert({ where: { id: 1 }, update: { plannersWebhook: PLANNERS_HOOK }, create: { id: 1, plannersWebhook: PLANNERS_HOOK } });
  setSlackSender(async (webhook, text) => {
    posted.push({ webhook, text });
  });
});
beforeEach(async () => {
  posted.length = 0;
  await cleanup();
});
afterAll(async () => {
  await cleanup();
  setSlackSender(null);
  if (savedHook.had) await prisma.appSettings.update({ where: { id: 1 }, data: { plannersWebhook: savedHook.value } });
  else await prisma.appSettings.delete({ where: { id: 1 } });
  await prisma.$disconnect();
});

const repeat = async (p: P, at = BEFORE) => {
  const r = await applyRepeat(self(p.id), { personId: p.id, seasonId, slots: [{ ...slot, subteamId: p.subteamId }], from }, at);
  if (!r.ok || !r.runId) throw new Error(`repeat failed: ${JSON.stringify(r)}`);
  return r as { ok: true; runId: string; count: number };
};
const mine = (p: P) => prisma.signup.findMany({ where: { personId: p.id }, orderBy: { shift: { startsAt: "asc" } } });
const planned = async (p: P) => (await mine(p)).filter((s) => s.status === "PLANNED");

describe("undo Repeat weekly", () => {
  it("removes exactly the run's signups, as if they never happened, and records each", async () => {
    // A signup made by hand before the run stays.
    const manual = await prisma.shift.findFirstOrThrow({ where: { seasonId, localDate: new Date("2027-02-11T00:00:00Z") } });
    await addSignup(self(member.id), { personId: member.id, shiftId: manual.id, subteamId: member.subteamId }, BEFORE);
    const run = await repeat(member);
    expect(run.count).toBeGreaterThan(3);

    const r = await undoRepeat(self(member.id), { runId: run.runId }, BEFORE);
    expect(r).toMatchObject({ ok: true, count: run.count });
    const left = await mine(member);
    expect(left.map((s) => s.shiftId)).toEqual([manual.id]);
    expect(left.every((s) => s.status === "PLANNED")).toBe(true);
    expect(await prisma.auditLog.count({ where: { action: "signup-repeat-undo", actorId: member.id } })).toBeGreaterThanOrEqual(run.count);
    expect((await prisma.repeatRun.findUniqueOrThrow({ where: { id: run.runId } })).undoneAt).toEqual(BEFORE);
    expect(posted).toEqual([]);

    // Once only.
    expect(await undoRepeat(self(member.id), { runId: run.runId }, BEFORE)).toMatchObject({ ok: false, message: "Already undone." });
  });

  it("leaves alone the run's signups that were dropped or signed up for again since", async () => {
    const run = await repeat(member);
    const [first, second] = await mine(member);
    await dropSignup(self(member.id), { signupId: first.id, reason: null, note: null }, BEFORE);
    await dropSignup(self(member.id), { signupId: second.id, reason: null, note: null }, BEFORE);
    await addSignup(self(member.id), { personId: member.id, shiftId: second.shiftId, subteamId: member.subteamId }, BEFORE);

    const r = await undoRepeat(self(member.id), { runId: run.runId }, BEFORE);
    expect(r).toMatchObject({ ok: true, count: run.count - 2 });
    const left = await mine(member);
    expect(left.map((s) => [s.shiftId, s.status])).toEqual([
      [first.shiftId, "DROPPED"],
      [second.shiftId, "PLANNED"],
    ]);
  });

  it("is only for the person themselves or a planner", async () => {
    const run = await repeat(member);
    expect(await undoRepeat(self(mentor.id), { runId: run.runId }, BEFORE)).toMatchObject({ ok: false });
    expect(await planned(member)).toHaveLength(run.count);
  });

  it("closes for oneself at the signup deadline; a planner can still undo, and planners hear of shifts a mentor leaves short", async () => {
    await addSignup(self(other.id), { personId: other.id, shiftId: shiftA, subteamId: other.subteamId }, BEFORE);
    const run = await repeat(mentor);
    expect(await undoRepeat(self(mentor.id), { runId: run.runId }, AFTER)).toMatchObject({ ok: false, message: expect.stringMatching(/deadline/) });
    expect(posted).toEqual([]);

    const r = await undoRepeat(planner(plannerId), { runId: run.runId }, AFTER);
    expect(r).toMatchObject({ ok: true });
    // Shifts that had started by then stay.
    const startedBy = await prisma.signup.count({ where: { personId: mentor.id, shift: { startsAt: { lte: AFTER } } } });
    expect(await planned(mentor)).toHaveLength(startedBy);
    // No drop messages: an undo is not a drop. Only the short-of-mentors alerts, to planners.
    expect(posted.length).toBe(r.ok ? r.count : -1);
    for (const p of posted) {
      expect(p.webhook).toContain("PLANNERS");
      expect(p.text).toMatch(/now has [01] mentors? \(needs 2\)/);
    }
  });
});

describe("Repeat weekly after the signup deadline", () => {
  const apply = (actor: { id: string; asPlanner: boolean }) =>
    applyRepeat(actor, { personId: member.id, seasonId, slots: [{ ...slot, subteamId: member.subteamId }], from }, AFTER);
  const keepOpen = (repeatAfterDeadline: boolean) => prisma.appSettings.update({ where: { id: 1 }, data: { repeatAfterDeadline } });

  it("is closed for oneself unless an admin keeps it open; planners always can", async () => {
    const saved = (await prisma.appSettings.findUniqueOrThrow({ where: { id: 1 } })).repeatAfterDeadline;
    try {
      await keepOpen(false);
      expect(await apply(self(member.id))).toMatchObject({ ok: false, message: expect.stringMatching(/closed at the signup deadline/) });
      expect(await prisma.signup.count({ where: { personId: member.id } })).toBe(0);
      expect((await apply(planner(plannerId))).ok).toBe(true);
      await cleanup();

      await keepOpen(true);
      const r = await apply(self(member.id));
      expect(r).toMatchObject({ ok: true });
      // Only shifts still to come, and its undo stays closed: leaving one is a drop, with a reason.
      expect(await prisma.signup.count({ where: { personId: member.id, shift: { startsAt: { lte: AFTER } } } })).toBe(0);
      expect(await undoRepeat(self(member.id), { runId: (r as { runId: string }).runId }, AFTER)).toMatchObject({ ok: false, message: expect.stringMatching(/deadline/) });
    } finally {
      await keepOpen(saved);
    }
  });
});

describe("Stop repeating", () => {
  it("through the deadline drops every upcoming signup on the slot, however added, without a reason or a message", async () => {
    await addSignup(self(member.id), { personId: member.id, shiftId: shiftA, subteamId: member.subteamId }, BEFORE);
    await repeat(member);
    const before = await planned(member);
    const r = await stopRepeat(self(member.id), { personId: member.id, seasonId, slots: [slot], reason: null }, BEFORE);
    expect(r).toMatchObject({ ok: true, count: before.length });
    const after = await mine(member);
    expect(after.every((s) => s.status === "DROPPED" && s.reason === null && s.droppedAt?.getTime() === BEFORE.getTime())).toBe(true);
    expect(await prisma.auditLog.count({ where: { action: "drop-repeat", actorId: member.id } })).toBeGreaterThanOrEqual(before.length);
    expect(posted).toEqual([]);
  });

  it("only for oneself, unless a planner", async () => {
    await repeat(member);
    expect(await stopRepeat(self(mentor.id), { personId: member.id, seasonId, slots: [slot], reason: null }, BEFORE)).toMatchObject({ ok: false });
    expect((await stopRepeat(planner(plannerId), { personId: member.id, seasonId, slots: [slot], reason: null }, BEFORE)).ok).toBe(true);
  });

  it("after the deadline needs one reason for all, and sends one message per subteam with no reason or note", async () => {
    await repeat(member);
    const n = (await planned(member)).length;
    expect(await stopRepeat(self(member.id), { personId: member.id, seasonId, slots: [slot], reason: null }, AFTER)).toMatchObject({
      ok: false,
      message: expect.stringMatching(/reason/),
    });
    expect(await planned(member)).toHaveLength(n);

    const upcoming = await prisma.signup.count({ where: { personId: member.id, status: "PLANNED", shift: { startsAt: { gt: AFTER } } } });
    const r = await stopRepeat(self(member.id), { personId: member.id, seasonId, slots: [slot], reason: "CONFLICT", note: "SECRET dentist" }, AFTER);
    expect(r).toMatchObject({ ok: true, count: upcoming });
    expect((await mine(member)).filter((s) => s.status === "DROPPED").every((s) => s.reason === "CONFLICT" && s.reasonNote === "SECRET dentist")).toBe(true);

    expect(posted).toHaveLength(1);
    expect(posted[0].text).toContain(`dropped ${upcoming} shifts`);
    expect(posted[0].text).toContain(`and ${upcoming - BULK_LISTED} more`);
    expect(posted[0].text).not.toMatch(/SECRET|Conflict|CONFLICT/);
  });

  it("after the deadline, a mentor's stop alerts planners for each shift left short", async () => {
    await addSignup(self(other.id), { personId: other.id, shiftId: shiftA, subteamId: other.subteamId }, BEFORE);
    await repeat(mentor);
    const preview = await previewStop(mentor.id, seasonId, [slot], AFTER);
    expect(preview.late).toBe(true);
    expect(preview.short.find((s) => s.shiftId === shiftA)).toMatchObject({ mentors: 1, min: 2 });
    expect(preview.short).toHaveLength(preview.toDrop.length);

    const r = await stopRepeat(self(mentor.id), { personId: mentor.id, seasonId, slots: [slot], reason: "SICK", note: "SECRET flu" }, AFTER);
    expect(r).toMatchObject({ ok: true, count: preview.toDrop.length });
    const alerts = posted.filter((p) => p.text.includes("(needs 2)"));
    expect(alerts).toHaveLength(preview.toDrop.length);
    expect(posted.filter((p) => !p.text.includes("(needs 2)"))).toHaveLength(1); // the one batch message
    for (const p of posted) expect(p.text).not.toMatch(/SECRET|Sick|SICK/);
  });
});
