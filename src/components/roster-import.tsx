"use client";

import { startTransition, useActionState, useState, useSyncExternalStore } from "react";
import { applyRosterAction, previewRosterAction, type RosterState } from "@/app/(app)/planner/roster/actions";
import { inputClass } from "@/components/action-form";

const noSubscribe = () => () => {};
const btn = "inline-flex min-h-11 items-center rounded-md px-4 font-medium disabled:opacity-50";

export function RosterImport() {
  const [preview, previewAction, previewing] = useActionState(previewRosterAction, null);
  const [applied, applyAction, applying] = useActionState(applyRosterAction, null);
  const hydrated = useSyncExternalStore(noSubscribe, () => true, () => false);
  const [confirmLarge, setConfirmLarge] = useState(false);
  const state: RosterState | null = applied && (applied.applied || applied.message || applied.errors) ? applied : preview;
  const p = preview?.preview;
  const changes = p ? p.add.length + p.update.length + p.reactivate.length + p.deactivate.length : 0;

  return (
    <div className="space-y-4">
      <form
        method="post"
        className="space-y-3"
        data-testid="roster-upload"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          startTransition(() => previewAction(data));
        }}
      >
        <label className="block space-y-1">
          <span className="text-sm font-medium">CSV file</span>
          <input type="file" name="file" accept=".csv,text/csv" className={inputClass} />
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Or paste the CSV</span>
          <textarea name="csv" rows={6} className={`${inputClass} py-2 font-mono text-sm`} defaultValue={preview?.csv ?? ""} />
        </label>
        <button type="submit" disabled={!hydrated || previewing} className={`${btn} border border-border`}>
          {previewing ? "Reading…" : "Preview changes"}
        </button>
      </form>

      {state?.message && (
        <p role="alert" className="text-danger">
          {state.message}
        </p>
      )}
      {state?.errors && (
        <div role="alert" className="rounded-md border border-danger/60 p-3 text-sm" data-testid="roster-errors">
          <p className="font-medium">Nothing was changed. Fix these lines and preview again:</p>
          <ul className="mt-1 space-y-1">
            {state.errors.map((e) => (
              <li key={`${e.line}-${e.message}`}>
                Line {e.line}: {e.message}
              </li>
            ))}
          </ul>
        </div>
      )}
      {applied?.applied && (
        <p role="status" className="rounded-md border border-primary bg-primary/5 px-3 py-2" data-testid="roster-applied">
          {applied.applied}
        </p>
      )}

      {p && !applied?.applied && (
        <section className="space-y-3 rounded-md border border-primary p-3 text-sm" data-testid="roster-preview">
          <h2 className="text-base font-medium">{changes === 0 ? "No changes." : `${changes} changes`}</h2>
          {p.add.length > 0 && (
            <details open>
              <summary className="cursor-pointer font-medium">Add ({p.add.length})</summary>
              <ul className="mt-1 space-y-0.5">
                {p.add.map((a) => (
                  <li key={a.email}>
                    {a.name} · {a.detail}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {p.update.length > 0 && (
            <details open>
              <summary className="cursor-pointer font-medium">Change ({p.update.length})</summary>
              <ul className="mt-1 space-y-0.5">
                {p.update.map((u) => (
                  <li key={u.name}>
                    {u.name}: {u.changes.join("; ")}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {p.reactivate.length > 0 && <p>Back on the roster: {p.reactivate.join(", ")}</p>}
          {p.deactivate.length > 0 && (
            <div className="rounded-md border border-danger/60 p-2" data-testid="roster-deactivate">
              <p className="font-medium text-danger">Not in the file, so deactivated ({p.deactivate.length})</p>
              <p className="text-muted-foreground">They can no longer sign in, and their upcoming signups are dropped. Nothing is deleted.</p>
              <ul className="mt-1 space-y-0.5">
                {p.deactivate.map((d) => (
                  <li key={d.email}>{d.name}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-muted-foreground">{p.unchanged} people unchanged.</p>
          {changes > 0 && (
            <form
              method="post"
              data-testid="roster-apply"
              onSubmit={(e) => {
                e.preventDefault();
                const data = new FormData();
                data.set("csv", preview!.csv);
                if (confirmLarge) data.set("confirmLarge", "yes");
                startTransition(() => applyAction(data));
              }}
            >
              {p.large && (
                <label className="mb-3 flex items-start gap-2 rounded-md border border-danger p-2 font-medium text-danger" data-testid="confirm-large">
                  <input type="checkbox" className="mt-1 size-5" checked={confirmLarge} onChange={(e) => setConfirmLarge(e.target.checked)} />
                  <span>
                    This deactivates {p.deactivate.length} people and drops their upcoming signups, which cannot be undone
                    by re-adding them. Tick to confirm this is the right file.
                  </span>
                </label>
              )}
              <button type="submit" disabled={!hydrated || applying || (p.large && !confirmLarge)} className={`${btn} bg-primary text-primary-foreground`}>
                {applying ? "Applying…" : `Apply ${changes} changes`}
              </button>
            </form>
          )}
        </section>
      )}
    </div>
  );
}
