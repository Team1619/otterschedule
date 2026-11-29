import { Card, CardLink, Icon, type IconName, List, ListItemLink, SectionHeader } from "@/components/m3";
import { PageHeader } from "@/components/page-header";
import { cn } from "@/lib/utils";
import { computeChanges } from "@/lib/calendar/apply";
import { changeCount } from "@/lib/calendar/generate";
import { prisma } from "@/lib/db";
import { formatLongDate } from "@/lib/dates";
import { getActiveSeason } from "@/lib/season";
import { isAdmin } from "@/lib/permissions";
import { requirePlanner } from "@/lib/session";
import { NoSeason } from "@/components/no-season";

export const dynamic = "force-dynamic";

export default async function PlannerPage() {
  const viewer = await requirePlanner();
  const season = await getActiveSeason();
  if (!season) return <NoSeason />;
  const [work, special, changes, requests] = await Promise.all([
    prisma.shiftTemplate.count({ where: { seasonId: season.id } }),
    prisma.specialDate.count({ where: { seasonId: season.id } }),
    computeChanges(prisma, season.id).then(changeCount),
    prisma.person.count({
      where: {
        active: true,
        OR: [
          { pending: true },
          { requestedKind: { not: null } },
          { memberships: { some: { requestedRole: { not: null }, subteam: { seasonId: season.id } } } },
        ],
      },
    }),
  ]);
  const sections: { href: string; title: string; detail: string; icon: IconName }[] = [
    {
      href: "/planner/requests",
      title: "Requests",
      detail: requests ? `${requests} waiting: new people and role changes` : "New people and role changes",
      icon: "person_add",
    },
    { href: "/planner/people", title: "People and signups", detail: "Add, move or drop anyone's signups", icon: "person" },
    { href: "/planner/roster", title: "Roster import", detail: "Upload the roster CSV", icon: "upload" },
    { href: "/planner/subteams", title: "Subteams", detail: "Slack channels, member targets", icon: "groups" },
    {
      href: "/planner/season",
      title: "Season settings",
      detail: `${formatLongDate(season.startDate)} to ${formatLongDate(season.endDate)}, rule thresholds`,
      icon: "tune",
    },
    { href: "/planner/templates", title: "Shift templates", detail: `${work} templates`, icon: "schedule" },
    { href: "/planner/special-dates", title: "Special dates", detail: `${special} dates marked`, icon: "event_busy" },
  ];
  // On phones the navigation bar holds five destinations; these live here too.
  const elsewhere: { href: string; title: string; detail: string; icon: IconName }[] = [
    { href: "/subteam", title: "My subteam", detail: "Who has not signed up, calendar link, Star Chart", icon: "groups" },
    { href: "/meals", title: "Meals", detail: "Headcounts for each meal", icon: "restaurant" },
    ...(isAdmin(viewer)
      ? [{ href: "/admin", title: "Admin", detail: "Team, notifications, admins", icon: "admin_panel_settings" as const }]
      : []),
  ];
  return (
    <section className="space-y-6">
      <PageHeader title="Planner">{season.name}</PageHeader>
      <CardLink
        href="/planner/calendar-changes"
        data-testid="pending-changes"
        variant={changes ? "filled" : "outlined"}
        className={cn("flex items-center gap-4", changes ? "bg-error-container text-on-error-container" : "")}
      >
        <Icon name={changes ? "warning" : "check_circle"} className={changes ? "" : "text-success"} />
        <span className="min-w-0 flex-1">
          <span className="block text-title-s">{changes ? `${changes} calendar changes pending` : "Calendar is up to date"}</span>
          <span className={cn("block text-body-m", changes ? "" : "text-on-surface-variant")}>
            {changes ? "Review and apply them to update the shifts." : "Shifts match the templates and special dates."}
          </span>
        </span>
        <Icon name="chevron_right" />
      </CardLink>
      <Card variant="outlined" className="p-0">
        <List className="divide-y divide-outline-variant py-0">
          {sections.map((s) => (
            <ListItemLink key={s.href} href={s.href} leadingIcon={s.icon} headline={s.title} supporting={s.detail} />
          ))}
        </List>
      </Card>
      <Card variant="outlined" className="p-0 medium:hidden">
        <SectionHeader>Also on the rail on larger screens</SectionHeader>
        <List className="divide-y divide-outline-variant pt-0">
          {elsewhere.map((s) => (
            <ListItemLink key={s.href} href={s.href} leadingIcon={s.icon} headline={s.title} supporting={s.detail} />
          ))}
        </List>
      </Card>
    </section>
  );
}
