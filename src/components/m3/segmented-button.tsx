import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { Icon, type IconName } from "./icon";

/**
 * M3 segmented button: 2 to 5 options in one outlined row, built from native radios (or
 * checkboxes with `multiple`), so it works in forms and with the keyboard as is. For views
 * like Week / Month, or a shift's M / A / E.
 */
export function SegmentedButton({
  name,
  legend,
  options,
  value,
  multiple = false,
  className,
  onChange,
}: {
  name: string;
  /** Names the group for screen readers; shown only to them. */
  legend: string;
  options: { value: string; label: string; icon?: IconName; disabled?: boolean }[];
  /** The selected value(s), uncontrolled (defaultChecked). */
  value?: string | string[];
  multiple?: boolean;
  className?: string;
  onChange?: ComponentProps<"input">["onChange"];
}) {
  const selected = new Set(Array.isArray(value) ? value : value ? [value] : []);
  return (
    <fieldset className={cn("inline-flex", className)}>
      <legend className="sr-only">{legend}</legend>
      {options.map((o, i) => (
        <label
          key={o.value}
          className={cn(
            "state-layer group/seg inline-flex h-10 min-w-12 flex-1 cursor-pointer items-center justify-center gap-2 border border-outline px-3",
            "text-label-l text-on-surface whitespace-nowrap",
            "has-checked:bg-secondary-container has-checked:text-on-secondary-container",
            "has-focus-visible:z-10 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-secondary",
            "has-disabled:cursor-default has-disabled:border-on-surface/12 has-disabled:text-on-surface/38",
            i === 0 ? "rounded-l-shape-full" : "-ml-px",
            i === options.length - 1 && "rounded-r-shape-full",
          )}
        >
          <input
            type={multiple ? "checkbox" : "radio"}
            name={name}
            value={o.value}
            defaultChecked={selected.has(o.value)}
            disabled={o.disabled}
            onChange={onChange}
            className="peer absolute inset-0 z-10 cursor-pointer appearance-none rounded-[inherit] opacity-0"
          />
          <Icon name="check" size={18} className="hidden peer-checked:block" />
          {o.icon && <Icon name={o.icon} size={18} className="peer-checked:hidden" />}
          {o.label}
        </label>
      ))}
    </fieldset>
  );
}
