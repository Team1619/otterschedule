import Link from "next/link";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { Icon, type IconName } from "./icon";

/*
 * Containers: cards, lists and dividers. Cards group one thing (a shift, a person); never put
 * a card inside a card. Lists carry most screens: rows of shifts, people, dates.
 */

const cardVariants = {
  // Each sets --field-bg so a text field's floating label masks its outline correctly.
  filled: "bg-surface-container-highest [--field-bg:var(--md-sys-color-surface-container-highest)]",
  elevated: "bg-surface-container-low shadow-elevation-1 [--field-bg:var(--md-sys-color-surface-container-low)]",
  outlined: "border border-outline-variant bg-surface",
} as const;

export function Card({
  variant = "outlined",
  className,
  ...props
}: ComponentProps<"div"> & { variant?: keyof typeof cardVariants }) {
  return <div className={cn("rounded-shape-md p-4", cardVariants[variant], className)} {...props} />;
}

/** A whole card that is one link (the content inside must not hold other links or buttons). */
export function CardLink({
  variant = "outlined",
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: keyof typeof cardVariants }) {
  return (
    <Link
      className={cn(
        "state-layer focus-ring block rounded-shape-md p-4 text-on-surface transition-shadow duration-150 ease-standard",
        cardVariants[variant],
        variant !== "outlined" && "hover:shadow-elevation-2",
        className,
      )}
      {...props}
    />
  );
}

export function List({ className, ...props }: ComponentProps<"ul">) {
  return <ul className={cn("py-2", className)} {...props} />;
}

type ItemContent = {
  headline: React.ReactNode;
  supporting?: React.ReactNode;
  /** A short line above the headline, such as a date over a shift name. */
  overline?: React.ReactNode;
  leadingIcon?: IconName;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
};

function ItemBody({ headline, supporting, overline, leadingIcon, leading, trailing }: ItemContent) {
  return (
    <>
      {leadingIcon && <Icon name={leadingIcon} className="text-on-surface-variant" />}
      {leading}
      <span className="min-w-0 flex-1">
        {overline && <span className="block text-label-m text-on-surface-variant">{overline}</span>}
        <span className="block text-body-l text-on-surface">{headline}</span>
        {supporting && <span className="block text-body-m text-on-surface-variant">{supporting}</span>}
      </span>
      {trailing && <span className="shrink-0 text-label-s text-on-surface-variant">{trailing}</span>}
    </>
  );
}

const itemClass = "flex min-h-14 items-center gap-4 px-4 py-2";

export function ListItem({ className, ...content }: ItemContent & { className?: string }) {
  return (
    <li className={cn(itemClass, className)}>
      <ItemBody {...content} />
    </li>
  );
}

/** A list row that navigates. */
export function ListItemLink({
  href,
  className,
  ...content
}: ItemContent & { href: ComponentProps<typeof Link>["href"]; className?: string }) {
  return (
    <li>
      <Link href={href} className={cn(itemClass, "state-layer focus-ring", className)}>
        <ItemBody {...content} trailing={content.trailing ?? <Icon name="chevron_right" className="text-on-surface-variant" />} />
      </Link>
    </li>
  );
}

export function Divider({ inset = false, className }: { inset?: boolean; className?: string }) {
  return <hr className={cn("border-0 border-t border-outline-variant", inset && "ml-4", className)} />;
}

/** A section heading inside a screen: title-small, on the content's own surface. */
export function SectionHeader({ children, className, ...props }: ComponentProps<"h2">) {
  return <h2 className={cn("px-4 pt-4 pb-2 text-title-s text-on-surface-variant", className)} {...props}>{children}</h2>;
}
