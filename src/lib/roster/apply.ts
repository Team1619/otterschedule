/**
 * Applies a validated roster. One transaction:
 * - adds new people and updates changed ones (name, kind, planner and meal-coordinator
 *   flags, memberships in the active season);
 * - reactivates people who are back;
 * - deactivates people missing from the file: never deleted, and their upcoming signups are
 *   dropped.
 * Refuses an import that would remove the importing planner or leave no active planner.
 * Takes the Prisma client as a parameter so the command-line import can use it.
 */
import type { PrismaClient } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { diffRoster, foodFromRow, isLargeDeactivation, membershipsOf, type CurrentPerson, type RosterDiff, type RosterRow } from "./csv";

export async function currentRoster(db: PrismaClient, seasonId: string): Promise<CurrentPerson[]> {
  const people = await db.person.findMany({
    select: {
      id: true,
      email: true,
      displayName: true,
      rosterName: true,
      nameChosen: true,
      subteamsChosen: true,
      kind: true,
      active: true,
      isPlanner: true,
      isMealCoordinator: true,
      isTeamLead: true,
      isAdmin: true,
      pending: true,
      allergens: true,
      diets: true,
      foodNote: true,
      foodChosen: true,
      memberships: { where: { subteam: { seasonId } }, select: { isPrimary: true, role: true, subteam: { select: { name: true } } } },
    },
  });
  return people.map((p) => ({ ...p, memberships: p.memberships.map((m) => ({ subteam: m.subteam.name, isPrimary: m.isPrimary, role: m.role })) }));
}

export async function previewRoster(db: PrismaClient, seasonId: string, rows: RosterRow[]): Promise<RosterDiff> {
  return diffRoster(await currentRoster(db, seasonId), rows);
}

export class RosterRefusal extends Error {}

export interface RosterSummary {
  added: number;
  updated: number;
  reactivated: number;
  deactivated: number;
  signupsDropped: number;
  /** Upcoming shifts that now have fewer than the minimum mentors because of this import. */
  shiftsLeftShort: number;
}

