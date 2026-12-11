import "server-only";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { getTeam } from "@/lib/team";
import { teamLabel } from "@/lib/team-config";
import { buildFeed, type FeedEvent } from "./ical";
import { underSubteam } from "@/lib/signups/subteams";

/** A new calendar token: 32 random bytes, URL-safe (43 characters). */
export function newCalendarToken(): string {
  return randomBytes(32).toString("base64url");
}

export const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

const host = () => {
  try {
    return new URL(process.env.BETTER_AUTH_URL ?? "http://localhost:3000").host;
  } catch {
    return "localhost";
  }
};

/**
 * The feed for a calendar token, or null if the token is unknown or its person is inactive.
 * Only this person's own planned (or attended) work shifts in the active season, with their
 * subteam. Never reasons, notes or other people.
 */
export async function feedForToken(token: string): Promise<string | null> {
  if (!TOKEN_RE.test(token)) return null;
  const subteamFeed = await subteamFeedForToken(token);
  if (subteamFeed) return subteamFeed;
  const person = await prisma.person.findUnique({
    where: { calendarToken: token },
    select: {
      id: true,
      kind: true,
      active: true,
    },
  });
  if (!person || !person.active || person.kind === "VOLUNTEER") return null;

  const signups = await prisma.signup.findMany({
    where: {
      personId: person.id,
      status: { in: ["PLANNED", "ATTENDED"] },
      shift: { status: "OPEN", season: { isActive: true } },
    },
    select: {
      shiftId: true,
      updatedAt: true,
      subteam: { select: { name: true } },
      extraSubteams: { select: { subteam: { select: { name: true } } } },
      shift: { select: { name: true, startsAt: true, endsAt: true, updatedAt: true } },
    },
  });

  const team = teamLabel(await getTeam());
  const later = (a: Date, b: Date) => (a > b ? a : b);
  const events: FeedEvent[] = [
    ...signups.map((s) => ({
      uid: `shift-${s.shiftId}@${host()}`,
      start: s.shift.startsAt,
      end: s.shift.endsAt,
      summary: `${team}: ${s.shift.name}, ${[s.subteam.name, ...s.extraSubteams.map((e) => e.subteam.name)].join(" and ")}`,
      updated: later(s.updatedAt, s.shift.updatedAt),
    })),
  ].sort((a, b) => a.start.getTime() - b.start.getTime());
  return buildFeed(`${team} shifts`, events);
}

/**
 * A subteam's feed: every upcoming or past open work shift where someone from the
 * subteam is signed up, with who, by name. Names only: never reasons, notes,
 * "running late" or emails. Only active people count.
 */
async function subteamFeedForToken(token: string): Promise<string | null> {
  const subteam = await prisma.subteam.findUnique({
    where: { calendarToken: token },
    select: { id: true, name: true, season: { select: { isActive: true } } },
  });
  if (!subteam || !subteam.season.isActive) return null;
  const signups = await prisma.signup.findMany({
    where: {
      ...underSubteam(subteam.id),
      status: { in: ["PLANNED", "ATTENDED"] },
      person: { active: true },
      shift: { status: "OPEN" },
    },
    select: {
      updatedAt: true,
      person: { select: { displayName: true, kind: true } },
      shift: { select: { id: true, name: true, startsAt: true, endsAt: true, updatedAt: true } },
    },
    orderBy: { person: { displayName: "asc" } },
  });
  const byShift = new Map<string, typeof signups>();
  for (const s of signups) byShift.set(s.shift.id, [...(byShift.get(s.shift.id) ?? []), s]);
  const events: FeedEvent[] = [...byShift.values()].map((list) => {
    const shift = list[0].shift;
    const mentors = list.filter((s) => s.person.kind === "MENTOR").map((s) => s.person.displayName);
    const members = list.filter((s) => s.person.kind === "MEMBER").map((s) => s.person.displayName);
    const updated = list.reduce((d, s) => (s.updatedAt > d ? s.updatedAt : d), shift.updatedAt);
    return {
      uid: `subteam-${subteam.id}-${shift.id}@${host()}`,
      start: shift.startsAt,
      end: shift.endsAt,
      summary: `${subteam.name}: ${members.length} member${members.length === 1 ? "" : "s"}, ${mentors.length} mentor${mentors.length === 1 ? "" : "s"}`,
      description: [mentors.length ? `Mentors: ${mentors.join(", ")}` : "", members.length ? `Members: ${members.join(", ")}` : ""]
        .filter(Boolean)
        .join("\n"),
      updated,
    };
  });
  events.sort((a, b) => a.start.getTime() - b.start.getTime());
  return buildFeed(`${teamLabel(await getTeam())} ${subteam.name}`, events);
}
