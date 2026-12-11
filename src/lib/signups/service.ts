import "server-only";
/**
 * Signup changes, shared by the self-service actions and the planner's edits. Every change
 * re-checks the blocking policy inside a transaction and writes an audit row. Signup rows are
 * never deleted: status moves PLANNED -> DROPPED (and back to PLANNED on a re-signup).
 *
 * Planner edits also compute the rules the edit newly breaks; the planner must confirm them
 * before the edit is saved.
 */
import type { Prisma } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { warningsForEdit } from "@/lib/rules/edit-warnings";
import type { RuleShift, RuleSignup, Warning } from "@/lib/rules/types";
import { weekOf, type WeeklyPerson } from "@/lib/rules/weekly";
import { addDays, formatDateOnly, isDateOnly, parseDateOnly } from "@/lib/dates";
import { bulkDropAlert, dropAlert, twoMentorAlert } from "@/lib/slack/messages";
import { plannersWebhook } from "@/lib/app-settings";
import { appUrl, sendSlack, type SlackMessage } from "@/lib/slack/send";
import { mentorShortPush, subteamBulkDropPush, subteamDropPush, type PushMessage } from "@/lib/push/messages";
import { sendPush, type Recipients } from "@/lib/push/send";
import type { PushTopic } from "@/generated/prisma/enums";
import { atCap, capMessage, targetsOf } from "@/lib/rules/targets";
import { refuseShift, refuseSignup, type Reason } from "./policy";
import { cleanSubteamPicks, EXTRA_SUBTEAMS, setSignupSubteams, subteamIdsOf, underSubteam } from "./subteams";
import { invalidSlots, planRepeat, planStop, stopCounts, type RepeatPlan, type Slot, type StopPlan } from "./repeat";

type Tx = Prisma.TransactionClient;

export interface Actor {
  id: string;
  /** True only when the caller has already checked planner rights. */
  asPlanner: boolean;
}

export type ChangeResult =
  | { ok: true; message: string; count?: number; runId?: string; signupId?: string }
  | { ok: false; message: string }
  | { ok: false; warnings: Warning[] };

const LEAD_ROLES = ["LEAD", "ASSISTANT_LEAD"] as const;

/** Raised inside a transaction to roll it back with a message for the person. */
class Refusal extends Error {}
class NeedsConfirm extends Error {
  constructor(public warnings: Warning[]) {
    super("needs confirmation");
  }
}

/**
 * Runs one change in a transaction at the database's default isolation (read committed).
 * Correctness under concurrency comes from constraints and conditional updates, not from
 * serializable isolation, which fails most of a signup rush with false conflicts:
 *  - one signup per person per shift: unique constraint (a double tap gets P2002);
 *  - a drop updates only a row still in the expected state, and checks that exactly one row
 *    changed.
 * Deadlocks and write conflicts are retried a few times.
 */
interface PushJob {
  topic: PushTopic;
  to: Recipients;
  message: PushMessage;
}
type Notify = (m: SlackMessage | PushJob) => void;

async function run(
  fn: (tx: Tx, notify: Notify) => Promise<string | { message: string; count?: number; runId?: string; signupId?: string }>,
): Promise<ChangeResult> {
  for (let attempt = 1; ; attempt++) {
    // Slack messages and pushes wait here until the change is saved; a retried attempt starts empty.
    const outbox: (SlackMessage | PushJob)[] = [];
    try {
      const result = await prisma.$transaction((tx) => fn(tx, (m) => outbox.push(m)), { timeout: 20_000 });
      const pushes = outbox.filter((m): m is PushJob => "topic" in m);
      await Promise.all([
        sendSlack(outbox.filter((m): m is SlackMessage => !("topic" in m))),
        ...pushes.map((p) => sendPush(p.topic, p.to, p.message)),
      ]);
      return typeof result === "string" ? { ok: true, message: result } : { ok: true, ...result };
    } catch (e) {
      if (e instanceof Refusal) return { ok: false, message: e.message };
      if (e instanceof NeedsConfirm) return { ok: false, warnings: e.warnings };
      const code = (e as { code?: string }).code;
      if (code === "P2002") return { ok: false, message: "Already done: someone (maybe you, with a double tap) got there first." };
      if (code === "P2034" && attempt < 4) {
        await new Promise((r) => setTimeout(r, 20 * attempt + Math.random() * 40));
        continue;
      }
      if (code === "P2034") return { ok: false, message: "Someone else changed this at the same moment. Try again." };
      throw e;
    }
  }
}

async function loadPerson(tx: Tx, personId: string) {
  const person = await tx.person.findUnique({
    where: { id: personId },
    include: { memberships: { include: { subteam: { select: { id: true, seasonId: true, name: true } } } } },
  });
  if (!person) throw new Refusal("That person is not on the roster.");
  return person;
}

async function loadShift(tx: Tx, shiftId: string) {
  const shift = await tx.shift.findUnique({ where: { id: shiftId }, include: { season: true } });
  if (!shift) throw new Refusal("That shift no longer exists.");
  return shift;
}

/**
 * For the planner's warning: everything the rules need for these shifts' weeks — the weeks'
 * shifts, this person's signups in them, and everyone's signups on the affected shifts.
 */
