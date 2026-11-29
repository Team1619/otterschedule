import { cn } from "@/lib/utils";
import { ICON_PATHS, type IconName } from "./icon-paths";

export type { IconName };

/**
 * A Material Symbol (Rounded). Decorative by default (hidden from screen readers); pass
 * `label` when the icon alone carries meaning. Add names in scripts/build-icons.ts.
 */
export function Icon({
  name,
  filled = false,
  size = 24,
  label,
  className,
}: {
  name: IconName;
  filled?: boolean;
  size?: 18 | 20 | 24 | 40;
  label?: string;
  className?: string;
}) {
  const [outline, fill] = ICON_PATHS[name];
  return (
    <svg
      viewBox="0 -960 960 960"
      width={size}
      height={size}
      fill="currentColor"
      className={cn("shrink-0", className)}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true, focusable: false })}
    >
      <path d={filled ? fill : outline} />
    </svg>
  );
}