export async function applyRoster(
  db: PrismaClient,
  input: { seasonId: string; rows: RosterRow[]; actor: { id: string | null; isAdmin?: boolean }; now?: Date; allowLargeDeactivation?: boolean },
): Promise<RosterSummary> {
  const now = input.now ?? new Date();
  const actorId = input.actor.id;
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('roster-import'))`;
      const current = await currentRoster(tx as unknown as PrismaClient, input.seasonId);
      const diff = diffRoster(current, input.rows);
      const activeBefore = current.filter((p) => p.active).length;
      if (!input.allowLargeDeactivation && isLargeDeactivation(diff.deactivate.length, activeBefore)) {
        throw new RosterRefusal(
          `This file would deactivate ${diff.deactivate.length} of ${activeBefore} people and drop their upcoming signups. If that is right, confirm it and apply again.`,
        );
      }

      // Safety: an import never locks planners out.
      const plannerEmails = new Set(input.rows.filter((r) => r.planner).map((r) => r.email));
      if (plannerEmails.size === 0) throw new RosterRefusal("The file has no planners. Mark at least one mentor as a planner.");
      // An admin keeps every power whatever the file says, so only a planner can lock themselves out.
      if (actorId && !input.actor.isAdmin) {
        const me = await tx.person.findUnique({ where: { id: actorId }, select: { email: true } });
        if (me && !plannerEmails.has(me.email.toLowerCase())) {
          throw new RosterRefusal("This file would remove your own planner access. Add yourself as a planner, or ask another planner to import it.");
        }
      }

      const subteams = new Map(
        (await tx.subteam.findMany({ where: { seasonId: input.seasonId, archivedAt: null }, select: { id: true, name: true } })).map((s) => [s.name, s.id]),
      );
      // Subteams a person chose in Settings stay theirs (until they become a volunteer).
      const keepsOwnSubteams = (personId: string, row: RosterRow) =>
        row.kind !== "VOLUNTEER" && !!current.find((p) => p.id === personId)?.subteamsChosen;
      const setMemberships = async (personId: string, row: RosterRow) => {
        if (keepsOwnSubteams(personId, row)) return;
        if (row.kind === "VOLUNTEER") await tx.person.update({ where: { id: personId }, data: { subteamsChosen: false } });
        const wanted = membershipsOf(row);
        await tx.subteamMembership.deleteMany({
          where: { personId, subteam: { seasonId: input.seasonId }, subteamId: { notIn: wanted.map((m) => subteams.get(m.subteam)!) } },
        });
        for (const m of wanted) {
          const subteamId = subteams.get(m.subteam)!;
          await tx.subteamMembership.upsert({
            where: { personId_subteamId: { personId, subteamId } },
            update: { isPrimary: m.isPrimary, role: m.role },
            create: { personId, subteamId, isPrimary: m.isPrimary, role: m.role },
          });
        }
      };
      // The roster name always follows the file; the shown name only while the person has not chosen one.
      const fields = (r: RosterRow, nameChosen = false) => ({
        rosterName: r.name,
        // On the roster means approved: a person waiting for approval who appears in the file is in.
        pending: false,
        requestedKind: null,
        ...(nameChosen ? {} : { displayName: r.name }),
        kind: r.kind,
        isPlanner: r.planner,
        isMealCoordinator: r.mealCoordinator,
        // Only members hold it: someone who becomes a mentor or volunteer loses it, column or not.
        ...(r.kind !== "MEMBER" ? { isTeamLead: false } : r.teamLead === undefined ? {} : { isTeamLead: r.teamLead }),
        ...(r.admin === undefined ? {} : { isAdmin: r.admin }),
        active: true,
      });

      for (const row of diff.add) {
        const p = await tx.person.create({
          data: { ...fields(row), ...foodFromRow(undefined, row), displayName: row.name, email: row.email, ...(row.kind === "MENTOR" ? { approvedBy: "Roster import", approvedAt: now } : {}) },
        });
        await setMemberships(p.id, row);
        await audit(tx, { actorId, entityType: "Person", entityId: p.id, action: "roster-add", after: { ...fields(row), memberships: membershipsOf(row) } });
      }
      const touched = new Map<string, RosterRow>();
      for (const u of diff.update) touched.set(u.person.id, u.row);
      for (const r of diff.reactivate) touched.set(r.person.id, r.row);
      for (const [id, row] of touched) {
        const before = await tx.person.findUniqueOrThrow({ where: { id } });
        await tx.person.update({
          where: { id },
          data: { ...fields(row, before.nameChosen), ...foodFromRow(before, row), ...(row.kind === "MENTOR" && !before.approvedAt ? { approvedBy: "Roster import", approvedAt: now } : {}) },
        });
        await setMemberships(id, row);
        await audit(tx, {
          actorId,
          entityType: "Person",
          entityId: id,
          action: before.active ? "roster-update" : "roster-reactivate",
          before: { displayName: before.displayName, kind: before.kind, isPlanner: before.isPlanner, isMealCoordinator: before.isMealCoordinator, isTeamLead: before.isTeamLead, isAdmin: before.isAdmin, active: before.active },
          after: { ...fields(row), memberships: membershipsOf(row) },
        });
      }

      let signupsDropped = 0;
      const touchedShifts = new Set<string>();
      // People who can no longer sign up: deactivated, or now volunteers.
      const becameVolunteer = [...touched].filter(([, row]) => row.kind === "VOLUNTEER").map(([id]) => current.find((p) => p.id === id)!);
      for (const p of diff.deactivate) {
        await tx.person.update({ where: { id: p.id }, data: { active: false } });
        await audit(tx, { actorId, entityType: "Person", entityId: p.id, action: "roster-deactivate", before: { active: true }, after: { active: false } });
      }
      for (const p of [...diff.deactivate, ...becameVolunteer]) {
        const upcoming = await tx.signup.findMany({ where: { personId: p.id, status: "PLANNED", shift: { startsAt: { gt: now } } } });
        for (const s of upcoming) {
          await tx.signup.update({
            where: { id: s.id },
            data: { status: "DROPPED", reason: null, reasonNote: "Removed from the roster", droppedAt: now },
          });
          await audit(tx, { actorId, entityType: "Signup", entityId: s.id, action: "drop-roster", before: s });
          if (p.kind === "MENTOR") touchedShifts.add(s.shiftId);
          signupsDropped++;
        }
      }

      // Someone moved off a subteam keeps their upcoming signups, under their new primary
      // subteam, so by-subteam counts stay right.
      for (const [id, row] of touched) {
        if (!row.primarySubteam || keepsOwnSubteams(id, row)) continue;
        const mine = membershipsOf(row).map((m) => subteams.get(m.subteam)!);
        const moved = await tx.signup.updateMany({
          where: { personId: id, status: "PLANNED", shift: { startsAt: { gt: now }, seasonId: input.seasonId }, subteamId: { notIn: mine } },
          data: { subteamId: subteams.get(row.primarySubteam)! },
        });
        if (moved.count) {
          await audit(tx, { actorId, entityType: "Person", entityId: id, action: "roster-rehome-signups", after: { count: moved.count, subteam: row.primarySubteam } });
        }
      }

      let shiftsLeftShort = 0;
      for (const shiftId of touchedShifts) {
        const shift = await tx.shift.findUniqueOrThrow({ where: { id: shiftId }, include: { season: true } });
        if (shift.status !== "OPEN") continue;
        const mentors = await tx.signup.count({
          where: { shiftId, status: { in: ["PLANNED", "ATTENDED"] }, person: { kind: "MENTOR", active: true } },
        });
        if (mentors < shift.season.minMentorsPerShift) shiftsLeftShort++;
      }

      const summary = {
        added: diff.add.length,
        updated: diff.update.length,
        reactivated: diff.reactivate.length,
        deactivated: diff.deactivate.length,
        signupsDropped,
        shiftsLeftShort,
      };
      await audit(tx, { actorId, entityType: "Season", entityId: input.seasonId, action: "roster-import", after: summary });
      return summary;
    },
    { timeout: 120_000, maxWait: 10_000 },
  );
}