async function ruleContext(tx: Tx, personId: string, shiftIds: string[]) {
  const affected = await tx.shift.findMany({ where: { id: { in: shiftIds } } });
  const weeks = [...new Set(affected.map((s) => weekOf(formatDateOnly(s.localDate))))];
  const seasonId = affected[0]?.seasonId;
  const weekShifts = await tx.shift.findMany({
    where: {
      seasonId,
      OR: weeks.map((w) => ({ localDate: { gte: parseDateOnly(w), lte: addDays(parseDateOnly(w), 6) } })),
    },
  });
  const signups = await tx.signup.findMany({
    where: { OR: [{ personId, shiftId: { in: weekShifts.map((s) => s.id) } }, { shiftId: { in: shiftIds } }] },
    include: { person: { select: { kind: true, active: true } } },
  });
  const shifts: RuleShift[] = weekShifts.map((s) => ({
    id: s.id,
    localDate: formatDateOnly(s.localDate),
    status: s.status,
  }));
  const ruleSignups: RuleSignup[] = signups.map((s) => ({
    personId: s.personId,
    personKind: s.person.kind,
    personActive: s.person.active,
    shiftId: s.shiftId,
    status: s.status,
  }));
  return { shifts, signups: ruleSignups };
}

/**
 * The subteam member cap: adding a member under a core subteam that already
 * has its cap of members on the shift warns, for each such subteam. Members only; mentors
 * never count. Not a block.
 */
async function capWarnings(
  tx: Tx,
  person: { id: string; kind: string },
  shiftId: string,
  subteamIds: string[],
): Promise<Warning[]> {
  if (person.kind !== "MEMBER") return [];
  const warnings: Warning[] = [];
  for (const subteamId of subteamIds) {
    const subteam = await tx.subteam.findUnique({ where: { id: subteamId } });
    const targets = subteam ? targetsOf(subteam) : null;
    if (!subteam || !targets) continue;
    const members = await tx.signup.count({
      where: {
        shiftId,
        ...underSubteam(subteamId),
        personId: { not: person.id },
        status: { in: ["PLANNED", "ATTENDED"] },
        person: { kind: "MEMBER", active: true },
      },
    });
    if (atCap(members, targets)) warnings.push({ rule: "SUBTEAM_CAP", message: capMessage(subteam.name, members), scope: shiftId, shortBy: members - targets.cap + 1 });
  }
  return warnings;
}

/**
 * Warnings before a change, confirmed with "Save anyway" (or "Sign up anyway"). A member is
 * warned only about the cap; a planner about every rule the edit breaks, the cap included.
 * A confirmed edit is saved and audited like any other.
 */
async function plannerWarnings(
  tx: Tx,
  actor: Actor,
  confirmed: boolean,
  person: Awaited<ReturnType<typeof loadPerson>>,
  season: { minMentorsPerShift: number; minShiftsPerWeek: number; leadMinShiftsPerWeek: number; maxShiftsPerWeek: number; requiredWeekdays: number[]; minCalendarShiftsForWeeklyCheck: number },
  affectedShiftIds: string[],
  change: (before: RuleSignup[]) => RuleSignup[],
  cap: Warning[] = [],
) {
  if (confirmed) return;
  if (!actor.asPlanner) {
    if (cap.length) throw new NeedsConfirm(cap);
    return;
  }
  const ctx = await ruleContext(tx, person.id, affectedShiftIds);
  const weekly: WeeklyPerson = {
    id: person.id,
    kind: person.kind,
    isLeadOrAssistant:
      person.kind === "MEMBER" && person.memberships.some((m) => (LEAD_ROLES as readonly string[]).includes(m.role)),
  };
  const warnings = warningsForEdit({
    person: weekly,
    shifts: ctx.shifts,
    before: ctx.signups,
    after: change(ctx.signups),
    affectedShiftIds,
    thresholds: season,
  });
  if (warnings.length || cap.length) throw new NeedsConfirm([...warnings, ...cap]);
}

function guardOwner(actor: Actor, signup: { personId: string }) {
  // People edit only their own signups; planners can edit anyone's.
  if (!actor.asPlanner && signup.personId !== actor.id) throw new Refusal("You can only change your own signups.");
}

/**
 * Whether a drop at `now` is after the signup deadline. Through the deadline a
 * drop needs no reason and nobody is notified; from then on a reason is required and Slack
 * messages go out.
 */
export function afterDeadline(season: { signupDeadline: Date }, now: Date): boolean {
  return now.getTime() > season.signupDeadline.getTime();
}

/**
 * Slack alerts for a signup that has just been dropped. Nothing at all through the signup deadline. From the day after:
 * - to each of the signup's subteams' channels (planners' if it has none), every drop, naming
 *   its leads, and marked as a late drop when within the late-drop window (24 h) of the start;
 * - to planners, when a mentor's drop leaves the shift with fewer than the minimum mentors.
 * Never includes the reason or note. Call inside the transaction, after the update.
 */
