/**
 * The sign-in gate against the real database, without Google: drives Better Auth's own
 * account and session creation, which is what a Google sign-in does after the redirect.
 * Only an active roster member with a verified address gets an account or a session.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.stubEnv("BETTER_AUTH_SECRET", "db-test-secret-0123456789abcdef0123456789");
vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";

const google = { method: "oauth" as const, oauth: { providerId: "google" } };
const emails = [
  "gate.active@team1619.test",
  "gate.inactive@team1619.test",
  "gate.stranger@team1619.test",
  "gate.outsider@elsewhere.test",
  "gate.first.admin@team1619.test",
  "gate.open@team1619.test",
];
let seasonId: string;

async function cleanup() {
  await prisma.person.deleteMany({ where: { email: { in: emails } } });
  await prisma.user.deleteMany({ where: { email: { in: emails } } });
}

beforeAll(async () => {
  await cleanup();
  seasonId = (await prisma.season.findFirstOrThrow({ where: { isActive: true } })).id;
  expect(seasonId).toBeTruthy();
  await prisma.person.create({ data: { email: emails[0], displayName: "Gate Active", rosterName: "Gate Active", kind: "MEMBER" } });
  await prisma.person.create({ data: { email: emails[1], displayName: "Gate Inactive", rosterName: "Gate Inactive", kind: "MEMBER", active: false } });
});
afterAll(async () => {
  await cleanup();
  await prisma.$disconnect();
});

const adapter = async () => (await auth.$context).internalAdapter;
const create = async (email: string, emailVerified = true) =>
  (await adapter()).createUser({ email, name: "From Google", emailVerified, image: "https://example.com/photo.jpg" }, google);

describe("sign-in gate", () => {
  it("someone on the team's domain but not on the roster joins as a person waiting for approval", async () => {
    const user = await create(emails[2]);
    expect(user).toBeTruthy();
    const person = await prisma.person.findUniqueOrThrow({ where: { email: emails[2] } });
    expect(person).toMatchObject({ pending: true, onboarded: false, kind: "MEMBER", isPlanner: false, isAdmin: false, displayName: "From Google" });
  });

  it("someone named in ADMIN_EMAILS is never kept waiting: the first admin must get in", async () => {
    vi.stubEnv("ADMIN_EMAILS", emails[4]);
    try {
      expect(await create(emails[4])).toBeTruthy();
      expect(await prisma.person.findUniqueOrThrow({ where: { email: emails[4] } })).toMatchObject({ pending: false, onboarded: false });
    } finally {
      vi.stubEnv("ADMIN_EMAILS", "");
    }
  });

  it("with open joining on, a team email gets straight in", async () => {
    await prisma.appSettings.upsert({ where: { id: 1 }, update: { openJoining: true }, create: { id: 1, openJoining: true } });
    try {
      expect(await create(emails[5])).toBeTruthy();
      expect(await prisma.person.findUniqueOrThrow({ where: { email: emails[5] } })).toMatchObject({ pending: false, kind: "MEMBER", isPlanner: false, isAdmin: false });
    } finally {
      await prisma.appSettings.deleteMany();
    }
  });

  it("an address outside the team's domain gets no account", async () => {
    const user = await create(emails[3]).catch(() => null);
    expect(user).toBeNull();
    expect(await prisma.user.count({ where: { email: emails[3] } })).toBe(0);
    expect(await prisma.person.count({ where: { email: emails[3] } })).toBe(0);
  });

  it("a deactivated roster member gets no account", async () => {
    const user = await create(emails[1]).catch(() => null);
    expect(user).toBeNull();
    expect(await prisma.user.count({ where: { email: emails[1] } })).toBe(0);
  });

  it("an unverified address gets no account, even on the roster", async () => {
    const user = await create(emails[0], false).catch(() => null);
    expect(user).toBeNull();
    expect(await prisma.user.count({ where: { email: emails[0] } })).toBe(0);
  });

  it("an active roster member gets an account linked to their Person, and a session without IP or browser; the picture's address goes once the session starts", async () => {
    const user = await create("Gate.Active@Team1619.test".toLowerCase());
    expect(user).toBeTruthy();
    const row = await prisma.user.findUniqueOrThrow({ where: { email: emails[0] } });
    const person = await prisma.person.findUniqueOrThrow({ where: { email: emails[0] } });
    expect(person.userId).toBe(row.id);
    // Opted out of pictures, so the first session clears the address without fetching it.
    await prisma.person.update({ where: { id: person.id }, data: { photoOptOut: true } });

    const session = await (await adapter()).createSession(row.id);
    expect(session).toBeTruthy();
    const stored = await prisma.session.findFirstOrThrow({ where: { userId: row.id } });
    expect(stored).toMatchObject({ ipAddress: null, userAgent: null });
    await expect.poll(async () => (await prisma.user.findUniqueOrThrow({ where: { id: row.id } })).image).toBeNull();
    expect(await prisma.personPhoto.count({ where: { personId: person.id } })).toBe(0);
  });

  it("once deactivated, the same person gets no new session", async () => {
    const row = await prisma.user.findUniqueOrThrow({ where: { email: emails[0] } });
    await prisma.person.update({ where: { email: emails[0] }, data: { active: false } });
    const before = await prisma.session.count({ where: { userId: row.id } });
    const session = await (await adapter()).createSession(row.id).catch(() => null);
    expect(session).toBeNull();
    expect(await prisma.session.count({ where: { userId: row.id } })).toBe(before);
  });
});
