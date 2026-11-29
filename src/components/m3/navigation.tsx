"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { Icon, type IconName } from "./icon";

export interface Destination {
  href: string;
  label: string;
  icon: IconName;
  /** A count shown on the icon, such as pending calendar changes. */
  badge?: number;
  /** On the rail only: phones show at most five destinations, so extras live elsewhere too. */
  railOnly?: boolean;
}

/** A destination is current on its own path and below it ("/planner" for "/planner/season"). */
export function isCurrent(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function Indicator({ icon, current, badge }: { icon: IconName; current: boolean; badge?: number }) {
  return (
    <span
      className={cn(
        "relative inline-flex h-8 w-14 items-center justify-center rounded-shape-full transition-colors duration-150 ease-standard",
        current ? "bg-secondary-container text-on-secondary-container" : "text-on-surface-variant group-hover/nav:bg-on-surface/8",
      )}
    >
      <Icon name={icon} filled={current} />
      {badge ? (
        <span aria-hidden className="absolute top-0.5 left-8 inline-flex h-4 min-w-4 items-center justify-center rounded-shape-full bg-error px-1 text-label-s text-on-error">
          {badge > 99 ? "99+" : badge}
        </span>
      ) : null}
    </span>
  );
}

function Item({ d, pathname, rail }: { d: Destination; pathname: string; rail: boolean }) {
  const current = isCurrent(pathname, d.href);
  return (
    <li className={rail ? "" : "flex-1"}>
      <Link
        href={d.href}
        aria-current={current ? "page" : undefined}
        className={cn(
          "group/nav focus-ring flex flex-col items-center gap-1 rounded-shape-md text-label-m",
          rail ? "w-20 py-1" : "min-h-16 justify-center py-3",
          current ? "text-on-surface" : "text-on-surface-variant",
        )}
      >
        <Indicator icon={d.icon} current={current} badge={d.badge} />
        <span className={cn(current && "font-semibold")}>{d.label}</span>
        {d.badge ? <span className="sr-only">, {d.badge} new</span> : null}
      </Link>
    </li>
  );
}

/**
 * The app's main navigation, by window size: a navigation bar along the bottom on phones
 * (compact), a navigation rail on the left from 600px. Three to five destinations; group the
 * rest behind one of them (Planner holds the planner tools).
 */
export function AppNavigation({ destinations, label = "Main" }: { destinations: Destination[]; label?: string }) {
  const pathname = usePathname();
  return (
    <>
      <nav
        aria-label={label}
        className="fixed inset-x-0 bottom-0 z-30 bg-surface-container pb-[env(safe-area-inset-bottom)] medium:hidden"
      >
        <ul className="flex">
          {destinations
            .filter((d) => !d.railOnly)
            .map((d) => (
              <Item key={d.href} d={d} pathname={pathname} rail={false} />
            ))}
        </ul>
      </nav>
      <nav aria-label={label} className="fixed inset-y-0 left-0 z-30 hidden w-20 bg-surface pt-11 medium:block">
        <ul className="flex flex-col items-center gap-3">
          {destinations.map((d) => (
            <Item key={d.href} d={d} pathname={pathname} rail />
          ))}
        </ul>
      </nav>
    </>
  );
}