async function dropAlerts(tx: Tx, signupId: string, now: Date, notify: Notify) {
  const s = await tx.signup.findUniqueOrThrow({
    where: { id: signupId },
    include: {
      person: { select: { displayName: true, kind: true, active: true } },
      shift: { include: { season: true } },
      ...EXTRA_SUBTEAMS,
    },
  });
  const subteams = await tx.subteam.findMany({ where: { id: { in: subteamIdsOf(s) } }, select: { id: true, name: true, slackWebhookUrl: true } });
  const shift = s.shift;
  if (shift.status !== "OPEN" || shift.startsAt.getTime() <= now.getTime()) return;
  if (!afterDeadline(shift.season, now)) return;
  const min = shift.season.minMentorsPerShift;

  if (s.person.kind === "MENTOR" && s.person.active) await mentorShortAlert(tx, shift, min, s.person.displayName, notify);

  const hoursBefore = (shift.startsAt.getTime() - now.getTime()) / 3_600_000;
  const late = hoursBefore <= shift.season.lateDropWindowHours ? hoursBefore : null;
  const told = new Set<string>(); // a lead of two of the subteams gets one push
  for (const subteam of subteams) {
    const leads = await tx.subteamMembership.findMany({
      where: { subteamId: subteam.id, role: { in: ["LEAD", "ASSISTANT_LEAD", "LEAD_MENTOR"] }, person: { active: true } },
      select: { personId: true, person: { select: { displayName: true } } },
      orderBy: { role: "asc" },
    });
    notify({
      topic: "SUBTEAM_DROP",
      to: { personIds: leads.map((l) => l.personId).filter((id) => !told.has(id)), except: s.personId },
      message: subteamDropPush({ shift, personName: s.person.displayName, subteamName: subteam.name, hoursBefore: late, shiftId: shift.id }),
    });
    for (const l of leads) told.add(l.personId);
    notify({
      webhook: subteam.slackWebhookUrl ?? (await plannersWebhook()),
      text: dropAlert({
        shift,
        personName: s.person.displayName,
        subteamName: subteam.name,
        hoursBefore: late,
        leadNames: leads.map((l) => l.person.displayName),
        appUrl: appUrl(),
        shiftId: shift.id,
      }),
    });
  }
}

/**
 * To planners, after a mentor left `shift` (dropped, or removed by an undo): an alert when it
 * now has fewer than the minimum mentors. Call after the change, inside the transaction.
 */
async function mentorShortAlert(tx: Tx, shift: { id: string; name: string; localDate: Date; startLocal: string }, min: number, droppedBy: string, notify: Notify) {
  const after = await tx.signup.count({
    where: { shiftId: shift.id, status: { in: ["PLANNED", "ATTENDED"] }, person: { kind: "MENTOR", active: true } },
  });
  if (after >= min) return;
  notify({ webhook: await plannersWebhook(), text: twoMentorAlert({ shift, mentors: after, min, droppedBy, appUrl: appUrl(), shiftId: shift.id }) });
  notify({ topic: "MENTOR_SHORT", to: { planners: true }, message: mentorShortPush({ shift, mentors: after, min, droppedBy, shiftId: shift.id }) });
}

// --- Changes --------------------------------------------------------------------------------

/**
 * Signs someone up for a shift under one or more of their subteams (the first is the main
 * one). They count once on the shift and under each subteam.
 */
export function addSignup(
  actor: Actor,
  input: { personId: string; shiftId: string; subteamIds: string[]; confirmed?: boolean },
  now: Date = new Date(),
): Promise<ChangeResult> {
  if (!actor.asPlanner && input.personId !== actor.id) return Promise.resolve({ ok: false, message: "You can only sign yourself up." });
  const subteamIds = cleanSubteamPicks(input.subteamIds);
  return run(async (tx) => {
    const [person, shift] = await Promise.all([loadPerson(tx, input.personId), loadShift(tx, input.shiftId)]);
    const existing = await tx.signup.findUnique({ where: { personId_shiftId: { personId: person.id, shiftId: shift.id } }, include: EXTRA_SUBTEAMS });
    const refusal = refuseSignup(
      { kind: person.kind, active: person.active, subteams: person.memberships.map((m) => m.subteam) },
      shift,
      subteamIds,
      existing?.status ?? null,
      now,
    );
    if (refusal) throw new Refusal(refusal);

    await plannerWarnings(
      tx,
      actor,
      !!input.confirmed,
      person,
      shift.season,
      [shift.id],
      (before) => [
        ...before.filter((s) => !(s.personId === person.id && s.shiftId === shift.id)),
        { personId: person.id, personKind: person.kind, personActive: person.active, shiftId: shift.id, status: "PLANNED" },
      ],
      await capWarnings(tx, person, shift.id, subteamIds),
    );

    // A re-signup is its own choice: an undo of the run that first added the row leaves it alone.
    const data = { subteamId: subteamIds[0], status: "PLANNED" as const, reason: null, reasonNote: null, droppedAt: null, createdById: actor.id, repeatRunId: null };
    const saved = existing
      ? await tx.signup.update({ where: { id: existing.id }, data })
      : await tx.signup.create({ data: { ...data, personId: person.id, shiftId: shift.id } });
    await setSignupSubteams(tx, saved.id, subteamIds);
    await audit(tx, {
      actorId: actor.id,
      entityType: "Signup",
      entityId: saved.id,
      action: existing ? "re-signup" : "signup",
      before: existing ? withSubteams(existing) : undefined,
      after: { ...saved, subteamIds },
    });
    return { message: "Signed up.", signupId: saved.id };
  });
}

/** A signup for the audit log, with every subteam it is for instead of the join rows. */
function withSubteams<T extends { subteamId: string; extraSubteams: { subteamId: string }[] }>(s: T) {
  const { extraSubteams: _e, ...rest } = s;
  return { ...rest, subteamIds: subteamIdsOf(s) };
}

