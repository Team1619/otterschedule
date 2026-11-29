import Link from "next/link";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { Icon, type IconName } from "./icon";

const chip = cn(
  "state-layer touch-target focus-ring inline-flex h-8 items-center gap-2 rounded-shape-sm border border-outline-variant px-4",
  "text-label-l text-on-surface-variant whitespace-nowrap transition-colors duration-150 ease-standard",
  "disabled:pointer-events-none disabled:border-on-surface/12 disabled:text-on-surface/38",
);

/** Assist chip: a small action related to the content, such as "Copy link". */
export function AssistChip({ icon, children, className, type = "button", ...props }: ComponentProps<"button"> & { icon?: IconName }) {
  return (
    <button type={type} className={cn(chip, "text-on-surface", icon && "pl-2", className)} {...props}>
      {icon && <Icon name={icon} size={18} className="text-primary" />}
      {children}
    </button>
  );
}

/** A chip that navigates, e.g. a subteam filter that changes the URL. */
export function LinkChip({
  icon,
  selected = false,
  children,
  className,
  ...props
}: ComponentProps<typeof Link> & { icon?: IconName; selected?: boolean }) {
  return (
    <Link
      aria-current={selected ? "true" : undefined}
      className={cn(
        chip,
        selected && "border-transparent bg-secondary-container text-on-secondary-container",
        (icon || selected) && "pl-2",
        className,
      )}
      {...props}
    >
      {selected ? <Icon name="check" size={18} /> : icon && <Icon name={icon} size={18} />}
      {children}
    </Link>
  );
}

/**
 * Filter chip: a checkbox (or radio, with `type="radio"`) that reads as a chip, for forms
 * that filter, such as subteams on Coverage. Selected chips get a check mark.
 */
export function FilterChip({
  children,
  className,
  type = "checkbox",
  ...props
}: Omit<ComponentProps<"input">, "type"> & { type?: "checkbox" | "radio" }) {
  return (
    <label
      className={cn(
        chip,
        "cursor-pointer has-checked:border-transparent has-checked:bg-secondary-container has-checked:pl-2 has-checked:text-on-secondary-container",
        "has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-secondary",
        "has-disabled:pointer-events-none has-disabled:text-on-surface/38",
        className,
      )}
    >
      <input type={type} className="peer absolute inset-0 z-10 cursor-pointer appearance-none rounded-[inherit] opacity-0" {...props} />
      <Icon name="check" size={18} className="hidden peer-checked:block" />
      {children}
    </label>
  );
}
