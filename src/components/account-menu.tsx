"use client";

import Link from "next/link";
import { signOut } from "@/app/actions";
import { Avatar } from "@/components/avatar";
import { Icon, ThemeToggle } from "@/components/m3";
import type { ThemeMode } from "@/lib/theme/mode";

/**
 * The account button at the end of the top app bar: the person's picture or initials, opening
 * a menu with who is signed in, Settings, the color theme and Sign out. A native popover, so it opens, closes
 * on Escape or a click outside, and sits in the top layer without any script of its own.
 */
export function AccountMenu({
  name,
  pronouns,
  roles,
  photo,
  theme,
}: {
  name: string;
  pronouns: string | null;
  roles: string;
  photo: string | null;
  theme: ThemeMode;
}) {
  return (
    <>
      <button
        type="button"
        popoverTarget="account-menu"
        data-testid="viewer-name"
        title={`${name} · ${roles}`}
        className="state-layer touch-target focus-ring shrink-0 rounded-shape-full [anchor-name:--account]"
      >
        <Avatar name={name} src={photo} />
        <span className="sr-only">
          Account: {name} · {roles}
        </span>
      </button>
      <div
        id="account-menu"
        popover="auto"
        aria-label="Account"
        className="fixed inset-auto top-16 right-4 m-0 w-72 max-w-[calc(100vw-2rem)] rounded-shape-md bg-surface-container p-0 text-on-surface shadow-elevation-2"
        // Under the button where CSS anchor positioning works; other browsers ignore these
        // values and keep the top-16 right-4 fallback above.
        style={{ positionAnchor: "--account", top: "calc(anchor(bottom) + 4px)", right: "anchor(right)" } as React.CSSProperties}
      >
        <div className="flex items-center gap-3 px-4 pt-4 pb-3">
          <Avatar name={name} src={photo} />
          <div className="min-w-0">
            <p className="text-title-m">
              {name}
              {pronouns && <span className="text-body-m text-on-surface-variant"> ({pronouns})</span>}
            </p>
            <p className="text-body-m text-on-surface-variant">{roles}</p>
          </div>
        </div>
        <div className="border-t border-outline-variant py-2">
          <Link
            href="/settings"
            className="state-layer focus-ring flex h-12 w-full items-center gap-3 px-4 text-label-l text-on-surface"
            onClick={(e) => e.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover()}
          >
            <Icon name="settings" size={20} className="text-on-surface-variant" />
            Settings
          </Link>
        </div>
        <div className="border-t border-outline-variant px-4 py-3">
          <p className="mb-2 text-label-l text-on-surface-variant" id="account-theme">
            Theme
          </p>
          <ThemeToggle mode={theme} />
        </div>
        <form action={signOut} className="border-t border-outline-variant py-2">
          <button
            type="submit"
            className="state-layer focus-ring flex h-12 w-full items-center gap-3 px-4 text-left text-label-l text-on-surface"
          >
            <Icon name="logout" size={20} className="text-on-surface-variant" />
            Sign out
          </button>
        </form>
      </div>
    </>
  );
}
