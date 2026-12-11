"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/action-form";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { requirePlanner } from "@/lib/session";
import { canEditFood } from "@/lib/permissions";
import { readFoodFields, saveFood } from "@/lib/people/food";
import { loadFoodOptions } from "@/lib/food-options";
import { cleanNote, parseReason } from "@/lib/signups/policy";
import { iso, mondayOf } from "@/lib/calendar/weeks";
import { getActiveSeason } from "@/lib/season";
import { addSignup, applyRepeat, changeSubteam, dropSignup, markLate, stopRepeat, undoRepeat } from "@/lib/signups/service";
import { parseSlotKeys, parseSlots } from "@/lib/signups/slot-params";
import { toState } from "@/lib/signups/to-state";

// Planner edits to anyone's signups. Each checks planner rights first, shows a warning that
// names any rule the edit breaks (saved only after "Save anyway"), and is audited.

async function planner() {
  const viewer = await requirePlanner();
  return { id: viewer.id, asPlanner: true };
}

const confirmed = (form: FormData) => form.get("confirmed") === "yes";
const done = (state: ActionState) => {
  revalidatePath("/", "layout");
  return state;
};

export async function plannerAdd(_prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await planner();
  return done(
    toState(
      await addSignup(actor, {
        personId: String(form.get("personId") ?? ""),
        shiftId: String(form.get("shiftId") ?? ""),
        subteamId: String(form.get("subteamId") ?? ""),
        confirmed: confirmed(form),
      }),
    ),
  );
}

export async function plannerDrop(_prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await planner();
  // The service decides whether a reason is needed (only after the signup deadline).
  const reason = parseReason(form.get("reason"));
  if (reason === "LATE") return { ok: false, message: "Running late keeps the shift. Use “Running late” instead." };
  return done(
    toState(
      await dropSignup(actor, {
        signupId: String(form.get("signupId") ?? ""),
        reason,
        note: cleanNote(form.get("note")),
        confirmed: confirmed(form),
      }),
    ),
  );
}

export async function plannerLate(_prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await planner();
  return done(toState(await markLate(actor, { signupId: String(form.get("signupId") ?? ""), note: cleanNote(form.get("note")) })));
}

export async function plannerSwitchSubteam(_prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await planner();
  return done(
    toState(
      await changeSubteam(actor, {
        signupId: String(form.get("signupId") ?? ""),
        subteamId: String(form.get("subteamId") ?? ""),
        confirmed: confirmed(form),
      }),
    ),
  );
}

export async function plannerRepeat(_prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await planner();
  const season = await getActiveSeason();
  if (!season) return { ok: false, message: "No active season." };
  const slots = parseSlots((k) => (form.get(k) as string | null) ?? null, form.getAll("slot").map(String));
  // Repeat weekly fills the whole season, from its first week.
  const from = iso(mondayOf(season.startDate));
  const personId = String(form.get("personId") ?? "");
  const r = await applyRepeat(actor, { personId, seasonId: season.id, slots, from });
  if (!r.ok || !r.count) return done(toState(r));
  revalidatePath("/", "layout");
  redirect(`/planner/people/${encodeURIComponent(personId)}?week=${encodeURIComponent(from)}&added=${r.count}&run=${encodeURIComponent(r.runId ?? "")}`);
}

export async function plannerUndoRepeat(_prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await planner();
  const personId = String(form.get("personId") ?? "");
  const r = await undoRepeat(actor, { runId: String(form.get("runId") ?? "") });
  if (!r.ok) return done(toState(r));
  revalidatePath("/", "layout");
  redirect(`/planner/people/${encodeURIComponent(personId)}?undone=${r.count ?? 0}`);
}

export async function plannerStopRepeat(_prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await planner();
  const season = await getActiveSeason();
  if (!season) return { ok: false, message: "No active season." };
  const personId = String(form.get("personId") ?? "");
  const reason = parseReason(form.get("reason"));
  const r = await stopRepeat(actor, {
    personId,
    seasonId: season.id,
    slots: parseSlotKeys(form.getAll("slot").map(String)),
    reason: reason === "LATE" ? null : reason,
    note: cleanNote(form.get("note")),
  });
  if (!r.ok || !r.count) return done(toState(r));
  revalidatePath("/", "layout");
  redirect(`/planner/people/${encodeURIComponent(personId)}?dropped=${r.count}`);
}

/** A planner removes someone's picture (it is not imported again from their sign-in). */
export async function plannerRemovePhoto(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requirePlanner();
  const personId = String(form.get("personId") ?? "");
  await prisma.$transaction(async (tx) => {
    await tx.personPhoto.deleteMany({ where: { personId } });
    await tx.person.update({ where: { id: personId }, data: { photoOptOut: true } });
    await audit(tx, { actorId: viewer.id, entityType: "Person", entityId: personId, action: "photo-remove-planner" });
  });
  revalidatePath("/", "layout");
  return { ok: true, message: "Picture removed." };
}

/** Hands someone's subteams back to the roster: the next import sets them again. */
export async function plannerSubteamsToRoster(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requirePlanner();
  const personId = String(form.get("personId") ?? "");
  await prisma.$transaction(async (tx) => {
    await tx.person.update({ where: { id: personId }, data: { subteamsChosen: false } });
    await audit(tx, { actorId: viewer.id, entityType: "Person", entityId: personId, action: "subteams-to-roster" });
  });
  revalidatePath(`/planner/people/${personId}`);
  return { ok: true, message: "The next roster import sets their subteams." };
}

/** A planner sets someone's diets and food allergies (e.g. from a parent's form). Roster imports then leave them alone. */
export async function plannerUpdateFood(_prev: ActionState, form: FormData): Promise<ActionState> {
  const viewer = await requirePlanner();
  const personId = String(form.get("personId") ?? "");
  const person = await prisma.person.findUnique({ where: { id: personId }, select: { id: true, kind: true } });
  if (!person || !canEditFood(viewer, person)) return { ok: false, message: "Only members and mentors eat at shift meals." };
  const r = readFoodFields(await loadFoodOptions(prisma), form);
  if (!r.ok) return { ok: false, message: r.message };
  await prisma.$transaction((tx) => saveFood(tx, { actorId: viewer.id, personId, food: r.food }));
  revalidatePath(`/planner/people/${personId}`);
  return { ok: true, message: "Saved." };
}
