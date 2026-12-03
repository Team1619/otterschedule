"use client";

import { startTransition, useActionState, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button, type IconName } from "@/components/m3";
import { Dialog } from "@/components/m3/dialog";
import { Icon } from "@/components/m3/icon";
import { cn } from "@/lib/utils";

const noSubscribe = () => () => {};
/** False during server render and before hydration; true once React handles events. */
function useHydrated() {
  return useSyncExternalStore(noSubscribe, () => true, () => false);
}

export type ActionState = {
  ok: boolean;
  message?: string;
  errors?: string[];
  /** Rules the change would break: shown with a "Save anyway" button (planner edits). */
  warnings?: string[];
  /** Overrides for that box, e.g. a member at a subteam's cap: "Sign up anyway". */
  warningTitle?: string;
  confirmLabel?: string;
  /** The signup a sign-up just made, for an Undo. */
  signupId?: string;
} | null;

/** Ask before submitting: a short question, the detail, and the action's own name. */
export interface Confirm {
  title: string;
  body?: string;
  confirmLabel: string;
}

type Variant = "filled" | "tonal" | "outlined" | "text" | "danger";

/**
 * A form bound to a server action that returns ActionState. Shows the action's errors, the
 * rules a change would break (with a "Save anyway"), or its success message under the fields.
 * With `confirm`, the submit opens a dialog first.
 */
export function ActionForm({
  action,
  children,
  className,
  submitLabel = "Save",
  submitVariant = "filled",
  submitIcon,
  confirm,
  testId,
  resetOnSuccess = false,
}: {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  children?: React.ReactNode;
  className?: string;
  submitLabel?: string;
  submitVariant?: Variant;
  submitIcon?: IconName;
  confirm?: Confirm;
  testId?: string;
  /** Clear the fields after a successful save (for "add" forms). */
  resetOnSuccess?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const formRef = useRef<HTMLFormElement>(null);
  const hydrated = useHydrated();
  const [asking, setAsking] = useState<FormData | null>(null);

  useEffect(() => {
    if (resetOnSuccess && state?.ok) formRef.current?.reset();
  }, [state, resetOnSuccess]);

  return (
    <form
      ref={formRef}
      // Never let the browser submit on its own (before hydration): a plain GET would put the
      // fields, such as a drop note, in the URL. The button stays disabled until React is ready.
      method="post"
      className={cn("space-y-4", className)}
      data-testid={testId}
      // Submit through onSubmit rather than the action prop: React resets a form after an
      // action prop runs, which would wipe what the planner typed when validation fails.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        if (confirm) setAsking(data);
        else startTransition(() => formAction(data));
      }}
    >
      {children}
      <Button type="submit" variant={submitVariant} icon={submitIcon} disabled={!hydrated} pending={pending}>
        {pending ? "Saving…" : submitLabel}
      </Button>
      {confirm && (
        <Dialog
          open={asking !== null}
          onClose={() => setAsking(null)}
          title={confirm.title}
          icon="warning"
          actions={
            <>
              <Button variant="text" onClick={() => setAsking(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  const data = asking;
                  setAsking(null);
                  if (data) startTransition(() => formAction(data));
                }}
              >
                {confirm.confirmLabel}
              </Button>
            </>
          }
        >
          {confirm.body}
        </Dialog>
      )}
      {state && !state.ok && state.warnings && (
        <div
          role="alertdialog"
          aria-label={state.warningTitle ?? "This change breaks a rule"}
          className="space-y-3 rounded-shape-md bg-error-container p-4 text-on-error-container"
        >
          <p className="flex items-center gap-2 text-title-s">
            <Icon name="warning" size={20} />
            {state.warningTitle ?? `This change breaks ${state.warnings.length === 1 ? "a rule" : "these rules"}`}:
          </p>
          <ul className="list-disc space-y-1 pl-9 text-body-m">
            {state.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
          <Button
            variant="danger"
            disabled={pending}
            onClick={() => {
              const data = new FormData(formRef.current!);
              data.set("confirmed", "yes");
              startTransition(() => formAction(data));
            }}
          >
            {state.confirmLabel ?? "Save anyway"}
          </Button>
        </div>
      )}
      {state && !state.ok && !state.warnings && (
        <ul role="alert" className="space-y-1 text-body-m text-error">
          {(state.errors ?? [state.message]).map((e) => (
            <li key={e} className="flex items-start gap-2">
              <Icon name="error" size={20} className="mt-px" />
              {e}
            </li>
          ))}
        </ul>
      )}
      {state?.ok && state.message && (
        <p role="status" className="flex items-center gap-2 text-body-m text-on-surface-variant">
          <Icon name="check_circle" size={20} className="text-success" />
          {state.message}
        </p>
      )}
    </form>
  );
}
