"use server";

import { revalidatePath } from "next/cache";
import * as z from "zod";
import type { ActionState } from "@/components/action-form";
import { audit } from "@/lib/audit";
import { isStillPlanned } from "@/lib/calendar/apply";
import { prisma } from "@/lib/db";
import { formatDateOnly, hasStarted, isTime, timeToMinutes, zonedTimeToUtc } from "@/lib/dates";
import { requirePlanner } from "@/lib/session";

// Editing one shift by hand. Only future shifts.
// Any edit sets manualOverride, so the generator leaves the shift alone while it is planned.

async function loadFutureShift(id: string) {
  const shift = await prisma.shift.findUnique({ where: { id }, include: { season: true } });
  if (!shift) return { error: "That shift no longer exists." } as const;
  if (hasStarted(shift.startsAt)) return { error: "This shift has started; it can no longer be changed." } as const;
  return { shift } as const;
}

const editSchema = z
  .object({
    name: z.string().trim().min(1, "Name: required.").max(80),
    startLocal: z.string().refine(isTime, "Start: enter HH:MM."),
    endLocal: z.string().refine(isTime, "End: enter HH:MM."),
    meals: z.array(z.enum(["LUNCH", "DINNER"])),
  })
  .refine((v) => !isTime(v.startLocal) || !isTime(v.endLocal) || timeToMinutes(v.endLocal) > timeToMinutes(v.startLocal), {
    message: "End must be after start.",
  });

export async function editShift(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requirePlanner();
  const loaded = await loadFutureShift(String(form.get("id") ?? ""));
  if ("error" in loaded) return { ok: false, message: loaded.error };
  const { shift } = loaded;
  const r = editSchema.safeParse({
    name: form.get("name"),
    startLocal: form.get("startLocal"),
    endLocal: form.get("endLocal"),
    meals: form.getAll("meals"),
  });
  if (!r.success) return { ok: false, errors: r.error.issues.map((i) => i.message) };
  const date = formatDateOnly(shift.localDate);
  const startsAt = zonedTimeToUtc(date, r.data.startLocal, shift.season.timeZone);
  if (hasStarted(startsAt)) return { ok: false, message: "The new start time has already passed." };
  const data = {
    name: r.data.name,
    startLocal: r.data.startLocal,
    endLocal: r.data.endLocal,
    startsAt,
    endsAt: zonedTimeToUtc(date, r.data.endLocal, shift.season.timeZone),
    meals: [...new Set(r.data.meals)],
    manualOverride: true,
  };
  await prisma.$transaction(async (tx) => {
    const after = await tx.shift.update({ where: { id: shift.id }, data });
    const { season: _s, ...before } = shift;
    await audit(tx, { actorId: viewer.id, entityType: "Shift", entityId: shift.id, action: "edit", before, after });
  });
  revalidatePath("/", "layout");
  return { ok: true, message: "Saved. Later calendar changes will leave this shift as you set it." };
}

async function setStatus(form: FormData, status: "OPEN" | "CANCELLED"): Promise<ActionState> {
  const viewer = await requirePlanner();
  const loaded = await loadFutureShift(String(form.get("id") ?? ""));
  if ("error" in loaded) return { ok: false, message: loaded.error };
  const { shift } = loaded;
  if (shift.status === status) return { ok: true, message: status === "OPEN" ? "Already open." : "Already cancelled." };
  if (status === "OPEN" && !(await isStillPlanned(prisma, shift))) {
    return {
      ok: false,
      message:
        "The calendar no longer has this shift (its date is marked No meeting, or its template was changed or removed). Add an exception shift instead.",
    };
  }
  await prisma.$transaction(async (tx) => {
    await tx.shift.update({ where: { id: shift.id }, data: { status, manualOverride: true } });
    await audit(tx, {
      actorId: viewer.id,
      entityType: "Shift",
      entityId: shift.id,
      action: status === "OPEN" ? "reopen" : "cancel",
      before: { status: shift.status, manualOverride: shift.manualOverride },
      after: { status, manualOverride: true },
    });
  });
  revalidatePath("/", "layout");
  return { ok: true, message: status === "OPEN" ? "Reopened." : "Cancelled. Signups are kept; they count again if it reopens." };
}

export async function cancelShift(_prev: ActionState, form: FormData): Promise<ActionState> {
  return setStatus(form, "CANCELLED");
}

export async function reopenShift(_prev: ActionState, form: FormData): Promise<ActionState> {
  return setStatus(form, "OPEN");
}

/** Hand the shift back to the generator: the next Apply restores its template details. */
export async function resetShift(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requirePlanner();
  const loaded = await loadFutureShift(String(form.get("id") ?? ""));
  if ("error" in loaded) return { ok: false, message: loaded.error };
  const { shift } = loaded;
  await prisma.$transaction(async (tx) => {
    await tx.shift.update({ where: { id: shift.id }, data: { manualOverride: false } });
    await audit(tx, { actorId: viewer.id, entityType: "Shift", entityId: shift.id, action: "reset", before: { manualOverride: true }, after: { manualOverride: false } });
  });
  revalidatePath("/", "layout");
  return { ok: true, message: "Reset. Apply calendar changes to restore the template's details." };
}
