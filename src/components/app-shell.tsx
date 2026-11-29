import Link from "next/link";
import { cookies } from "next/headers";
import { signOut } from "@/app/actions";
import { AppNavigation, IconButton, ThemeCycleButton, type Destination, type IconName } from "@/components/m3";
import { isPlanner, kindLabel, navItemsFor, type Viewer } from "@/lib/permissions";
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
 * The signed-in frame: a top app bar (team, who is signed in, theme, sign out), the main
 * navigation (a bar along the bottom on phones, a rail on the left from 600px) and the page.
 * Phones show at most five destinations: for planners, My subteam, Meals and Admin live on
 * the rail and in the Planner hub.
 */
export async function AppShell({ viewer, children }: { viewer: Viewer; children: React.ReactNode }) {
  const [team, jar] = await Promise.all([getTeam(), cookies()]);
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
          <Link href="/" className="focus-ring shrink-0 rounded-shape-sm text-title-l text-on-surface">
            {teamLabel(team)}
          </Link>
          <span
            className="min-w-0 flex-1 truncate text-right text-body-m text-on-surface-variant"
            data-testid="viewer-name"
            title={viewer.displayName}
          >
            {viewer.displayName} · {kindLabel(viewer.kind)}
            {isPlanner(viewer) ? " · Planner" : ""}
            {viewer.isAdmin ? " · Admin" : ""}
          </span>
          <ThemeCycleButton mode={parseThemeMode(jar.get(THEME_COOKIE)?.value)} />
          <form action={signOut}>
            <IconButton type="submit" icon="logout" label="Sign out" />
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 pt-2 pb-28 medium:px-6 medium:pb-12">{children}</main>
    </div>
  );
}