/** How long after signing up oneself the snackbar's Undo still takes it back. */
export const UNDO_SIGNUP_MINUTES = 10;

/**
 * Undo a signup just made (the snackbar after a one-tap sign-up): puts the row back as it
 * was, as if the sign-up never happened, so no drop is recorded and no reason is asked. Only
 * the person who signed up, within UNDO_SIGNUP_MINUTES, before the shift starts, and only
 * when nothing else changed the signup since. A mentor's undo after the deadline that leaves
 * the shift short tells planners, as a drop would.
 */
export function undoSignup(actor: Actor, input: { signupId: string }, now: Date = new Date()): Promise<ChangeResult> {
  return run(async (tx, notify) => {
    const signup = await loadOwnSignup(tx, actor, input.signupId);
    const last = await tx.auditLog.findFirst({
      where: { entityType: "Signup", entityId: signup.id },
      orderBy: { createdAt: "desc" },
      select: { action: true, actorId: true, before: true, createdAt: true },
    });
    const fresh = last && (last.action === "signup" || last.action === "re-signup") && last.actorId === actor.id;
    if (!fresh || signup.status !== "PLANNED") throw new Refusal("This signup changed since; use Drop instead.");
    if (now.getTime() - last.createdAt.getTime() > UNDO_SIGNUP_MINUTES * 60_000) throw new Refusal("Too late to undo; use Drop instead.");
    if (signup.shift.startsAt.getTime() <= now.getTime()) throw new Refusal("This shift has already started.");

    const { shift, ...current } = signup;
    if (last.action === "signup") {
      const removed = await tx.signup.deleteMany({ where: { id: signup.id, status: "PLANNED", updatedAt: signup.updatedAt } });
      if (removed.count !== 1) throw new Refusal("Someone changed this signup at the same moment. Try again.");
    } else {
      // A re-signup: back to the dropped row it replaced.
      const b = last.before as { subteamId: string; subteamIds?: string[]; status: "DROPPED"; reason: Reason | null; reasonNote: string | null; droppedAt: string | null; createdById: string; repeatRunId: string | null };
      const restored = await tx.signup.updateMany({
        where: { id: signup.id, status: "PLANNED", updatedAt: signup.updatedAt },
        data: {
          subteamId: b.subteamId,
          status: b.status,
          reason: b.reason,
          reasonNote: b.reasonNote,
          droppedAt: b.droppedAt ? new Date(b.droppedAt) : null,
          createdById: b.createdById,
          repeatRunId: b.repeatRunId,
        },
      });
      if (restored.count !== 1) throw new Refusal("Someone changed this signup at the same moment. Try again.");
      await setSignupSubteams(tx, signup.id, b.subteamIds?.length ? b.subteamIds : [b.subteamId]);
    }
    await audit(tx, { actorId: actor.id, entityType: "Signup", entityId: signup.id, action: "signup-undo", before: current });
    if (afterDeadline(shift.season, now)) {
      const person = await loadPerson(tx, signup.personId);
      if (person.kind === "MENTOR" && person.active) await mentorShortAlert(tx, shift, shift.season.minMentorsPerShift, person.displayName, notify);
    }
    return "Sign-up undone.";
  });
}

async function loadOwnSignup(tx: Tx, actor: Actor, signupId: string) {
  const signup = await tx.signup.findUnique({ where: { id: signupId }, include: { shift: { include: { season: true } }, ...EXTRA_SUBTEAMS } });
  if (!signup) throw new Refusal("That signup no longer exists.");
  guardOwner(actor, signup);
  return signup;
}

export function dropSignup(
  actor: Actor,
  input: { signupId: string; reason: Reason | null; note: string | null; confirmed?: boolean },
  now: Date = new Date(),
): Promise<ChangeResult> {
  return run(async (tx, notify) => {
    const signup = await loadOwnSignup(tx, actor, input.signupId);
    if (signup.status !== "PLANNED") throw new Refusal("This signup is not active.");
    if (signup.shift.startsAt.getTime() <= now.getTime()) throw new Refusal("This shift has already started.");
    // Through the deadline no reason is asked; from the day after, sick or conflict is
    // required (running late is its own action that keeps the shift).
    const late = afterDeadline(signup.shift.season, now);
    if (late && input.reason !== "SICK" && input.reason !== "CONFLICT") throw new Refusal("Pick a reason: sick or conflict.");
    const reason = late ? input.reason : null;
    const note = late ? input.note : null;
    const person = await loadPerson(tx, signup.personId);

    await plannerWarnings(tx, actor, !!input.confirmed, person, signup.shift.season, [signup.shiftId], (before) =>
      before.map((s) => (s.personId === person.id && s.shiftId === signup.shiftId ? { ...s, status: "DROPPED" } : s)),
    );

    const changed = await tx.signup.updateMany({
      where: { id: signup.id, status: "PLANNED" },
      data: { status: "DROPPED", reason, reasonNote: note, droppedAt: now },
    });
    if (changed.count !== 1) throw new Refusal("This signup is not active.");
    const after = await tx.signup.findUniqueOrThrow({ where: { id: signup.id } });
    const { shift: _s, ...before } = signup;
    await audit(tx, { actorId: actor.id, entityType: "Signup", entityId: signup.id, action: "drop", before, after });
    await dropAlerts(tx, signup.id, now, notify);

    return "Dropped.";
  });
}

