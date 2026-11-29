import { cva, type VariantProps } from "class-variance-authority";
import Link from "next/link";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { Icon, type IconName } from "./icon";

const iconButtonVariants = cva(
  [
    "state-layer touch-target focus-ring inline-flex size-10 shrink-0 items-center justify-center rounded-shape-full",
    "transition-colors duration-150 ease-standard disabled:pointer-events-none disabled:text-on-surface/38",
  ],
  {
    variants: {
      variant: {
        standard: "text-on-surface-variant aria-pressed:text-primary",
        filled: "bg-primary text-on-primary disabled:bg-on-surface/12",
        tonal: "bg-secondary-container text-on-secondary-container disabled:bg-on-surface/12",
        outlined: "border border-outline-variant text-on-surface-variant aria-pressed:border-transparent aria-pressed:bg-inverse-surface aria-pressed:text-inverse-on-surface",
      },
    },
    defaultVariants: { variant: "standard" },
  },
);

type Shared = VariantProps<typeof iconButtonVariants> & {
  icon: IconName;
  /** Required: an icon button has no visible text. */
  label: string;
  className?: string;
};

/** An M3 icon button. Pass `aria-pressed` to make it a toggle; the icon fills when pressed. */
export function IconButton({ icon, label, variant, className, type = "button", ...props }: Shared & Omit<ComponentProps<"button">, "children">) {
  const pressed = props["aria-pressed"] === true || props["aria-pressed"] === "true";
  return (
    <button type={type} aria-label={label} title={label} className={cn(iconButtonVariants({ variant }), className)} {...props}>
      <Icon name={icon} filled={pressed} />
    </button>
  );
}

export function IconLink({ icon, label, variant, className, ...props }: Shared & Omit<ComponentProps<typeof Link>, "children">) {
  return (
    <Link aria-label={label} title={label} className={cn(iconButtonVariants({ variant }), className)} {...props}>
      <Icon name={icon} />
    </Link>
  );
}

/**
 * M3 floating action button: the one primary action of a screen, such as "Sign up" on a
 * week. Extended (with a label) unless `label` is only for screen readers.
 */
export function Fab({
  icon,
  children,
  className,
  type = "button",
  ...props
}: ComponentProps<"button"> & { icon: IconName; children?: React.ReactNode }) {
  return (
    <button
      type={type}
      className={cn(
        "state-layer focus-ring inline-flex h-14 min-w-14 items-center justify-center gap-3 rounded-shape-lg",
        "bg-primary-container text-on-primary-container shadow-elevation-3 transition-shadow duration-150 ease-standard hover:shadow-elevation-4",
        children ? "pr-5 pl-4 text-label-l" : "",
        className,
      )}
      {...props}
    >
      <Icon name={icon} />
      {children}
    </button>
  );
}
