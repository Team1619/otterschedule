import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { Icon, type IconName } from "./icon";

/*
 * Status and progress: badges, progress indicators, banners and tooltips. All server-rendered.
 */

/** A small count or dot on an icon, such as unread changes. `count` 0 hides it. */
export function Badge({ count, label, className }: { count?: number; label: string; className?: string }) {
  if (count === 0) return null;
  const dot = count === undefined;
  return (
    <span
      className={cn(
        "inline-flex items-center justify-center rounded-shape-full bg-error text-label-s text-on-error",
        dot ? "size-1.5" : "h-4 min-w-4 px-1",
        className,
      )}
    >
      {!dot && <span aria-hidden>{count! > 999 ? "999+" : count}</span>}
      <span className="sr-only">{label}</span>
    </span>
  );
}

/** Linear progress: determinate with `value` (0 to 1), otherwise indeterminate. */
export function LinearProgress({ value, label, className }: { value?: number; label: string; className?: string }) {
  const known = value !== undefined;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={known ? 0 : undefined}
      aria-valuemax={known ? 100 : undefined}
      aria-valuenow={known ? Math.round(value * 100) : undefined}
      className={cn("relative h-1 overflow-hidden rounded-shape-full bg-secondary-container", className)}
    >
      <div
        className={cn(
          "absolute inset-y-0 left-0 rounded-shape-full bg-primary",
          known ? "transition-[width] duration-250 ease-standard" : "w-2/5 animate-[m3-indeterminate_1.6s_var(--ease-standard)_infinite]",
        )}
        style={known ? { width: `${Math.min(1, Math.max(0, value)) * 100}%` } : undefined}
      />
    </div>
  );
}

/** Circular progress, indeterminate: a loading state inside a button or a small area. */
export function CircularProgress({ label, size = 40, className }: { label: string; size?: 24 | 40; className?: string }) {
  return (
    <svg role="progressbar" aria-label={label} viewBox="0 0 48 48" width={size} height={size} className={cn("animate-spin text-primary", className)}>
      <circle cx="24" cy="24" r="20" fill="none" stroke="currentColor" strokeWidth="4" strokeDasharray="90 200" strokeLinecap="round" />
    </svg>
  );
}

const tones = {
  info: { box: "bg-secondary-container text-on-secondary-container", icon: "info" },
  success: { box: "bg-success-container text-on-success-container", icon: "check_circle" },
  warning: { box: "bg-warning-container text-on-warning-container", icon: "warning" },
  error: { box: "bg-error-container text-on-error-container", icon: "error" },
} satisfies Record<string, { box: string; icon: IconName }>;

/**
 * A message in the page flow (not a popup): a rule a change would break, a cancelled shift,
 * a saved setting. `role` defaults to status; use "alert" for errors that need attention now.
 */
export function Banner({
  tone = "info",
  title,
  children,
  action,
  className,
  role,
  testId,
}: {
  tone?: keyof typeof tones;
  title?: React.ReactNode;
  children?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  role?: "status" | "alert";
  testId?: string;
}) {
  const t = tones[tone];
  return (
    <div
      role={role ?? (tone === "error" ? "alert" : "status")}
      data-testid={testId}
      className={cn("flex gap-3 rounded-shape-md p-4", t.box, className)}
    >
      <Icon name={t.icon} className="mt-0.5" />
      <div className="min-w-0 flex-1 space-y-1">
        {title && <p className="text-title-s">{title}</p>}
        {children && <div className="text-body-m">{children}</div>}
        {action && <div className="pt-2">{action}</div>}
      </div>
    </div>
  );
}

/**
 * Plain tooltip: shows `text` on hover and keyboard focus of the wrapped control and names
 * it for screen readers. Only for short hints; never the only place information lives.
 * It takes no layout space until shown; use `align="end"` for controls near the right edge.
 */
export function Tooltip({
  text,
  align = "center",
  children,
  className,
}: { text: string; align?: "center" | "start" | "end"; children: React.ReactElement } & Pick<ComponentProps<"span">, "className">) {
  return (
    <span className={cn("group/tip relative inline-flex", className)}>
      {children}
      <span
        role="tooltip"
        className={cn(
          "pointer-events-none absolute top-full z-20 mt-1 hidden w-max max-w-60 rounded-shape-xs bg-inverse-surface px-2 py-1",
          "text-body-s text-inverse-on-surface group-hover/tip:block group-focus-within/tip:block",
          align === "center" && "left-1/2 -translate-x-1/2",
          align === "start" && "left-0",
          align === "end" && "right-0",
        )}
      >
        {text}
      </span>
    </span>
  );
}

/**
 * An empty state that teaches: what would be here, and what to do about it. For "no active
 * season yet", "nobody has signed up", and the like.
 */
export function EmptyState({
  icon = "info",
  title,
  children,
  action,
  className,
}: {
  icon?: IconName;
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center gap-3 rounded-shape-lg bg-surface-container-low px-6 py-10 text-center", className)}>
      <Icon name={icon} size={40} className="text-on-surface-variant" />
      <p className="text-title-m text-on-surface">{title}</p>
      {children && <div className="max-w-prose text-body-m text-on-surface-variant">{children}</div>}
      {action}
    </div>
  );
}