/** "Running late": keeps the signup and marks it late. Allowed until the shift ends. */
export function markLate(
  actor: Actor,
  input: { signupId: string; note: string | null },
  now: Date = new Date(),
): Promise<ChangeResult> {
  return run(async (tx) => {
    const signup = await loadOwnSignup(tx, actor, input.signupId);
    if (signup.status !== "PLANNED") throw new Refusal("This signup is not active.");
    if (signup.shift.endsAt.getTime() <= now.getTime()) throw new Refusal("This shift has ended.");
    if (signup.shift.status === "CANCELLED") throw new Refusal("This shift is cancelled.");
    const after = await tx.signup.update({ where: { id: signup.id }, data: { reason: "LATE", reasonNote: input.note } });
    const { shift: _s, ...before } = signup;
    await audit(tx, { actorId: actor.id, entityType: "Signup", entityId: signup.id, action: "late", before, after });
    return "Marked as running late.";
  });
}

/**
 * Change which of the person's subteams a signup is for (one or more). Not an absence, so no
 * reason and nobody is told. Warns about the cap only for subteams newly added.
 */
export function changeSubteams(
  actor: Actor,
  input: { signupId: string; subteamIds: string[]; confirmed?: boolean },
  now: Date = new Date(),
): Promise<ChangeResult> {
  const subteamIds = cleanSubteamPicks(input.subteamIds);
  if (subteamIds.length === 0) return Promise.resolve({ ok: false, message: "Pick at least one subteam." });
  return run(async (tx) => {
    const signup = await loadOwnSignup(tx, actor, input.signupId);
    const current = subteamIdsOf(signup);
    if (signup.status !== "PLANNED") throw new Refusal("This signup is not active.");
    const shiftProblem = refuseShift(signup.shift, now);
    if (shiftProblem) throw new Refusal(shiftProblem);
    const person = await loadPerson(tx, signup.personId);
    const own = (id: string) => person.memberships.some((m) => m.subteam.id === id && m.subteam.seasonId === signup.shift.seasonId);
    if (!subteamIds.every(own)) throw new Refusal("Pick only the person's own subteams.");
    if (subteamIds.join() === current.join()) return "No change.";
    const cap = await capWarnings(tx, person, signup.shiftId, subteamIds.filter((id) => !current.includes(id)));
    if (cap.length && !input.confirmed) throw new NeedsConfirm(cap);
    await setSignupSubteams(tx, signup.id, subteamIds);
    const after = await tx.signup.findUniqueOrThrow({ where: { id: signup.id } });
    const { shift: _s, ...before } = signup;
    await audit(tx, { actorId: actor.id, entityType: "Signup", entityId: signup.id, action: "change-subteam", before: withSubteams(before), after: { ...after, subteamIds } });
    return subteamIds.length > 1 ? "Subteams changed." : "Subteam changed.";
  });
}

// --- Repeat weekly ----------------------

/** Everything planRepeat needs, read from the database. */
async function repeatInputs(db: Tx | typeof prisma, personId: string, seasonId: string, from: string) {
  const fromDate = parseDateOnly(from);
  const [season, templates, shifts, specialDates] = await Promise.all([
    db.season.findUniqueOrThrow({ where: { id: seasonId } }),
    db.shiftTemplate.findMany({ where: { seasonId } }),
    db.shift.findMany({ where: { seasonId, localDate: { gte: fromDate } } }),
    db.specialDate.findMany({ where: { seasonId, date: { gte: fromDate } } }),
  ]);
  const mySignups = await db.signup.findMany({
    where: { personId, shiftId: { in: shifts.map((s) => s.id) } },
    select: { id: true, shiftId: true, status: true, subteamId: true },
  });
  return {
    season,
    templates,
    shifts: shifts.map((s) => ({ id: s.id, templateId: s.templateId, localDate: formatDateOnly(s.localDate), status: s.status, startsAt: s.startsAt, startLocal: s.startLocal, endLocal: s.endLocal })),
    specialDates: specialDates.map((s) => ({ date: formatDateOnly(s.date), type: s.type, label: s.label })),
    mySignups,
  };
}

export interface OverCap {
  localDate: string;
  shiftId: string;
  subteamName: string;
  members: number;
}

/**
 * Dates a repeat would add where one of the member's subteams is already at its cap (one entry
 * per subteam): Repeat weekly still adds them and lists them. Members only.
 */
async function overCapDates(
  db: Tx | typeof prisma,
  person: { id: string; kind: string },
  toAdd: RepeatPlan["toAdd"],
): Promise<OverCap[]> {
  if (person.kind !== "MEMBER" || toAdd.length === 0) return [];
  const subteams = (
    await db.subteam.findMany({
      where: { id: { in: [...new Set(toAdd.flatMap((a) => a.subteamIds))] } },
      select: { id: true, name: true, memberMin: true, memberGoal: true, memberOptimal: true, memberCap: true },
    })
  ).flatMap((s) => {
    const targets = targetsOf(s);
    return targets ? [{ ...s, targets }] : [];
  });
  if (subteams.length === 0) return [];
  const others = await db.signup.findMany({
    where: {
      shiftId: { in: toAdd.map((a) => a.shiftId) },
      personId: { not: person.id },
      status: { in: ["PLANNED", "ATTENDED"] },
      person: { kind: "MEMBER", active: true },
    },
    select: { shiftId: true, subteamId: true, ...EXTRA_SUBTEAMS },
  });
  const counts = new Map<string, number>();
  for (const o of others) for (const id of subteamIdsOf(o)) counts.set(`${o.shiftId}/${id}`, (counts.get(`${o.shiftId}/${id}`) ?? 0) + 1);
  return toAdd.flatMap((a) =>
    a.subteamIds.flatMap((id) => {
      const s = subteams.find((t) => t.id === id);
      const members = counts.get(`${a.shiftId}/${id}`) ?? 0;
      return s && atCap(members, s.targets) ? [{ localDate: a.localDate, shiftId: a.shiftId, subteamName: s.name, members }] : [];
    }),
  );
}

