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
import { dropAlert, twoMentorAlert } from "@/lib/slack/messages";
import { plannersWebhook } from "@/lib/app-settings";
import { appUrl, sendSlack, type SlackMessage } from "@/lib/slack/send";
import { mentorShortPush, subteamDropPush, type PushMessage } from "@/lib/push/messages";
import { sendPush, type Recipients } from "@/lib/push/send";
import type { PushTopic } from "@/generated/prisma/enums";
import { atCap, capMessage, targetsOf } from "@/lib/rules/targets";
import { refuseShift, refuseSignup, type Reason } from "./policy";
import { invalidSlots, planRepeat, type RepeatPlan, type Slot } from "./repeat";

type Tx = Prisma.TransactionClient;

export interface Actor {
  id: string;
  /** True only when the caller has already checked planner rights. */
  asPlanner: boolean;
}

export type ChangeResult =
  | { ok: true; message: string; count?: number }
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

async function run(fn: (tx: Tx, notify: Notify) => Promise<string | { message: string; count: number }>): Promise<ChangeResult> {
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
 * has its cap of members on the shift warns. Members only; mentors never count. Not a block.
 */
async function capWarnings(
  tx: Tx,
  person: { id: string; kind: string },
  shiftId: string,
  subteamId: string,
): Promise<Warning[]> {
  if (person.kind !== "MEMBER") return [];
  const subteam = await tx.subteam.findUnique({ where: { id: subteamId } });
  const targets = subteam ? targetsOf(subteam) : null;
  if (!subteam || !targets) return [];
  const members = await tx.signup.count({
    where: {
      shiftId,
      subteamId,
      personId: { not: person.id },
      status: { in: ["PLANNED", "ATTENDED"] },
      person: { kind: "MEMBER", active: true },
    },
  });
  if (!atCap(members, targets)) return [];
  return [{ rule: "SUBTEAM_CAP", message: capMessage(subteam.name, members), scope: shiftId, shortBy: members - targets.cap + 1 }];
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
 * - to the subteam's channel (planners' if it has none), every drop, naming its leads, and
 *   marked as a late drop when within the late-drop window (24 h) of the start;
 * - to planners, when a mentor's drop leaves the shift with fewer than the minimum mentors.
 * Never includes the reason or note. Call inside the transaction, after the update.
 */
async function dropAlerts(tx: Tx, signupId: string, now: Date, notify: Notify) {
  const s = await tx.signup.findUniqueOrThrow({
    where: { id: signupId },
    include: {
      person: { select: { displayName: true, kind: true, active: true } },
      subteam: { select: { name: true, slackWebhookUrl: true } },
      shift: { include: { season: true } },
    },
  });
  const shift = s.shift;
  if (shift.status !== "OPEN" || shift.startsAt.getTime() <= now.getTime()) return;
  if (!afterDeadline(shift.season, now)) return;
  const min = shift.season.minMentorsPerShift;

  if (s.person.kind === "MENTOR" && s.person.active) {
    const after = await tx.signup.count({
      where: { shiftId: shift.id, status: { in: ["PLANNED", "ATTENDED"] }, person: { kind: "MENTOR", active: true } },
    });
    if (after < min) {
      notify({
        webhook: await plannersWebhook(),
        text: twoMentorAlert({ shift, mentors: after, min, droppedBy: s.person.displayName, appUrl: appUrl(), shiftId: shift.id }),
      });
      notify({ topic: "MENTOR_SHORT", to: { planners: true }, message: mentorShortPush({ shift, mentors: after, min, droppedBy: s.person.displayName, shiftId: shift.id }) });
    }
  }

  const hoursBefore = (shift.startsAt.getTime() - now.getTime()) / 3_600_000;
  {
    const leads = await tx.subteamMembership.findMany({
      where: { subteamId: s.subteamId, role: { in: ["LEAD", "ASSISTANT_LEAD", "LEAD_MENTOR"] }, person: { active: true } },
      select: { personId: true, person: { select: { displayName: true } } },
      orderBy: { role: "asc" },
    });
    const late = hoursBefore <= shift.season.lateDropWindowHours ? hoursBefore : null;
    notify({
      topic: "SUBTEAM_DROP",
      to: { personIds: leads.map((l) => l.personId), except: s.personId },
      message: subteamDropPush({ shift, personName: s.person.displayName, subteamName: s.subteam.name, hoursBefore: late, shiftId: shift.id }),
    });
    notify({
      webhook: s.subteam.slackWebhookUrl ?? (await plannersWebhook()),
      text: dropAlert({
        shift,
        personName: s.person.displayName,
        subteamName: s.subteam.name,
        hoursBefore: late,
        leadNames: leads.map((l) => l.person.displayName),
        appUrl: appUrl(),
        shiftId: shift.id,
      }),
    });
  }
}

// --- Changes --------------------------------------------------------------------------------

export function addSignup(
  actor: Actor,
  input: { personId: string; shiftId: string; subteamId: string; confirmed?: boolean },
  now: Date = new Date(),
): Promise<ChangeResult> {
  if (!actor.asPlanner && input.personId !== actor.id) return Promise.resolve({ ok: false, message: "You can only sign yourself up." });
  return run(async (tx) => {
    const [person, shift] = await Promise.all([loadPerson(tx, input.personId), loadShift(tx, input.shiftId)]);
    const existing = await tx.signup.findUnique({ where: { personId_shiftId: { personId: person.id, shiftId: shift.id } } });
    const refusal = refuseSignup(
      { kind: person.kind, active: person.active, subteams: person.memberships.map((m) => m.subteam) },
      shift,
      input.subteamId,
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
      await capWarnings(tx, person, shift.id, input.subteamId),
    );

    const data = { subteamId: input.subteamId, status: "PLANNED" as const, reason: null, reasonNote: null, droppedAt: null, createdById: actor.id };
    const saved = existing
      ? await tx.signup.update({ where: { id: existing.id }, data })
      : await tx.signup.create({ data: { ...data, personId: person.id, shiftId: shift.id } });
    await audit(tx, {
      actorId: actor.id,
      entityType: "Signup",
      entityId: saved.id,
      action: existing ? "re-signup" : "signup",
      before: existing ?? undefined,
      after: saved,
    });
    return "Signed up.";
  });
}

async function loadOwnSignup(tx: Tx, actor: Actor, signupId: string) {
  const signup = await tx.signup.findUnique({ where: { id: signupId }, include: { shift: { include: { season: true } } } });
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

/** Sign up under a different one of the person's subteams. Not an absence, so no reason. */
export function changeSubteam(
  actor: Actor,
  input: { signupId: string; subteamId: string; confirmed?: boolean },
  now: Date = new Date(),
): Promise<ChangeResult> {
  return run(async (tx) => {
    const signup = await loadOwnSignup(tx, actor, input.signupId);
    if (signup.status !== "PLANNED") throw new Refusal("This signup is not active.");
    const shiftProblem = refuseShift(signup.shift, now);
    if (shiftProblem) throw new Refusal(shiftProblem);
    const person = await loadPerson(tx, signup.personId);
    if (!person.memberships.some((m) => m.subteam.id === input.subteamId && m.subteam.seasonId === signup.shift.seasonId)) {
      throw new Refusal("Pick one of the person's own subteams.");
    }
    if (input.subteamId === signup.subteamId) return "No change.";
    const cap = await capWarnings(tx, person, signup.shiftId, input.subteamId);
    if (cap.length && !input.confirmed) throw new NeedsConfirm(cap);
    const after = await tx.signup.update({ where: { id: signup.id }, data: { subteamId: input.subteamId } });
    const { shift: _s, ...before } = signup;
    await audit(tx, { actorId: actor.id, entityType: "Signup", entityId: signup.id, action: "change-subteam", before, after });
    return "Subteam changed.";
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
    select: { shiftId: true, status: true },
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
 * Dates a repeat would add where the member's subteam is already at its cap:
 * Repeat weekly still adds them and lists them. Members only.
 */
async function overCapDates(
  db: Tx | typeof prisma,
  person: { id: string; kind: string },
  toAdd: RepeatPlan["toAdd"],
): Promise<OverCap[]> {
  if (person.kind !== "MEMBER" || toAdd.length === 0) return [];
  const subteams = (
    await db.subteam.findMany({
      where: { id: { in: [...new Set(toAdd.map((a) => a.subteamId))] } },
      select: { id: true, name: true, memberMin: true, memberGoal: true, memberOptimal: true, memberCap: true },
    })
  ).flatMap((s) => {
    const targets = targetsOf(s);
    return targets ? [{ ...s, targets }] : [];
  });
  if (subteams.length === 0) return [];
  const counts = await db.signup.groupBy({
    by: ["shiftId", "subteamId"],
    where: {
      shiftId: { in: toAdd.map((a) => a.shiftId) },
      subteamId: { in: subteams.map((s) => s.id) },
      personId: { not: person.id },
      status: { in: ["PLANNED", "ATTENDED"] },
      person: { kind: "MEMBER", active: true },
    },
    _count: { _all: true },
  });
  return toAdd.flatMap((a) => {
    const s = subteams.find((t) => t.id === a.subteamId);
    const members = counts.find((c) => c.shiftId === a.shiftId && c.subteamId === a.subteamId)?._count._all ?? 0;
    return s && atCap(members, s.targets) ? [{ localDate: a.localDate, shiftId: a.shiftId, subteamName: s.name, members }] : [];
  });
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
    if (input.slots.some((s) => !subteams.some((t) => t.id === s.subteamId && t.seasonId === input.seasonId))) {
      throw new Refusal("Pick one of the person's own subteams for each weekly shift.");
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
      const refusal = refuseSignup(policyPerson, { ...s, seasonId: input.seasonId }, a.subteamId, null, now);
      if (refusal) throw new Refusal(refusal);
    }
    const created = await tx.signup.createManyAndReturn({
      data: plan.toAdd.map((a) => ({ personId: person.id, shiftId: a.shiftId, subteamId: a.subteamId, createdById: actor.id })),
    });
    for (const c of created) {
      await audit(tx, { actorId: actor.id, entityType: "Signup", entityId: c.id, action: "signup-repeat", after: c });
    }
    return { message: `Added ${created.length} shifts.`, count: created.length };
  });
}
