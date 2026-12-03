"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionState } from "@/components/action-form";
import { canSignUp } from "@/lib/permissions";
import { requireAllowed } from "@/lib/session";
import { cleanNote, parseReason } from "@/lib/signups/policy";
import { iso, mondayOf } from "@/lib/calendar/weeks";
import { getActiveSeason } from "@/lib/season";
import { addSignup, applyRepeat, changeSubteam, dropSignup, markLate, stopRepeat, undoRepeat, undoSignup } from "@/lib/signups/service";
import { parseSlotKeys, parseSlots } from "@/lib/signups/slot-params";
import { toState } from "@/lib/signups/to-state";

// Self-service: the person is always the signed-in viewer, never taken from the form.

async function me() {
  const viewer = await requireAllowed(canSignUp);
  return { id: viewer.id, asPlanner: false };
}

function done(state: ActionState): ActionState {
  revalidatePath("/", "layout");
  return state;
}

/** A member at a subteam's cap is warned and can go ahead: it never blocks. */
function asCapQuestion(state: ActionState, confirmLabel: string): ActionState {
  if (!state || state.ok || !state.warnings) return state;
  return { ...state, warningTitle: "This shift is at the cap", confirmLabel };
}

const confirmed = (form: FormData) => form.get("confirmed") === "yes";

export async function signUp(_prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await me();
  return done(
    asCapQuestion(
      toState(
        await addSignup(actor, {
          personId: actor.id,
          shiftId: String(form.get("shiftId") ?? ""),
          subteamId: String(form.get("subteamId") ?? ""),
          confirmed: confirmed(form),
        }),
      ),
      "Sign up anyway",
    ),
  );
}

/** The snackbar's Undo right after signing up: takes the sign-up back, no reason asked. */
export async function undoSignUp(signupId: string): Promise<ActionState> {
  const actor = await me();
  return done(toState(await undoSignup(actor, { signupId: String(signupId) })));
}

export async function drop(_prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await me();
  // The service decides whether a reason is needed (only after the signup deadline).
  const reason = parseReason(form.get("reason"));
  if (reason === "LATE") {
    return { ok: false, message: "Running late keeps your shift. Use “Running late” instead of dropping." };
  }
  return done(
    toState(
      await dropSignup(actor, {
        signupId: String(form.get("signupId") ?? ""),
        reason,
        note: cleanNote(form.get("note")),
      }),
    ),
  );
}

export async function runningLate(_prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await me();
  return done(toState(await markLate(actor, { signupId: String(form.get("signupId") ?? ""), note: cleanNote(form.get("note")) })));
}

export async function switchSubteam(_prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await me();
  return done(
    asCapQuestion(
      toState(
        await changeSubteam(actor, {
          signupId: String(form.get("signupId") ?? ""),
          subteamId: String(form.get("subteamId") ?? ""),
          confirmed: confirmed(form),
        }),
      ),
      "Change anyway",
    ),
  );
}

export async function repeatWeekly(_prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await me();
  const season = await getActiveSeason();
  if (!season) return { ok: false, message: "No active season." };
  const slots = parseSlots((k) => (form.get(k) as string | null) ?? null, form.getAll("slot").map(String));
  // Repeat weekly fills the whole season, from its first week.
  const from = iso(mondayOf(season.startDate));
  const r = await applyRepeat(actor, { personId: actor.id, seasonId: season.id, slots, from });
  if (!r.ok || !r.count) return done(toState(r));
  revalidatePath("/", "layout");
  redirect(`/my-shifts?week=${encodeURIComponent(from)}&added=${r.count}&run=${encodeURIComponent(r.runId ?? "")}`);
}

/** Undo a Repeat weekly run: its signups go away as if never made. */
export async function undoRepeatRun(_prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await me();
  const r = await undoRepeat(actor, { runId: String(form.get("runId") ?? "") });
  if (!r.ok) return done(toState(r));
  revalidatePath("/", "layout");
  redirect(`/my-shifts?undone=${r.count ?? 0}`);
}

/** Stop repeating: drop every upcoming signup on the picked weekly shifts. */
export async function stopRepeating(_prev: ActionState, form: FormData): Promise<ActionState> {
  const actor = await me();
  const season = await getActiveSeason();
  if (!season) return { ok: false, message: "No active season." };
  const reason = parseReason(form.get("reason"));
  const r = await stopRepeat(actor, {
    personId: actor.id,
    seasonId: season.id,
    slots: parseSlotKeys(form.getAll("slot").map(String)),
    reason: reason === "LATE" ? null : reason,
    note: cleanNote(form.get("note")),
  });
  if (!r.ok || !r.count) return done(toState(r));
  revalidatePath("/", "layout");
  redirect(`/my-shifts?dropped=${r.count}`);
}
