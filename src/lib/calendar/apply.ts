/**
 * Applies the season generator to the database.
 * Takes the Prisma client as a parameter so the dev seed can use it too.
 */
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { formatDateOnly } from "@/lib/dates";
import { changeCount, keyOf, planSeason, reconcile, type ExistingShift, type Reconciliation } from "./generate";

type Db = PrismaClient | Prisma.TransactionClient;

const LOCK_KEY = "season-generator";

/** Reads everything the generator needs and works out the changes. Does not write. */
export async function computeChanges(db: Db, seasonId: string, now: Date = new Date()): Promise<Reconciliation> {
  const [season, templates, specialDates, shifts] = await Promise.all([
    db.season.findUniqueOrThrow({ where: { id: seasonId } }),
    db.shiftTemplate.findMany({ where: { seasonId } }),
    db.specialDate.findMany({ where: { seasonId } }),
    db.shift.findMany({
      where: { seasonId, OR: [{ templateId: { not: null } }, { specialDateId: { not: null } }] },
      include: { _count: { select: { signups: true } } },
    }),
  ]);
  const desired = planSeason(
    season,
    templates.map((t) => ({ ...t, meals: t.meals ?? [] })),
    specialDates.map((s) => ({ ...s, meals: s.meals ?? [] })),
  );
  const existing: ExistingShift[] = shifts.map((s) => ({
    id: s.id,
    templateId: s.templateId,
    specialDateId: s.specialDateId,
    localDate: formatDateOnly(s.localDate),
    type: s.type,
    name: s.name,
    startLocal: s.startLocal,
    endLocal: s.endLocal,
    startsAt: s.startsAt,
    endsAt: s.endsAt,
    code: s.code,
    meals: s.meals ?? [],
    status: s.status,
    manualOverride: s.manualOverride,
    signupCount: s._count.signups,
  }));
  return reconcile(desired, existing, now);
}

/**
 * Whether the calendar still plans this shift (its template or exception still produces it on
 * that date). A shift that is not planned cannot be reopened by hand: the next Apply would
 * remove it again, and a shift whose template is gone would be left outside the generator.
 */
export async function isStillPlanned(
  db: Db,
  shift: { seasonId: string; templateId: string | null; specialDateId: string | null; localDate: Date },
): Promise<boolean> {
  const key = keyOf({ ...shift, localDate: formatDateOnly(shift.localDate) });
  if (!key) return false;
  const [season, templates, specialDates] = await Promise.all([
    db.season.findUniqueOrThrow({ where: { id: shift.seasonId } }),
    db.shiftTemplate.findMany({ where: { seasonId: shift.seasonId } }),
    db.specialDate.findMany({ where: { seasonId: shift.seasonId } }),
  ]);
  return planSeason(
    season,
    templates.map((t) => ({ ...t, meals: t.meals ?? [] })),
    specialDates.map((s) => ({ ...s, meals: s.meals ?? [] })),
  ).some((p) => p.key === key);
}

export interface GenerationSummary {
  created: number;
  updated: number;
  reopened: number;
  cancelled: number;
  deleted: number;
}

/**
 * Makes the season's future shifts match its templates and special dates. Recomputes inside
 * the transaction (the preview a planner saw is never trusted) under an advisory lock, so two
 * planners cannot apply at once.
 */
export async function applyGeneration(
  db: PrismaClient,
  seasonId: string,
  actorId: string | null,
  now: Date = new Date(),
): Promise<GenerationSummary> {
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${LOCK_KEY}))`;
      const r = await computeChanges(tx, seasonId, now);

      if (r.create.length) {
        await tx.shift.createMany({
          data: r.create.map((p) => ({
            seasonId,
            templateId: p.templateId,
            specialDateId: p.specialDateId,
            localDate: new Date(`${p.localDate}T00:00:00Z`),
            type: p.type,
            name: p.name,
            startLocal: p.startLocal,
            endLocal: p.endLocal,
            startsAt: p.startsAt,
            endsAt: p.endsAt,
            code: p.code,
            meals: p.meals,
          })),
        });
      }
      for (const u of r.update) await tx.shift.update({ where: { id: u.id }, data: u.data });
      for (const u of r.reopen) await tx.shift.update({ where: { id: u.id }, data: { ...u.data, status: "OPEN" } });
      if (r.cancel.length) {
        await tx.shift.updateMany({
          where: { id: { in: r.cancel.map((c) => c.id) } },
          data: { status: "CANCELLED", manualOverride: false },
        });
      }
      if (r.delete.length) {
        // Re-check in the same statement: a shift that gained a signup is never deleted.
        await tx.shift.deleteMany({ where: { id: { in: r.delete.map((d) => d.id) }, signups: { none: {} } } });
      }

      const summary: GenerationSummary = {
        created: r.create.length,
        updated: r.update.length,
        reopened: r.reopen.length,
        cancelled: r.cancel.length,
        deleted: r.delete.length,
      };
      if (changeCount(r) > 0) {
        await audit(tx, { actorId, entityType: "Season", entityId: seasonId, action: "generate", after: summary });
        for (const [action, list] of [
          ["generate-update", r.update],
          ["generate-reopen", r.reopen],
        ] as const) {
          for (const u of list.filter((x) => x.signupCount > 0)) {
            await audit(tx, { actorId, entityType: "Shift", entityId: u.id, action, before: u.before, after: u.data });
          }
        }
        for (const c of r.cancel) {
          await audit(tx, { actorId, entityType: "Shift", entityId: c.id, action: "generate-cancel", before: c });
        }
      }
      return summary;
    },
    { timeout: 60_000, maxWait: 10_000 },
  );
}

/**
 * Before deleting a template or an exception: remove its future shifts by the generator's
 * rule (delete if nobody ever signed up, otherwise cancel). Started shifts stay as history.
 */
export async function retireShifts(
  tx: Prisma.TransactionClient,
  where: { templateId: string } | { specialDateId: string },
  actorId: string,
  now: Date = new Date(),
): Promise<{ deleted: number; cancelled: number }> {
  const future = await tx.shift.findMany({
    where: { ...where, startsAt: { gt: now } },
    include: { _count: { select: { signups: true } } },
  });
  const withSignups = future.filter((s) => s._count.signups > 0);
  const empty = future.filter((s) => s._count.signups === 0);
  if (empty.length) await tx.shift.deleteMany({ where: { id: { in: empty.map((s) => s.id) }, signups: { none: {} } } });
  for (const s of withSignups) {
    if (s.status === "OPEN") {
      await tx.shift.update({ where: { id: s.id }, data: { status: "CANCELLED", manualOverride: false } });
      await audit(tx, { actorId, entityType: "Shift", entityId: s.id, action: "cancel", before: { status: s.status } });
    }
  }
  return { deleted: empty.length, cancelled: withSignups.filter((s) => s.status === "OPEN").length };
}

/** Future shifts that would be cancelled (they have signups) if this template or exception went. */
export async function countSignedUpFutureShifts(
  db: Db,
  where: { templateId: string } | { specialDateId: string },
  now: Date = new Date(),
): Promise<number> {
  return db.shift.count({ where: { ...where, startsAt: { gt: now }, status: "OPEN", signups: { some: {} } } });
}
