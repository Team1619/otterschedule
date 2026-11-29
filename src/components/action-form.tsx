"use client";

import { startTransition, useActionState, useEffect, useRef, useSyncExternalStore } from "react";

const noSubscribe = () => () => {};
/** False during server render and before hydration; true once React handles events. */
function useHydrated() {
  return useSyncExternalStore(noSubscribe, () => true, () => false);
}
import { cn } from "@/lib/utils";

export type ActionState = {
  ok: boolean;
  message?: string;
  errors?: string[];
  /** Rules the change would break: shown with a "Save anyway" button (planner edits). */
  warnings?: string[];
  /** Overrides for that box, e.g. a member at a subteam's cap: "Sign up anyway". */
  warningTitle?: string;
  confirmLabel?: string;
} | null;

/**
 * A form bound to a server action that returns ActionState. Shows the action's errors or
 * success message under the fields.
 */
export function ActionForm({
  action,
  children,
  className,
  submitLabel = "Save",
  confirm,
  testId,
  resetOnSuccess = false,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  children?: React.ReactNode;
  className?: string;
  submitLabel?: string;
  confirm?: string;
  testId?: string;
  /** Clear the fields after a successful save (for "add" forms). */
  resetOnSuccess?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const formRef = useRef<HTMLFormElement>(null);
  const hydrated = useHydrated();

  useEffect(() => {
    if (resetOnSuccess && state?.ok) formRef.current?.reset();
  }, [state, resetOnSuccess]);

  return (
    <form
      ref={formRef}
      // Never let the browser submit on its own (before hydration): a plain GET would put the
      // fields, such as a drop note, in the URL. The button stays disabled until React is ready.
      method="post"
      className={cn("space-y-3", className)}
      data-testid={testId}
      // Submit through onSubmit rather than the action prop: React resets a form after an
      // action prop runs, which would wipe what the planner typed when validation fails.
      onSubmit={(e) => {
        e.preventDefault();
        if (confirm && !window.confirm(confirm)) return;
        const data = new FormData(e.currentTarget);
        startTransition(() => formAction(data));
      }}
    >
      {children}
      <button
        type="submit"
        disabled={pending || !hydrated}
        className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
      >
        {pending ? "Saving…" : submitLabel}
      </button>
      {state && !state.ok && state.warnings && (
        <div
          role="alertdialog"
          aria-label={state.warningTitle ?? "This change breaks a rule"}
          className="space-y-2 rounded-md border border-danger/60 p-3 text-sm"
        >
          <p className="font-medium">
            {state.warningTitle ?? `This change breaks ${state.warnings.length === 1 ? "a rule" : "these rules"}`}:
          </p>
          <ul className="list-disc space-y-1 pl-5">
            {state.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
          <button
            type="button"
            disabled={pending}
            className="inline-flex min-h-11 items-center rounded-md border border-danger px-4 font-medium text-danger"
            onClick={() => {
              const data = new FormData(formRef.current!);
              data.set("confirmed", "yes");
              startTransition(() => formAction(data));
            }}
          >
            {state.confirmLabel ?? "Save anyway"}
          </button>
        </div>
      )}
      {state && !state.ok && !state.warnings && (
        <ul role="alert" className="space-y-1 text-sm text-danger">
          {(state.errors ?? [state.message]).map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      {state?.ok && state.message && (
        <p role="status" className="text-sm text-muted-foreground">
          {state.message}
        </p>
      )}
    </form>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1">
      <span className="block text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
    </label>
  );
}

export const inputClass =
  "block min-h-11 w-full rounded-md border border-border bg-background px-3 text-base focus-visible:outline-2 focus-visible:outline-ring";
