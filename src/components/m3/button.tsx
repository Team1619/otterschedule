import { cva, type VariantProps } from "class-variance-authority";
import Link from "next/link";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { Icon, type IconName } from "./icon";

/**
 * M3 common buttons. Filled for the one main action of a view; tonal for secondary actions
 * that still matter; outlined for alternatives; text for the least emphasis; danger for
 * destructive actions. 40px tall with a 48px touch target; `size="lg"` (48px) for the main
 * action on phone screens.
 */
export const buttonVariants = cva(
  [
    "state-layer touch-target focus-ring inline-flex items-center justify-center gap-2 rounded-shape-full",
    "text-label-l whitespace-nowrap select-none transition-[background-color,box-shadow] duration-150 ease-standard",
    "disabled:pointer-events-none aria-disabled:pointer-events-none",
  ],
  {
    variants: {
      variant: {
        filled:
          "bg-primary text-on-primary hover:shadow-elevation-1 disabled:bg-on-surface/12 disabled:text-on-surface/38",
        tonal:
          "bg-secondary-container text-on-secondary-container hover:shadow-elevation-1 disabled:bg-on-surface/12 disabled:text-on-surface/38",
        outlined:
          "border border-outline text-primary disabled:border-on-surface/12 disabled:text-on-surface/38",
        text: "text-primary disabled:text-on-surface/38",
        elevated:
          "bg-surface-container-low text-primary shadow-elevation-1 hover:shadow-elevation-2 disabled:bg-on-surface/12 disabled:text-on-surface/38 disabled:shadow-none",
        danger: "bg-error text-on-error hover:shadow-elevation-1 disabled:bg-on-surface/12 disabled:text-on-surface/38",
      },
      size: {
        md: "h-10 px-6 has-[svg:first-child]:pl-4",
        lg: "h-12 px-6 text-title-s has-[svg:first-child]:pl-5",
      },
    },
    compoundVariants: [{ variant: "text", class: "px-3 has-[svg:first-child]:pl-3" }],
    defaultVariants: { variant: "filled", size: "md" },
  },
);

type Variants = VariantProps<typeof buttonVariants>;
type Shared = Variants & { icon?: IconName; className?: string; children?: React.ReactNode };

/** A button. `pending` shows progress, keeps the label, and blocks repeat presses. */
export function Button({
  variant,
  size,
  icon,
  pending = false,
  className,
  children,
  disabled,
  type = "button",
  ...props
}: Shared & ComponentProps<"button"> & { pending?: boolean }) {
  return (
    <button
      type={type}
      disabled={disabled || pending}
      aria-busy={pending || undefined}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    >
      {pending ? <Spinner /> : icon && <Icon name={icon} size={18} />}
      {children}
    </button>
  );
}

/** A link that looks like a button: for navigation, never for actions. */
export function LinkButton({ variant, size, icon, className, children, ...props }: Shared & ComponentProps<typeof Link>) {
  return (
    <Link className={cn(buttonVariants({ variant, size }), className)} {...props}>
      {icon && <Icon name={icon} size={18} />}
      {children}
    </Link>
  );
}

function Spinner() {
  return (
    <svg viewBox="0 0 24 24" width={18} height={18} aria-hidden className="shrink-0 animate-spin">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="3" strokeDasharray="42 100" strokeLinecap="round" />
    </svg>
  );
}
