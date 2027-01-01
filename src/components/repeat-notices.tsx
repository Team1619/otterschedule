import { ActionForm } from "@/components/action-form";
import { Banner } from "@/components/m3";
import { undoRepeatRun } from "@/app/(app)/my-shifts/actions";
import { plannerUndoRepeat } from "@/app/(app)/planner/people/actions";
import { afterDeadline, undoableCount } from "@/lib/signups/service";

const plural = (n: number) => `${n} ${n === 1 ? "shift" : "shifts"}`;

/** The Undo button for one Repeat weekly run. */
export function UndoRun({ runId, personId, count, mode }: { runId: string; personId: string; count: number; mode: "self" | "planner" }) {
  return (
    <ActionForm
      action={mode === "planner" ? plannerUndoRepeat : undoRepeatRun}
      submitLabel="Undo"
      submitVariant="outlined"
      submitIcon="undo"
      testId="undo-repeat"
      confirm={{
        title: "Undo Repeat weekly?",
        body: `Removes the ${plural(count)} it added, as if they were never signed up for. Shifts changed since stay as they are.`,
        confirmLabel: `Remove ${plural(count)}`,
      }}
    >
      {mode === "planner" && <input type="hidden" name="personId" value={personId} />}
      <input type="hidden" name="runId" value={runId} />
    </ActionForm>
  );
}

/**
 * The notices after Repeat weekly, its undo and Stop repeating, on Sign up and a planner's person
 * page. "Added N shifts" carries an Undo while the run can still be undone.
 */
export async function RepeatNotices({
  personId,
  season,
  mode,
  params,
}: {
  personId: string;
  season: { signupDeadline: Date };
  mode: "self" | "planner";
  params: { added?: string; run?: string; undone?: string; dropped?: string };
}) {
  const num = (v?: string) => Number.parseInt(v ?? "", 10);
  const added = num(params.added);
  const undone = num(params.undone);
  const dropped = num(params.dropped);
  // For oneself, undo is only through the signup deadline; after it, leaving a shift is a drop.
  const canUndo = mode === "planner" || !afterDeadline(season, new Date());
  const undoable = added > 0 && params.run && canUndo ? await undoableCount(params.run, personId) : null;
  return (
    <>
      {added > 0 && (
        <Banner
          tone="success"
          testId="added-notice"
          action={undoable ? <UndoRun runId={params.run!} personId={personId} count={undoable} mode={mode} /> : undefined}
        >
          Added {plural(added)}.{mode === "self" ? " Adjust single dates below." : ""}
        </Banner>
      )}
      {undone >= 0 && (
        <Banner tone="success" testId="undone-notice">
          {undone > 0 ? `Removed ${plural(undone)}: Repeat weekly is undone.` : "Nothing to undo: those shifts were already changed."}
        </Banner>
      )}
      {dropped > 0 && (
        <Banner tone="success" testId="dropped-notice">
          Dropped {plural(dropped)}. Stopped repeating.
        </Banner>
      )}
    </>
  );
}
