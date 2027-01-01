import { clearMemberTargets, updateMemberTargets } from "@/app/(app)/subteam/actions";
import { ActionForm } from "@/components/action-form";
import { TextField } from "@/components/m3";
import type { MemberTargets } from "@/lib/rules/targets";

const FIELDS = [
  ["memberMin", "Minimum", "min"],
  ["memberGoal", "Goal", "goal"],
  ["memberOptimal", "Optimal", "optimal"],
  ["memberCap", "Cap", "cap"],
] as const;

/** "minimum 2 · goal 4 · optimal 5 · cap 7" */
export const targetsText = (t: MemberTargets) => `minimum ${t.min} · goal ${t.goal} · optimal ${t.optimal} · cap ${t.cap}`;

/**
 * A subteam's members-per-shift numbers, to set, change or remove: on My subteam for its leads
 * and mentors, and on Planner -> Subteams. The actions check who may (canManageSubteam).
 */
export function MemberTargetsForm({ subteam, targets }: { subteam: { id: string; name: string }; targets: MemberTargets | null }) {
  return (
    <div className="space-y-2">
      <ActionForm
        // Keyed so the fields start over when targets are added or removed.
        key={targets ? "edit" : "add"}
        action={updateMemberTargets}
        submitLabel={targets ? "Save targets" : "Add member targets"}
        submitVariant={targets ? undefined : "tonal"}
        testId={`${targets ? "targets" : "add-targets"}-${subteam.name}`}
      >
        <input type="hidden" name="id" value={subteam.id} />
        {targets ? (
          <p className="text-title-s text-on-surface">Members per shift</p>
        ) : (
          <p className="text-body-m text-on-surface-variant">
            Members per shift. With targets, this subteam shows on Coverage against them and warns at the cap.
          </p>
        )}
        <div className="grid grid-cols-2 gap-3 medium:grid-cols-4">
          {FIELDS.map(([name, label, key]) => (
            <TextField key={name} label={label} name={name} type="number" min={0} max={99} step={1} required defaultValue={targets?.[key]} />
          ))}
        </div>
      </ActionForm>
      {targets && (
        <ActionForm action={clearMemberTargets} submitLabel="Remove targets" submitVariant="text" className="space-y-0">
          <input type="hidden" name="id" value={subteam.id} />
        </ActionForm>
      )}
    </div>
  );
}