/** The repeat-weekly preview. Read-only. */
export async function previewRepeat(
  personId: string,
  seasonId: string,
  slots: Slot[],
  from: string,
  now: Date = new Date(),
): Promise<RepeatPlan & { invalid: number; overCap: OverCap[] }> {
  const inp = await repeatInputs(prisma, personId, seasonId, from);
  const bad = invalidSlots(slots, inp.templates);
  const plan = planRepeat({
    slots: slots.filter((s) => !bad.includes(s)),
    templates: inp.templates,
    shifts: inp.shifts,
    specialDates: inp.specialDates,
    mySignups: inp.mySignups,
    from,
    seasonEnd: formatDateOnly(inp.season.endDate),
    now,
  });
  const person = await prisma.person.findUniqueOrThrow({ where: { id: personId }, select: { id: true, kind: true } });
  return { ...plan, invalid: bad.length, overCap: await overCapDates(prisma, person, plan.toAdd) };
}

/**
 * Adds every planned signup. Recomputes inside the transaction (the preview is never
 * trusted), checks each one with the signup policy, and audits each signup.
 */
export function applyRepeat(
  actor: Actor,
  input: { personId: string; seasonId: string; slots: Slot[]; from: string },
  now: Date = new Date(),
): Promise<ChangeResult> {
  if (!actor.asPlanner && input.personId !== actor.id) return Promise.resolve({ ok: false, message: "You can only sign yourself up." });
  if (input.slots.length === 0) return Promise.resolve({ ok: false, message: "Pick at least one weekly shift." });
  if (!isDateOnly(input.from)) return Promise.resolve({ ok: false, message: "Pick the week to start from." });
  return run(async (tx) => {
    const person = await loadPerson(tx, input.personId);
    const inp = await repeatInputs(tx, person.id, input.seasonId, input.from);
    // For oneself only through the signup deadline; planners keep it.
    if (!actor.asPlanner && afterDeadline(inp.season, now)) {
      throw new Refusal("Repeat weekly closed at the signup deadline. Add or change single shifts on Sign up.");
    }
    if (invalidSlots(input.slots, inp.templates).length) throw new Refusal("One of those weekly shifts is not on the calendar.");
    const subteams = person.memberships.map((m) => m.subteam);
    const own = (id: string) => subteams.some((t) => t.id === id && t.seasonId === input.seasonId);
    if (input.slots.some((s) => s.subteamIds.length === 0 || !s.subteamIds.every(own))) {
      throw new Refusal("Pick the person's own subteams for each weekly shift.");
    }
    const plan = planRepeat({
      slots: input.slots,
      templates: inp.templates,
      shifts: inp.shifts,
      specialDates: inp.specialDates,
      mySignups: inp.mySignups,
      from: input.from,
      seasonEnd: formatDateOnly(inp.season.endDate),
      now,
    });
    if (plan.toAdd.length === 0) return "Nothing to add: you already have every one of those shifts.";
    const policyPerson = { kind: person.kind, active: person.active, subteams };
    const shiftById = new Map(inp.shifts.map((s) => [s.id, s]));
    for (const a of plan.toAdd) {
      const s = shiftById.get(a.shiftId)!;
      const refusal = refuseSignup(policyPerson, { ...s, seasonId: input.seasonId }, a.subteamIds, null, now);
      if (refusal) throw new Refusal(refusal);
    }
    // The run is kept so it can be undone: its signups point back at it.
    const repeatRun = await tx.repeatRun.create({ data: { personId: person.id, seasonId: input.seasonId, added: plan.toAdd.length } });
    const created = await tx.signup.createManyAndReturn({
      data: plan.toAdd.map((a) => ({ personId: person.id, shiftId: a.shiftId, subteamId: a.subteamIds[0], createdById: actor.id, repeatRunId: repeatRun.id })),
    });
    const idsFor = new Map(plan.toAdd.map((a) => [a.shiftId, a.subteamIds]));
    const extras = created.flatMap((c) => idsFor.get(c.shiftId)!.slice(1).map((subteamId) => ({ signupId: c.id, subteamId })));
    if (extras.length) await tx.signupSubteam.createMany({ data: extras });
    for (const c of created) {
      await audit(tx, { actorId: actor.id, entityType: "Signup", entityId: c.id, action: "signup-repeat", after: { ...c, subteamIds: idsFor.get(c.shiftId) } });
    }
    return { message: `Added ${created.length} shifts.`, count: created.length, runId: repeatRun.id };
  });
}

// --- Undo and Stop repeating -----------------------------------------------------------------

