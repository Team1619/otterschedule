import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { Icon, type IconName } from "./icon";

/**
 * An expandable section on the native <details>, so it works without script and keeps the
 * browser's keyboard behavior: the summary is a 48px row with a chevron that turns when open.
 * `variant="outlined"` draws it as a card; `plain` is a row inside a list or card.
 */
export function Disclosure({
  summary,
  supporting,
  icon,
  variant = "outlined",
  children,
  className,
  ...props
}: Omit<ComponentProps<"details">, "children"> & {
  summary: React.ReactNode;
  supporting?: React.ReactNode;
  icon?: IconName;
  variant?: "outlined" | "plain";
  children?: React.ReactNode;
}) {
  return (
    <details
      className={cn(
        "group/disc",
        variant === "outlined" && "rounded-shape-md border border-outline-variant",
        className,
      )}
      {...props}
    >
      {/* The summary keeps its native display, so browsers still expose it as an expandable
          button; the row layout lives on the span inside. */}
      <summary
        className={cn(
          "focus-ring cursor-pointer list-none [&::-webkit-details-marker]:hidden",
          variant === "outlined" ? "rounded-shape-md group-open/disc:rounded-b-none" : "rounded-shape-sm",
        )}
      >
        <span className="state-layer flex min-h-12 items-center gap-3 rounded-[inherit] px-4 py-2">
          {icon && <Icon name={icon} className="text-on-surface-variant" />}
          <span className="min-w-0 flex-1">
            <span className="block text-title-s text-on-surface">{summary}</span>
            {supporting && <span className="block text-body-m text-on-surface-variant">{supporting}</span>}
          </span>
          <Icon
            name="keyboard_arrow_down"
            className="text-on-surface-variant transition-transform duration-150 ease-standard group-open/disc:rotate-180"
          />
        </span>
      </summary>
      <div className={cn(variant === "outlined" ? "border-t border-outline-variant p-4" : "px-4 pt-1 pb-3")}>{children}</div>
    </details>
  );
}
