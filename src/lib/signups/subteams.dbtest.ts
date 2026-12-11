/**
 * Signups for more than one subteam, against a real database: someone on two subteams works
 * for both in one meeting. Uses the seeded fake roster: two members of one subteam get a
 * second subteam for these tests, taken away again afterwards.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { prisma } from "@/lib/db";
import { loadCoverage } from "@/lib/coverage/load";
import { setSlackSender } from "@/lib/slack/send";
import { addSignup, changeSubteams, dropSignup, undoSignup } from "./service";
import { keepSignupsOnSubteams, subteamIdsOf } from "./subteams";

const self = (id: string) => ({ id, asPlanner: false });

let a: string;
let c: string;
let main: string; // their primary subteam
let second: string; // the subteam added for these tests
let third: string; // one they are not on
let seasonId: string;
let shiftA: string; // Tue Feb 9, 2027 evening
let savedTargets: { memberMin: number | null; memberGoal: number | null; memberOptimal: number | null; memberCap: number | null };

const ids = (signupId: string) =>
  prisma.signup.findUniqueOrThrow({ where: { id: signupId }, include: { extraSubteams: { select: { subteamId: true } } } }).then(subteamIdsOf);
const signupOf = (personId: string) => prisma.signup.findUniqueOrThrow({ where: { personId_shiftId: { personId, shiftId: shiftA } } });

async function cleanup() {
  await prisma.signup.deleteMany({ where: { personId: { in: [a, c] } } });
}

beforeAll(async () => {
  const primaries = await prisma.subteamMembership.findMany({
    where: { isPrimary: true, person: { active: true, kind: "MEMBER" } },
    orderBy: { person: { displayName: "asc" } },
  });
  const bySubteam = new Map<string, string[]>();
  for (const m of primaries) bySubteam.set(m.subteamId, [...(bySubteam.get(m.subteamId) ?? []), m.personId]);
  const [sub, people] = [...bySubteam.entries()].find(([, list]) => list.length >= 2)!;
  main = sub;
  [a, c] = people;
  const shift = await prisma.shift.findFirstOrThrow({ where: { localDate: new Date("2027-02-09T00:00:00Z") } });
  shiftA = shift.id;
  seasonId = shift.seasonId;
  const theirs = new Set((await prisma.subteamMembership.findMany({ where: { personId: { in: [a, c] } } })).map((m) => m.subteamId));
  const others = await prisma.subteam.findMany({ where: { seasonId, archivedAt: null, id: { notIn: [...theirs] } }, orderBy: { name: "asc" } });
  [second, third] = [others[0].id, others[1].id];
  await prisma.subteamMembership.createMany({ data: [a, c].map((personId) => ({ personId, subteamId: second, isPrimary: false })) });
  savedTargets = await prisma.subteam.findUniqueOrThrow({
    where: { id: second },
    select: { memberMin: true, memberGoal: true, memberOptimal: true, memberCap: true },
  });
});
beforeEach(cleanup);
afterAll(async () => {
  await cleanup();
  await prisma.subteamMembership.deleteMany({ where: { personId: { in: [a, c] }, subteamId: second } });
  await prisma.subteam.update({ where: { id: second }, data: savedTargets });
  await prisma.$disconnect();
});

describe("signing up for two subteams", () => {
  it("is one signup: counted once on the shift and once under each subteam", async () => {
    const r = await addSignup(self(a), { personId: a, shiftId: shiftA, subteamIds: [main, second] });
    expect(r).toMatchObject({ ok: true });
    expect(await prisma.signup.count({ where: { personId: a, shiftId: shiftA } })).toBe(1);
    expect(await ids((await signupOf(a)).id)).toEqual([main, second]);

    const shift = await prisma.shift.findUniqueOrThrow({ where: { id: shiftA } });
    const { coverage } = await loadCoverage(seasonId, shift.localDate, shift.localDate, 2);
    const before = (await prisma.signup.count({ where: { shiftId: shiftA, status: "PLANNED", person: { kind: "MEMBER", active: true } } }));
    const cov = coverage.get(shiftA)!;
    expect(cov.members).toBe(before);
    expect(cov.bySubteam[second]?.members).toBeGreaterThanOrEqual(1);
    expect(cov.bySubteam[main]?.members).toBeGreaterThanOrEqual(1);
  });

  it("refuses a subteam that isn't theirs, and none at all; nothing is saved", async () => {
    expect(await addSignup(self(a), { personId: a, shiftId: shiftA, subteamIds: [main, third] })).toMatchObject({ ok: false, message: expect.stringMatching(/own subteams/) });
    expect(await addSignup(self(a), { personId: a, shiftId: shiftA, subteamIds: [] })).toMatchObject({ ok: false, message: expect.stringMatching(/at least one/) });
    expect(await prisma.signup.count({ where: { personId: a } })).toBe(0);
  });

  it("someone there for a second subteam fills that subteam's cap", async () => {
    await prisma.subteam.update({ where: { id: second }, data: { memberMin: 0, memberGoal: 1, memberOptimal: 1, memberCap: 1 } });
    try {
      expect((await addSignup(self(a), { personId: a, shiftId: shiftA, subteamIds: [main, second] })).ok).toBe(true);
      const r = await addSignup(self(c), { personId: c, shiftId: shiftA, subteamIds: [main, second] });
      expect(r).toMatchObject({ ok: false, warnings: [{ rule: "SUBTEAM_CAP" }] });
      expect((await addSignup(self(c), { personId: c, shiftId: shiftA, subteamIds: [main] })).ok).toBe(true);
    } finally {
      await prisma.subteam.update({ where: { id: second }, data: savedTargets });
    }
  });
});

describe("changing and taking back", () => {
  it("Change subteams sets the whole list, first one first", async () => {
    await addSignup(self(a), { personId: a, shiftId: shiftA, subteamIds: [main] });
    const s = await signupOf(a);
    expect(await changeSubteams(self(a), { signupId: s.id, subteamIds: [second, main] })).toMatchObject({ ok: true, message: "Subteams changed." });
    expect(await ids(s.id)).toEqual([second, main]);
    expect(await changeSubteams(self(a), { signupId: s.id, subteamIds: [second, main] })).toMatchObject({ ok: true, message: "No change." });
    expect(await changeSubteams(self(a), { signupId: s.id, subteamIds: [main] })).toMatchObject({ ok: true });
    expect(await ids(s.id)).toEqual([main]);
    expect(await changeSubteams(self(a), { signupId: s.id, subteamIds: [third] })).toMatchObject({ ok: false });
  });

  it("undoing a re-signup puts back the subteams the dropped row had", async () => {
    await addSignup(self(a), { personId: a, shiftId: shiftA, subteamIds: [main, second] });
    const id = (await signupOf(a)).id;
    await dropSignup(self(a), { signupId: id, reason: null, note: null }, new Date("2026-12-01T12:00:00Z"));
    await addSignup(self(a), { personId: a, shiftId: shiftA, subteamIds: [second] });
    expect(await ids(id)).toEqual([second]);
    expect((await undoSignup(self(a), { signupId: id })).ok).toBe(true);
    expect(await signupOf(a)).toMatchObject({ status: "DROPPED" });
    expect(await ids(id)).toEqual([main, second]);
  });
});

describe("a drop after the deadline", () => {
  const posted: { webhook: string; text: string }[] = [];
  beforeEach(() => {
    posted.length = 0;
    process.env.SLACK_WEBHOOK_PLANNERS = "https://hooks.slack.com/services/T/PLANNERS/x";
    setSlackSender(async (webhook, text) => {
      posted.push({ webhook, text });
    });
  });
  afterAll(() => {
    setSlackSender(null);
    delete process.env.SLACK_WEBHOOK_PLANNERS;
  });

  it("drops the whole shift and tells each subteam's channel, never the reason", async () => {
    await addSignup(self(a), { personId: a, shiftId: shiftA, subteamIds: [main, second] });
    const names = (await prisma.subteam.findMany({ where: { id: { in: [main, second] } }, select: { name: true } })).map((s) => s.name);
    const r = await dropSignup(self(a), { signupId: (await signupOf(a)).id, reason: "CONFLICT", note: "SECRET dentist" }, new Date("2027-01-15T19:00:00Z"));
    expect(r.ok).toBe(true);
    expect((await signupOf(a)).status).toBe("DROPPED");
    const drops = posted.filter((p) => p.text.includes("dropped"));
    expect(drops).toHaveLength(2);
    for (const n of names) expect(drops.some((p) => p.text.includes(`(${n}) dropped`))).toBe(true);
    expect(posted.map((p) => p.text).join("\n")).not.toMatch(/SECRET|Conflict|CONFLICT/);
  });
});

describe("leaving a subteam", () => {
  it("upcoming signups lose only that subteam; one left with none moves to the fallback", async () => {
    await addSignup(self(a), { personId: a, shiftId: shiftA, subteamIds: [main, second] });
    await addSignup(self(c), { personId: c, shiftId: shiftA, subteamIds: [second] });
    const now = new Date("2027-01-15T19:00:00Z");
    const r = await prisma.$transaction((tx) => keepSignupsOnSubteams(tx, { personId: a, seasonId, keep: [second], fallback: second, dropNote: "x", now }));
    expect(r).toEqual({ moved: 1, dropped: 0 });
    expect(await ids((await signupOf(a)).id)).toEqual([second]);

    const r2 = await prisma.$transaction((tx) => keepSignupsOnSubteams(tx, { personId: c, seasonId, keep: [main], fallback: main, dropNote: "x", now }));
    expect(r2).toEqual({ moved: 1, dropped: 0 });
    expect(await ids((await signupOf(c)).id)).toEqual([main]);
  });

  it("with no subteam left and no fallback, the signup is dropped with the note", async () => {
    await addSignup(self(a), { personId: a, shiftId: shiftA, subteamIds: [main, second] });
    const now = new Date("2027-01-15T19:00:00Z");
    const r = await prisma.$transaction((tx) => keepSignupsOnSubteams(tx, { personId: a, seasonId, keep: [], fallback: null, dropNote: "Subteam archived", now }));
    expect(r).toEqual({ moved: 0, dropped: 1 });
    expect(await signupOf(a)).toMatchObject({ status: "DROPPED", reasonNote: "Subteam archived" });
  });
});