/** What an undo of this run would remove now: its signups still planned on shifts that have not started. */
function undoableWhere(runId: string, now: Date) {
  return { repeatRunId: runId, status: "PLANNED" as const, shift: { startsAt: { gt: now } } };
}

/**
 * The person's latest Repeat weekly run that can still be undone, with how many signups an
 * undo would remove. Null when there is none, or when it would remove nothing.
 */
export async function lastUndoableRun(personId: string, seasonId: string, now: Date = new Date()) {
  const r = await prisma.repeatRun.findFirst({
    where: { personId, seasonId, undoneAt: null },
    orderBy: { createdAt: "desc" },
    select: { id: true, createdAt: true },
  });
  if (!r) return null;
  const count = await prisma.signup.count({ where: undoableWhere(r.id, now) });
  return count ? { id: r.id, createdAt: r.createdAt, count } : null;
}

/** How many signups an undo of this run would remove, or null when the run is not this person's or already undone. */
export async function undoableCount(runId: string, personId: string, now: Date = new Date()): Promise<number | null> {
  const r = await prisma.repeatRun.findUnique({ where: { id: runId }, select: { personId: true, undoneAt: true } });
  if (!r || r.personId !== personId || r.undoneAt) return null;
  return prisma.signup.count({ where: undoableWhere(runId, now) });
}

/**
 * Undoes one Repeat weekly run: removes its signups as if they never happened, so no drop is
 * recorded and nobody hears of a drop. Leaves alone the ones already dropped, re-signed or
 * attended, and shifts that have started. For oneself only through the signup deadline (the
 * same window as Repeat weekly); planners any time. After the deadline a mentor's undo can
 * still leave a shift short, and planners hear of that as they would of a drop.
 */
export function undoRepeat(actor: Actor, input: { runId: string }, now: Date = new Date()): Promise<ChangeResult> {
  return run(async (tx, notify) => {
    const r = await tx.repeatRun.findUnique({ where: { id: input.runId }, include: { season: true } });
    if (!r) throw new Refusal("That Repeat weekly no longer exists.");
    guardOwner(actor, r);
    if (r.undoneAt) throw new Refusal("Already undone.");
    const late = afterDeadline(r.season, now);
    if (!actor.asPlanner && late) throw new Refusal("Undo closed at the signup deadline. Stop repeating drops the shifts instead.");
    const signups = await tx.signup.findMany({ where: undoableWhere(r.id, now), include: { shift: true } });
    if (signups.length) {
      const removed = await tx.signup.deleteMany({ where: { id: { in: signups.map((s) => s.id) }, status: "PLANNED" } });
      if (removed.count !== signups.length) throw new Refusal("Someone changed these shifts at the same moment. Try again.");
    }
    for (const { shift: _s, ...before } of signups) {
      await audit(tx, { actorId: actor.id, entityType: "Signup", entityId: before.id, action: "signup-repeat-undo", before });
    }
    await tx.repeatRun.update({ where: { id: r.id }, data: { undoneAt: now } });
    if (late && signups.length) {
      const person = await loadPerson(tx, r.personId);
      if (person.kind === "MENTOR" && person.active) {
        for (const s of signups) await mentorShortAlert(tx, s.shift, r.season.minMentorsPerShift, person.displayName, notify);
      }
    }
    const n = signups.length;
    return { message: n ? `Removed ${n} shift${n === 1 ? "" : "s"}.` : "Nothing to undo: those shifts were already changed.", count: n };
  });
}

/** From the day before in UTC, so tonight's shifts in any time zone are in; planStop keeps only ones not started. */
const stopFrom = (now: Date) => formatDateOnly(addDays(parseDateOnly(formatDateOnly(now)), -1));

/** For Stop repeating's picker: how many upcoming planned signups the person has on each weekly slot. */
export async function stopSlotCounts(personId: string, seasonId: string, now: Date = new Date()): Promise<Map<string, number>> {
  const inp = await repeatInputs(prisma, personId, seasonId, stopFrom(now));
  return stopCounts({ templates: inp.templates, shifts: inp.shifts, mySignups: inp.mySignups, now });
}

export interface StopPreview extends StopPlan {
  /** After the signup deadline a reason is asked and leads hear of the drops. */
  late: boolean;
  /** Shifts the drops would leave with fewer than the minimum mentors (mentors only). */
  short: { shiftId: string; localDate: string; slotKey: string; mentors: number; min: number }[];
}

/** Every planned signup on these slots, with the shifts each drop would leave short of mentors. Read-only. */
export async function previewStop(
  personId: string,
  seasonId: string,
  slots: { templateId: string; weekday: number }[],
  now: Date = new Date(),
): Promise<StopPreview> {
  const inp = await repeatInputs(prisma, personId, seasonId, stopFrom(now));
  const plan = planStop({ slots, templates: inp.templates, shifts: inp.shifts, mySignups: inp.mySignups, now });
  const person = await prisma.person.findUniqueOrThrow({ where: { id: personId }, select: { kind: true, active: true } });
  let short: StopPreview["short"] = [];
  if (person.kind === "MENTOR" && person.active && plan.toDrop.length) {
    const counts = await prisma.signup.groupBy({
      by: ["shiftId"],
      where: { shiftId: { in: plan.toDrop.map((d) => d.shiftId) }, status: { in: ["PLANNED", "ATTENDED"] }, person: { kind: "MENTOR", active: true } },
      _count: { _all: true },
    });
    const min = inp.season.minMentorsPerShift;
    short = plan.toDrop.flatMap((d) => {
      // The count includes this mentor's own signup.
      const mentors = (counts.find((c) => c.shiftId === d.shiftId)?._count._all ?? 1) - 1;
      return mentors < min ? [{ shiftId: d.shiftId, localDate: d.localDate, slotKey: d.slotKey, mentors, min }] : [];
    });
  }
  return { ...plan, late: afterDeadline(inp.season, now), short };
}

