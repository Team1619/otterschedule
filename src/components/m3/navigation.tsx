"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { Icon, type IconName } from "./icon";
import { BottomSheet } from "./sheet";

export interface Destination {
  href: string;
  label: string;
  icon: IconName;
  /** A count shown on the icon, such as pending calendar changes. */
  badge?: number;
  /** On phones, inside More: the navigation bar holds five, so the rest open in a sheet. */
  more?: boolean;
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

const itemClass = (rail: boolean, current: boolean) =>
  cn(
    "group/nav focus-ring flex flex-col items-center gap-1 rounded-shape-md text-label-m",
    rail ? "w-20 py-1" : "min-h-16 w-full justify-center py-3",
    current ? "text-on-surface" : "text-on-surface-variant",
  );

function Item({ d, pathname, rail }: { d: Destination; pathname: string; rail: boolean }) {
  const current = isCurrent(pathname, d.href);
  return (
    <li className={rail ? "" : "flex-1"}>
      <Link href={d.href} aria-current={current ? "page" : undefined} className={itemClass(rail, current)}>
        <Indicator icon={d.icon} current={current} badge={d.badge} />
        <span className={cn(current && "font-semibold")}>{d.label}</span>
        {d.badge ? <span className="sr-only">, {d.badge} new</span> : null}
      </Link>
    </li>
  );
}

/**
 * The navigation bar's last item when there are more than five destinations: opens a bottom
 * sheet listing the rest, each with its icon, the current one marked as in a navigation drawer.
 */
function More({ items, pathname }: { items: Destination[]; pathname: string }) {
  const [open, setOpen] = useState(false);
  const current = items.some((d) => isCurrent(pathname, d.href));
  const badge = items.reduce((n, d) => n + (d.badge ?? 0), 0);
  return (
    <li className="flex-1">
      <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)} className={itemClass(false, current)}>
        <Indicator icon="more_horiz" current={current} badge={badge || undefined} />
        <span className={cn(current && "font-semibold")}>More</span>
        {badge ? <span className="sr-only">, {badge} new</span> : null}
      </button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title="More destinations">
        <ul className="px-3" data-testid="more-sheet">
          {items.map((d) => {
            const here = isCurrent(pathname, d.href);
            return (
              <li key={d.href}>
                <Link
                  href={d.href}
                  aria-current={here ? "page" : undefined}
                  onClick={() => setOpen(false)}
                  className={cn(
                    "state-layer focus-ring flex h-14 items-center gap-3 rounded-shape-full px-4 text-label-l",
                    here ? "bg-secondary-container text-on-secondary-container" : "text-on-surface-variant",
                  )}
                >
                  <Icon name={d.icon} filled={here} />
                  <span className="flex-1">{d.label}</span>
                  {d.badge ? <span className="text-label-l">{d.badge > 99 ? "99+" : d.badge}</span> : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </BottomSheet>
    </li>
  );
}

/**
 * The app's main navigation, by window size: a navigation bar along the bottom on phones
 * (compact), a navigation rail on the left from 600px. The rail shows every destination; the bar
 * shows up to five, and destinations marked `more` open from its last item, More.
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
            .filter((d) => !d.more)
            .map((d) => (
              <Item key={d.href} d={d} pathname={pathname} rail={false} />
            ))}
          {destinations.some((d) => d.more) && <More items={destinations.filter((d) => d.more)} pathname={pathname} />}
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
