/**
 * The subteams a signup counts under: its first (Signup.subteamId) and any others
 * (SignupSubteam). Someone on two subteams can work for both in one meeting; they count once
 * on the shift and under each of the subteams.
 */
import type { Prisma } from "@/generated/prisma/client";

/** Select or include this to read a signup's other subteams. */
export const EXTRA_SUBTEAMS = { extraSubteams: { select: { subteamId: true } } } as const;

/** Every subteam a signup counts under, the first one first. Pure. */
export function subteamIdsOf(s: { subteamId: string; extraSubteams?: { subteamId: string }[] }): string[] {
  return [s.subteamId, ...(s.extraSubteams ?? []).map((e) => e.subteamId).filter((id) => id !== s.subteamId)];
}

/** Subteam ids picked in a form: each once, in the order given, blanks dropped. Pure. */
export function cleanSubteamPicks(raw: unknown[]): string[] {
  return [...new Set(raw.map((v) => String(v ?? "").trim()).filter(Boolean))];
}

/** Where a signup counts under `subteamId`, as a Prisma filter: its first subteam or one of the others. */
export const underSubteam = (subteamId: string): Prisma.SignupWhereInput => ({
  OR: [{ subteamId }, { extraSubteams: { some: { subteamId } } }],
});

/** Sets the subteams of a signup: the first becomes Signup.subteamId, the rest SignupSubteam rows. */
export async function setSignupSubteams(tx: Prisma.TransactionClient, signupId: string, subteamIds: string[]) {
  const [first, ...rest] = subteamIds;
  await tx.signup.update({ where: { id: signupId }, data: { subteamId: first } });
  await tx.signupSubteam.deleteMany({ where: { signupId } });
  if (rest.length) await tx.signupSubteam.createMany({ data: rest.map((subteamId) => ({ signupId, subteamId })) });
}

/**
 * After someone leaves subteams: their upcoming planned signups keep only the subteams in
 * `keep`. A signup left with none moves to `fallback` (their primary subteam), or is dropped
 * with `dropNote` when there is none. Returns how many signups changed and how many dropped.
 */
export async function keepSignupsOnSubteams(
  tx: Prisma.TransactionClient,
  input: { personId: string; seasonId: string; keep: string[]; fallback: string | null; dropNote: string; now?: Date },
): Promise<{ moved: number; dropped: number }> {
  const now = input.now ?? new Date();
  const keep = new Set(input.keep);
  const upcoming = await tx.signup.findMany({
    where: { personId: input.personId, status: "PLANNED", shift: { startsAt: { gt: now }, seasonId: input.seasonId } },
    select: { id: true, subteamId: true, ...EXTRA_SUBTEAMS },
  });
  let moved = 0;
  let dropped = 0;
  for (const s of upcoming) {
    const ids = subteamIdsOf(s);
    const kept = ids.filter((id) => keep.has(id));
    if (kept.length === ids.length) continue;
    if (kept.length || input.fallback) {
      await setSignupSubteams(tx, s.id, kept.length ? kept : [input.fallback!]);
      moved++;
    } else {
      await tx.signup.update({ where: { id: s.id }, data: { status: "DROPPED", reasonNote: input.dropNote, droppedAt: now } });
      dropped++;
    }
  }
  return { moved, dropped };
}