/**
 * Stop repeating: drops every planned signup the person has on these weekly slots from now on,
 * whoever added it. Open to the person even after the signup deadline, when, as for a single
 * drop, a reason is required; then each subteam's channel and leads get one message for the
 * batch, and planners an alert for each shift left short of mentors. Never the reason.
 */
export function stopRepeat(
  actor: Actor,
  input: { personId: string; seasonId: string; slots: { templateId: string; weekday: number }[]; reason: Reason | null; note?: string | null },
  now: Date = new Date(),
): Promise<ChangeResult> {
  if (!actor.asPlanner && input.personId !== actor.id) return Promise.resolve({ ok: false, message: "You can only change your own signups." });
  if (input.slots.length === 0) return Promise.resolve({ ok: false, message: "Pick at least one weekly shift." });
  return run(async (tx, notify) => {
    const person = await loadPerson(tx, input.personId);
    const inp = await repeatInputs(tx, person.id, input.seasonId, stopFrom(now));
    const late = afterDeadline(inp.season, now);
    if (late && input.reason !== "SICK" && input.reason !== "CONFLICT") throw new Refusal("Pick a reason: sick or conflict.");
    const reason = late ? input.reason : null;
    const note = late ? (input.note ?? null) : null;
    const plan = planStop({ slots: input.slots, templates: inp.templates, shifts: inp.shifts, mySignups: inp.mySignups, now });
    if (plan.toDrop.length === 0) return "Nothing to drop: none of those shifts are coming up.";
    const ids = plan.toDrop.map((d) => d.signupId);
    const before = await tx.signup.findMany({ where: { id: { in: ids } } });
    const changed = await tx.signup.updateMany({
      where: { id: { in: ids }, status: "PLANNED" },
      data: { status: "DROPPED", reason, reasonNote: note, droppedAt: now },
    });
    if (changed.count !== ids.length) throw new Refusal("Someone changed these shifts at the same moment. Try again.");
    const after = new Map((await tx.signup.findMany({ where: { id: { in: ids } }, include: EXTRA_SUBTEAMS })).map((s) => [s.id, s]));
    for (const b of before) {
      const a = after.get(b.id)!;
      await audit(tx, { actorId: actor.id, entityType: "Signup", entityId: b.id, action: "drop-repeat", before: b, after: withSubteams(a) });
    }

    if (late) {
      const shifts = new Map((await tx.shift.findMany({ where: { id: { in: plan.toDrop.map((d) => d.shiftId) } } })).map((s) => [s.id, s]));
      if (person.kind === "MENTOR" && person.active) {
        for (const d of plan.toDrop) await mentorShortAlert(tx, shifts.get(d.shiftId)!, inp.season.minMentorsPerShift, person.displayName, notify);
      }
      // One message per subteam for the whole batch, in date order; a signup for two subteams
      // is in both messages.
      const bySubteam = new Map<string, typeof plan.toDrop>();
      for (const d of plan.toDrop) {
        for (const subteamId of subteamIdsOf(after.get(d.signupId)!)) bySubteam.set(subteamId, [...(bySubteam.get(subteamId) ?? []), d]);
      }
      for (const [subteamId, drops] of bySubteam) {
        const subteam = await tx.subteam.findUniqueOrThrow({ where: { id: subteamId }, select: { name: true, slackWebhookUrl: true } });
        const leads = await tx.subteamMembership.findMany({
          where: { subteamId, role: { in: ["LEAD", "ASSISTANT_LEAD", "LEAD_MENTOR"] }, person: { active: true } },
          select: { personId: true, person: { select: { displayName: true } } },
          orderBy: { role: "asc" },
        });
        const list = drops.map((d) => shifts.get(d.shiftId)!);
        const hoursBeforeFirst = (list[0].startsAt.getTime() - now.getTime()) / 3_600_000;
        const lateWindow = hoursBeforeFirst <= inp.season.lateDropWindowHours ? hoursBeforeFirst : null;
        notify({
          topic: "SUBTEAM_DROP",
          to: { personIds: leads.map((l) => l.personId), except: person.id },
          message: subteamBulkDropPush({ shifts: list, personName: person.displayName, subteamName: subteam.name, late: lateWindow !== null, personId: person.id }),
        });
        notify({
          webhook: subteam.slackWebhookUrl ?? (await plannersWebhook()),
          text: bulkDropAlert({
            shifts: list,
            personName: person.displayName,
            subteamName: subteam.name,
            hoursBeforeFirst: lateWindow,
            leadNames: leads.map((l) => l.person.displayName),
            appUrl: appUrl(),
          }),
        });
      }
    }
    const n = ids.length;
    return { message: `Dropped ${n} shift${n === 1 ? "" : "s"}.`, count: n };
  });
}
