import Link from "next/link";
import { cookies } from "next/headers";
import { AccountMenu } from "@/components/account-menu";
import { photoUrl } from "@/components/avatar";
import { TeamLogo } from "@/components/team-logo";
import { prisma } from "@/lib/db";
import { getBrand } from "@/lib/brand/assets";
import { AppNavigation, type Destination, type IconName } from "@/components/m3";
import { roleLine } from "@/lib/home";
import { navItemsFor, type Viewer } from "@/lib/permissions";
import { getTeam } from "@/lib/team";
import { teamLabel } from "@/lib/team-config";
import { parseThemeMode, THEME_COOKIE } from "@/lib/theme/mode";

const ICONS: Record<string, IconName> = {
  "/": "home",
  "/my-shifts": "event_available",
  "/calendar": "calendar_month",
  "/coverage": "fact_check",
  "/subteam": "groups",
  "/meals": "restaurant",
  "/planner": "tune",
  "/admin": "admin_panel_settings",
};

/**
 * The signed-in frame: a top app bar (team, and an account menu with the theme and sign out), the main
 * navigation (a bar along the bottom on phones, a rail on the left from 600px) and the page.
 * Phones show at most five destinations: for planners, My subteam, Meals and Admin live on
 * the rail and in the Planner hub.
 */
export async function AppShell({ viewer, children }: { viewer: Viewer; children: React.ReactNode }) {
  const [team, brand, jar, me] = await Promise.all([
    getTeam(),
    getBrand(),
    cookies(),
    prisma.person.findUnique({ where: { id: viewer.id }, select: { pronouns: true, photo: { select: { hash: true } } } }),
  ]);
  const items = navItemsFor(viewer);
  const crowded = items.length > 5;
  const destinations: Destination[] = items.map((i) => ({
    href: i.href,
    label: i.label,
    icon: ICONS[i.href] ?? "home",
    railOnly: crowded && (i.href === "/subteam" || i.href === "/meals" || i.href === "/admin"),
  }));
  return (
    <div className="min-h-dvh medium:pl-20">
      <AppNavigation destinations={destinations} />
      <header className="sticky top-0 z-20 bg-surface">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-2 px-4 medium:px-6">
          <Link href="/" className="focus-ring flex min-w-0 shrink items-center gap-3 rounded-shape-sm text-title-l text-on-surface">
            <TeamLogo brand={brand} className="h-10 max-w-32 shrink-0" />
            <span className="truncate">{teamLabel(team)}</span>
          </Link>
          <span className="flex-1" />
          <AccountMenu
            name={viewer.displayName}
            pronouns={me?.pronouns ?? null}
            roles={roleLine(viewer)}
            photo={photoUrl(viewer.id, me?.photo?.hash)}
            theme={parseThemeMode(jar.get(THEME_COOKIE)?.value)}
          />
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 pt-2 pb-28 medium:px-6 medium:pb-12">{children}</main>
    </div>
  );
}
