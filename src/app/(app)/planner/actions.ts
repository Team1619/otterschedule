"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/components/action-form";
import { audit } from "@/lib/audit";
import { applyGeneration, retireShifts } from "@/lib/calendar/apply";
import { validateSeason, validateSpecialDates, validateTemplate } from "@/lib/calendar/validate";
import { prisma } from "@/lib/db";
import { formatDateOnly, parseDateOnly, zonedTimeToUtc } from "@/lib/dates";
import { getActiveSeason } from "@/lib/season";
import { requirePlanner } from "@/lib/session";

// Every action re-checks planner rights on the server: hiding a page is not enough.

const NO_SEASON: ActionState = { ok: false, message: "No active season." };

// --- Season settings ---------------------------------------------------------

export async function updateSeason(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requirePlanner();
  const season = await getActiveSeason();
  if (!season) return NO_SEASON;

  const r = validateSeason({
    name: form.get("name"),
    kickoff: form.get("kickoff"),
    startDate: form.get("startDate"),
    endDate: form.get("endDate"),
    signupOpens: form.get("signupOpens"),
    signupDeadline: form.get("signupDeadline"),
    minMentorsPerShift: form.get("minMentorsPerShift"),
    minShiftsPerWeek: form.get("minShiftsPerWeek"),
    leadMinShiftsPerWeek: form.get("leadMinShiftsPerWeek"),
    maxShiftsPerWeek: form.get("maxShiftsPerWeek"),
    longRunDays: form.get("longRunDays"),
    mentorMaxShiftsPerWeek: form.get("mentorMaxShiftsPerWeek"),
    mentorLongRunDays: form.get("mentorLongRunDays"),
    requiredWeekdays: form.getAll("requiredWeekdays"),
    minCalendarShiftsForWeeklyCheck: form.get("minCalendarShiftsForWeeklyCheck"),
    lateDropWindowHours: form.get("lateDropWindowHours"),
    reminderTime: form.get("reminderTime"),
    deadlineReminderDays: form.get("deadlineReminderDays"),
  });
  if (!r.ok) return { ok: false, errors: r.errors };
  const s = r.data;

  const data = {
    name: s.name,
    kickoff: parseDateOnly(s.kickoff),
    startDate: parseDateOnly(s.startDate),
    endDate: parseDateOnly(s.endDate),
    // Signup opens at the start of its day and closes at the end of its day, team time.
    signupOpens: zonedTimeToUtc(s.signupOpens, "00:00", season.timeZone),
    signupDeadline: new Date(zonedTimeToUtc(s.signupDeadline, "23:59", season.timeZone).getTime() + 59_000),
    minMentorsPerShift: s.minMentorsPerShift,
    minShiftsPerWeek: s.minShiftsPerWeek,
    leadMinShiftsPerWeek: s.leadMinShiftsPerWeek,
    maxShiftsPerWeek: s.maxShiftsPerWeek,
    longRunDays: s.longRunDays,
    mentorMaxShiftsPerWeek: s.mentorMaxShiftsPerWeek,
    mentorLongRunDays: s.mentorLongRunDays,
    requiredWeekdays: s.requiredWeekdays,
    minCalendarShiftsForWeeklyCheck: s.minCalendarShiftsForWeeklyCheck,
    lateDropWindowHours: s.lateDropWindowHours,
    reminderTime: s.reminderTime,
    deadlineReminderDays: s.deadlineReminderDays,
  };

  const clash = await prisma.season.findFirst({ where: { name: data.name, id: { not: season.id } } });
  if (clash) return { ok: false, errors: ["Another season already has that name."] };

  await prisma.$transaction(async (tx) => {
    const after = await tx.season.update({ where: { id: season.id }, data });
    await audit(tx, { actorId: viewer.id, entityType: "Season", entityId: season.id, action: "update", before: season, after });
  });
  revalidatePath("/", "layout");
  return { ok: true, message: "Season settings saved." };
}

// --- Shift templates ------------------------------------------------------------------

export async function saveTemplate(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requirePlanner();
  const season = await getActiveSeason();
  if (!season) return NO_SEASON;

  const code = String(form.get("code") ?? "");
  const r = validateTemplate({
    name: form.get("name"),
    weekdays: form.getAll("weekdays"),
    startTime: form.get("startTime"),
    endTime: form.get("endTime"),
    code: code === "" ? null : code,
    meals: form.getAll("meals"),
  });
  if (!r.ok) return { ok: false, errors: r.errors };

  const id = String(form.get("id") ?? "");
  const existing = id ? await prisma.shiftTemplate.findFirst({ where: { id, seasonId: season.id } }) : null;
  if (id && !existing) return { ok: false, message: "That template no longer exists." };

  const nameClash = await prisma.shiftTemplate.findFirst({
    where: { seasonId: season.id, name: r.data.name, ...(existing ? { id: { not: existing.id } } : {}) },
  });
  if (nameClash) return { ok: false, errors: ["Name: another template already uses that name."] };

  await prisma.$transaction(async (tx) => {
    const data = { ...r.data, seasonId: season.id };
    const saved = existing
      ? await tx.shiftTemplate.update({ where: { id: existing.id }, data })
      : await tx.shiftTemplate.create({ data });
    await audit(tx, {
      actorId: viewer.id,
      entityType: "ShiftTemplate",
      entityId: saved.id,
      action: existing ? "update" : "create",
      before: existing ?? undefined,
      after: saved,
    });
  });
  revalidatePath("/", "layout");
  return { ok: true, message: `${existing ? "Saved" : "Added"}. Apply calendar changes to update the shifts.` };
}

