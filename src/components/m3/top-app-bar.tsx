import { cn } from "@/lib/utils";

/**
 * M3 small top app bar: the screen's title, an optional navigation control on the left (an
 * IconLink back, for screens below a destination) and up to three actions on the right.
 * Sticks to the top; the page content scrolls under it.
 */
export function TopAppBar({
  title,
  subtitle,
  navigation,
  actions,
  className,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  navigation?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        "sticky top-0 z-20 flex min-h-16 items-center gap-1 bg-surface px-1",
        !navigation && "pl-4",
        className,
      )}
    >
      {navigation}
      <div className={cn("min-w-0 flex-1", navigation && "px-1")}>
        <h1 className="truncate text-title-l text-on-surface">{title}</h1>
        {subtitle && <p className="truncate text-body-m text-on-surface-variant">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-1 pr-1">{actions}</div>}
    </header>
  );
}
