"use client";

import { useEffect, useId, useRef } from "react";
import { cn } from "@/lib/utils";

/**
 * M3 modal bottom sheet on the native <dialog> (focus trap, Escape and the top layer for free):
 * rises from the bottom edge on surface-container-low with extra-large top corners, a drag
 * handle and a scrim. The handle, a click on the scrim and Escape close it. Up to 640px wide,
 * centered on larger windows.
 */
export function BottomSheet({
  open,
  onClose,
  title,
  children,
  className,
}: {
  open: boolean;
  onClose: () => void;
  /** Names the sheet for screen readers. */
  title: string;
  children: React.ReactNode;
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
        "m3-sheet inset-x-0 mx-auto mt-auto mb-0 max-h-[calc(100dvh-4.5rem)] w-full max-w-160 overflow-y-auto",
        "rounded-t-shape-xl bg-surface-container-low pb-[env(safe-area-inset-bottom)] text-on-surface shadow-elevation-1",
        "[--field-bg:var(--md-sys-color-surface-container-low)] backdrop:bg-scrim/32",
        className,
      )}
    >
      <button type="button" aria-label="Close" onClick={onClose} className="focus-ring flex h-9 w-full items-end justify-center rounded-t-shape-xl">
        <span aria-hidden className="h-1 w-8 rounded-shape-full bg-on-surface-variant/40" />
      </button>
      <h2 id={titleId} className="sr-only">
        {title}
      </h2>
      <div className="pt-3 pb-4">{children}</div>
    </dialog>
  );
}