export async function deleteTemplate(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requirePlanner();
  const season = await getActiveSeason();
  if (!season) return NO_SEASON;
  const id = String(form.get("id") ?? "");
  const existing = await prisma.shiftTemplate.findFirst({ where: { id, seasonId: season.id } });
  if (!existing) return { ok: false, message: "That template no longer exists." };
  // Its future shifts go by the generator's rule: deleted if nobody signed up, otherwise
  // cancelled. Started shifts stay as history.
  const result = await prisma.$transaction(async (tx) => {
    const retired = await retireShifts(tx, { templateId: id }, viewer.id);
    await tx.shiftTemplate.delete({ where: { id } });
    await audit(tx, { actorId: viewer.id, entityType: "ShiftTemplate", entityId: id, action: "delete", before: existing, after: retired });
    return retired;
  });
  revalidatePath("/", "layout");
  return {
    ok: true,
    message: result.cancelled ? `Deleted. ${result.cancelled} shifts with signups were cancelled.` : "Deleted.",
  };
}

// --- Special dates ----------------------------------------------------------------

export async function addSpecialDates(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requirePlanner();
  const season = await getActiveSeason();
  if (!season) return NO_SEASON;

  const existing = await prisma.specialDate.findMany({
    where: { seasonId: season.id, type: { in: ["NO_MEETING", "FULL_DAY"] } },
    select: { date: true, type: true },
  });
  const r = validateSpecialDates(
    {
      type: form.get("type"),
      date: form.get("date"),
      endDateRange: form.get("endDateRange") ?? "",
      label: form.get("label"),
      startTime: form.get("startTime") ?? "",
      endTime: form.get("endTime") ?? "",
      code: form.get("code") ?? "",
      meals: form.getAll("meals"),
      // Full days: meals are served unless the planner turned the switch off.
      mealsServed: form.get("type") !== "FULL_DAY" || form.get("mealsServed") === "on",
    },
    season,
    existing,
  );
  if (!r.ok) return { ok: false, errors: r.errors };
  const v = r.data;
  const details =
    v.type === "EXCEPTION"
      ? { startTime: v.startTime, endTime: v.endTime, code: v.code, meals: v.meals }
      : { startTime: null, endTime: null, code: null, meals: [], mealsServed: v.type === "FULL_DAY" ? v.mealsServed : true };

  await prisma.$transaction(async (tx) => {
    for (const date of v.dates) {
      const row = await tx.specialDate.create({
        data: { seasonId: season.id, date, type: v.type, label: v.label, ...details },
      });
      await audit(tx, { actorId: viewer.id, entityType: "SpecialDate", entityId: row.id, action: "create", after: row });
    }
  });
  revalidatePath("/", "layout");
  const n = v.dates.length;
  const what = n === 1 ? `Marked ${formatDateOnly(v.dates[0])}` : `Marked ${n} dates`;
  return { ok: true, message: `${what}. Apply calendar changes to update the shifts.` };
}

/** Turns a full day's "meals served" switch on or off. */
export async function setMealsServed(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requirePlanner();
  const season = await getActiveSeason();
  if (!season) return NO_SEASON;
  const id = String(form.get("id") ?? "");
  const on = form.get("mealsServed") === "on";
  const existing = await prisma.specialDate.findFirst({ where: { id, seasonId: season.id, type: "FULL_DAY" } });
  if (!existing) return { ok: false, message: "That full day is no longer marked." };
  await prisma.$transaction(async (tx) => {
    const after = await tx.specialDate.update({ where: { id }, data: { mealsServed: on } });
    await audit(tx, { actorId: viewer.id, entityType: "SpecialDate", entityId: id, action: "meals-served", before: existing, after });
  });
  revalidatePath("/", "layout");
  return { ok: true, message: `${on ? "Meals served" : "No meals"}. Apply calendar changes to update the shifts.` };
}

export async function deleteSpecialDate(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requirePlanner();
  const season = await getActiveSeason();
  if (!season) return NO_SEASON;
  const id = String(form.get("id") ?? "");
  const existing = await prisma.specialDate.findFirst({ where: { id, seasonId: season.id } });
  if (!existing) return { ok: false, message: "That date is no longer marked." };
  const retired = await prisma.$transaction(async (tx) => {
    // An exception's own shift goes with it (cancelled if anyone signed up).
    const r = existing.type === "EXCEPTION" ? await retireShifts(tx, { specialDateId: id }, viewer.id) : null;
    await tx.specialDate.delete({ where: { id } });
    await audit(tx, { actorId: viewer.id, entityType: "SpecialDate", entityId: id, action: "delete", before: existing, after: r ?? undefined });
    return r;
  });
  revalidatePath("/", "layout");
  return { ok: true, message: retired?.cancelled ? "Removed. Its shift had signups, so it was cancelled." : "Removed." };
}

// --- Generate shifts --------------------------------------------------------------------

export async function applyCalendarChanges(_prev: ActionState, _form: FormData): Promise<ActionState> {
  const viewer = await requirePlanner();
  const season = await getActiveSeason();
  if (!season) return NO_SEASON;
  const s = await applyGeneration(prisma, season.id, viewer.id);
  revalidatePath("/", "layout");
  const parts = [
    s.created && `${s.created} created`,
    s.updated && `${s.updated} updated`,
    s.reopened && `${s.reopened} reopened`,
    s.cancelled && `${s.cancelled} cancelled`,
    s.deleted && `${s.deleted} removed`,
  ].filter(Boolean);
  return { ok: true, message: parts.length ? `Applied: ${parts.join(", ")}.` : "Nothing to change." };
}
