"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { IconButton } from "./icon-button";

/**
 * M3 snackbar: a brief message about something that just happened ("Signed up for Tuesday
 * evening"), with at most one action such as Undo. Hides itself after `duration` ms (paused
 * while the pointer is over it or it has focus) and sits above the navigation bar on phones.
 * Errors that need fixing belong next to the field or in a Banner, not here.
 */
export function Snackbar({
  open,
  message,
  onClose,
  action,
  duration = 6000,
  className,
}: {
  open: boolean;
  message: React.ReactNode;
  onClose: () => void;
  action?: { label: string; onClick: () => void };
  duration?: number;
  className?: string;
}) {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (!open || paused) return;
    const t = setTimeout(onClose, duration);
    return () => clearTimeout(t);
  }, [open, paused, duration, onClose]);
  return (
    <div
      role="status"
      aria-live="polite"
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className={cn(
        "fixed inset-x-4 bottom-20 z-40 mx-auto flex max-w-[min(42rem,calc(100%-2rem))] items-center gap-2 rounded-shape-xs",
        "bg-inverse-surface py-1 pr-1 pl-4 text-body-m text-inverse-on-surface shadow-elevation-3",
        "transition-[opacity,translate] duration-150 ease-standard medium:bottom-6 medium:left-24",
        open ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-2 opacity-0",
        className,
      )}
    >
      {open && (
        <>
          <p className="min-w-0 flex-1 py-2.5">{message}</p>
          {action && (
            <button
              type="button"
              onClick={() => {
                action.onClick();
                onClose();
              }}
              className="state-layer focus-ring h-10 shrink-0 rounded-shape-full px-3 text-label-l text-inverse-primary"
            >
              {action.label}
            </button>
          )}
          <IconButton icon="close" label="Dismiss" onClick={onClose} className="text-inverse-on-surface" />
        </>
      )}
    </div>
  );
}
