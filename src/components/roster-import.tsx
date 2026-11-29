"use client";

import { startTransition, useActionState, useState, useSyncExternalStore } from "react";
import { applyRosterAction, previewRosterAction, type RosterState } from "@/app/(app)/planner/roster/actions";
import { Banner, Button, Checkbox, Disclosure, TextArea, TextField } from "@/components/m3";

const noSubscribe = () => () => {};

export function RosterImport() {
  const [preview, previewAction, previewing] = useActionState(previewRosterAction, null);
  const [applied, applyAction, applying] = useActionState(applyRosterAction, null);
  const hydrated = useSyncExternalStore(noSubscribe, () => true, () => false);
  const [confirmLarge, setConfirmLarge] = useState(false);
  const state: RosterState | null = applied && (applied.applied || applied.message || applied.errors) ? applied : preview;
  const p = preview?.preview;
  const changes = p ? p.add.length + p.update.length + p.reactivate.length + p.deactivate.length : 0;

  return (
    <div className="space-y-6">
      <form
        method="post"
        className="max-w-2xl space-y-4"
        data-testid="roster-upload"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          startTransition(() => previewAction(data));
        }}
      >
        <TextField label="CSV file" name="file" type="file" accept=".csv,text/csv" />
        <TextArea label="Or paste the CSV" name="csv" rows={6} className="[&_textarea]:font-mono" defaultValue={preview?.csv ?? ""} />
        <Button type="submit" variant="tonal" icon="search" disabled={!hydrated} pending={previewing}>
          {previewing ? "Reading…" : "Preview changes"}
        </Button>
      </form>

      {state?.message && (
        <Banner tone="error" role="alert">
          {state.message}
        </Banner>
      )}
      {state?.errors && (
        <Banner tone="error" role="alert" title="Nothing was changed. Fix these lines and preview again:" testId="roster-errors">
          <ul className="space-y-1">
            {state.errors.map((e) => (
              <li key={`${e.line}-${e.message}`}>
                Line {e.line}: {e.message}
              </li>
            ))}
          </ul>
        </Banner>
      )}
      {applied?.applied && (
        <Banner tone="success" testId="roster-applied">
          {applied.applied}
        </Banner>
      )}

      {p && !applied?.applied && (
        <section className="space-y-4 rounded-shape-lg bg-surface-container-low p-4" data-testid="roster-preview">
          <h2 className="text-title-m text-on-surface">{changes === 0 ? "No changes." : `${changes} changes`}</h2>
          {p.add.length > 0 && (
            <Disclosure summary={`Add (${p.add.length})`} icon="add" open>
              <ul className="space-y-1 text-body-m">
                {p.add.map((a) => (
                  <li key={a.email}>
                    {a.name} · {a.detail}
                  </li>
                ))}
              </ul>
            </Disclosure>
          )}
          {p.update.length > 0 && (
            <Disclosure summary={`Change (${p.update.length})`} icon="edit" open>
              <ul className="space-y-1 text-body-m">
                {p.update.map((u) => (
                  <li key={u.name}>
                    {u.name}: {u.changes.join("; ")}
                  </li>
                ))}
              </ul>
            </Disclosure>
          )}
          {p.reactivate.length > 0 && <p className="text-body-m text-on-surface">Back on the roster: {p.reactivate.join(", ")}</p>}
          {p.deactivate.length > 0 && (
            <Banner tone="error" role="status" title={`Not in the file, so deactivated (${p.deactivate.length})`} testId="roster-deactivate">
              <p>They can no longer sign in, and their upcoming signups are dropped. Nothing is deleted.</p>
              <ul className="mt-1 space-y-0.5">
                {p.deactivate.map((d) => (
                  <li key={d.email}>{d.name}</li>
                ))}
              </ul>
            </Banner>
          )}
          <p className="text-body-m text-on-surface-variant">{p.unchanged} people unchanged.</p>
          {changes > 0 && (
            <form
              method="post"
              className="space-y-3"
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
                <div className="rounded-shape-md border border-error p-2 text-on-surface" data-testid="confirm-large">
                  <Checkbox checked={confirmLarge} onChange={(e) => setConfirmLarge(e.target.checked)}>
                    <span className="text-body-m">
                      This deactivates {p.deactivate.length} people and drops their upcoming signups, which cannot be
                      undone by re-adding them. Tick to confirm this is the right file.
                    </span>
                  </Checkbox>
                </div>
              )}
              <Button type="submit" icon="check" disabled={!hydrated || (p.large && !confirmLarge)} pending={applying}>
                {applying ? "Applying…" : `Apply ${changes} changes`}
              </Button>
            </form>
          )}
        </section>
      )}
    </div>
  );
}
