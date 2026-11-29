"use client";

import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "./button";
import { Icon, type IconName } from "./icon";

/**
 * M3 basic dialog on the native <dialog> (focus trap, Escape and the top layer for free).
 * Only for decisions that must interrupt, such as confirming a destructive change; prefer
 * inline messages everywhere else.
 */
export function Dialog({
  open,
  onClose,
  title,
  icon,
  children,
  actions,
  className,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  icon?: IconName;
  children?: React.ReactNode;
  /** Buttons, right-aligned; the confirming action last. */
  actions: React.ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose(); // a click on the scrim
      }}
      className={cn(
        "m-auto w-[min(560px,calc(100%-3rem))] min-w-70 rounded-shape-xl bg-surface-container-high p-6 text-on-surface shadow-elevation-3",
        "[--field-bg:var(--md-sys-color-surface-container-high)] backdrop:bg-scrim/32",
        className,
      )}
    >
      {icon && <Icon name={icon} className="mx-auto mb-4 text-secondary" />}
      <h2 id={titleId} className={cn("text-headline-s", icon && "text-center")}>
        {title}
      </h2>
      {children && <div className="mt-4 text-body-m text-on-surface-variant">{children}</div>}
      <div className="mt-6 flex flex-wrap justify-end gap-2">{actions}</div>
    </dialog>
  );
}

/**
 * A submit button that asks first: opens a dialog, and submits its form (with its own
 * name and value) only on confirm. For destructive actions such as removing a template.
 */
export function ConfirmButton({
  children,
  title,
  description,
  confirmLabel,
  name,
  value,
  variant = "outlined",
  icon,
}: {
  children: React.ReactNode;
  title: string;
  description?: React.ReactNode;
  confirmLabel: string;
  name?: string;
  value?: string;
  variant?: "outlined" | "text" | "danger" | "tonal";
  icon?: IconName;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button ref={button} type="button" variant={variant} icon={icon} name={name} value={value} onClick={() => setOpen(true)}>
        {children}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        icon="warning"
        actions={
          <>
            <Button variant="text" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setOpen(false);
                const form = button.current?.form;
                if (!form) return;
                // Submit as if the original button had been pressed, so its name/value go along.
                const proxy = document.createElement("button");
                proxy.type = "submit";
                proxy.hidden = true;
                if (name) proxy.name = name;
                if (value) proxy.value = value;
                form.append(proxy);
                form.requestSubmit(proxy);
                proxy.remove();
              }}
            >
              {confirmLabel}
            </Button>
          </>
        }
      >
        {description}
      </Dialog>
    </>
  );
}
