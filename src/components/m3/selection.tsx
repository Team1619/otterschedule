import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { ICON_PATHS } from "./icon-paths";

/*
 * M3 checkbox, radio button and switch: native inputs restyled, so they work in plain forms
 * with no client script and keep the browser's keyboard and form behavior. Each takes its
 * label as children; the whole row is the 48px target.
 */

const row = "group/sel inline-flex min-h-12 cursor-pointer items-center gap-3 text-body-l text-on-surface has-disabled:cursor-default has-disabled:text-on-surface/38";

/** The 40px round state layer behind a checkbox or radio. */
const halo = cn(
  "relative grid size-10 shrink-0 place-items-center rounded-shape-full",
  "before:pointer-events-none before:absolute before:inset-0 before:rounded-shape-full before:bg-on-surface before:opacity-0 before:transition-opacity before:duration-150",
  "group-hover/sel:before:opacity-8 has-checked:before:bg-primary has-focus-visible:before:opacity-10",
  "has-focus-visible:outline-3 has-focus-visible:outline-secondary has-focus-visible:outline-offset-0",
  "group-has-disabled/sel:before:opacity-0",
);

const checkPath = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -960 960 960"><path d="${ICON_PATHS.check[0]}"/></svg>`,
)}`;

export function Checkbox({ children, className, ...props }: Omit<ComponentProps<"input">, "type">) {
  return (
    <label className={cn(row, className)}>
      <span className={halo}>
        <input
          type="checkbox"
          className={cn(
            "peer relative size-[18px] cursor-[inherit] appearance-none rounded-[2px] border-2 border-on-surface-variant outline-none",
            "checked:border-primary checked:bg-primary disabled:border-on-surface/38 disabled:checked:border-transparent disabled:checked:bg-on-surface/38",
            "group-has-[[aria-invalid=true]]/sel:border-error",
          )}
          {...props}
        />
        <span
          aria-hidden
          className="pointer-events-none absolute size-[18px] scale-50 bg-on-primary opacity-0 transition-[opacity,transform] duration-150 ease-standard peer-checked:scale-100 peer-checked:opacity-100 peer-disabled:bg-surface"
          style={{ maskImage: `url("${checkPath}")`, maskSize: "18px", WebkitMaskImage: `url("${checkPath}")`, WebkitMaskSize: "18px" }}
        />
      </span>
      {children}
    </label>
  );
}

export function Radio({ children, className, ...props }: Omit<ComponentProps<"input">, "type">) {
  return (
    <label className={cn(row, className)}>
      <span className={halo}>
        <input
          type="radio"
          className={cn(
            "peer size-5 cursor-[inherit] appearance-none rounded-shape-full border-2 border-on-surface-variant outline-none",
            "checked:border-primary disabled:border-on-surface/38",
          )}
          {...props}
        />
        <span
          aria-hidden
          className="pointer-events-none absolute size-2.5 scale-0 rounded-shape-full bg-primary transition-transform duration-150 ease-standard peer-checked:scale-100 peer-disabled:bg-on-surface/38"
        />
      </span>
      {children}
    </label>
  );
}

/** M3 switch: for settings that apply at once. In a form that saves, a checkbox is usually clearer. */
export function Switch({ children, className, ...props }: Omit<ComponentProps<"input">, "type" | "role">) {
  return (
    <label className={cn(row, "justify-between gap-4", className)}>
      {children}
      <span className="relative inline-flex h-8 w-13 shrink-0 items-center">
        <input
          type="checkbox"
          role="switch"
          className={cn(
            "peer absolute inset-0 cursor-[inherit] appearance-none rounded-shape-full border-2 border-outline bg-surface-container-highest outline-none",
            "transition-colors duration-150 ease-standard checked:border-primary checked:bg-primary",
            "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-secondary",
            "disabled:border-on-surface/12 disabled:bg-surface-container-highest disabled:checked:bg-on-surface/12",
          )}
          {...props}
        />
        <span
          aria-hidden
          className={cn(
            "pointer-events-none relative left-2 size-4 rounded-shape-full bg-outline transition-[left,width,height,background-color] duration-150 ease-standard",
            "peer-checked:left-6 peer-checked:size-6 peer-checked:bg-on-primary",
            "peer-disabled:bg-on-surface/38 peer-disabled:peer-checked:bg-surface",
          )}
        />
      </span>
    </label>
  );
}
