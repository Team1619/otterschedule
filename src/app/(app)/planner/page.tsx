import Link from "next/link";
import { computeChanges } from "@/lib/calendar/apply";
import { changeCount } from "@/lib/calendar/generate";
import { prisma } from "@/lib/db";
import { formatLongDate } from "@/lib/dates";
import { getActiveSeason } from "@/lib/season";
import { requirePlanner } from "@/lib/session";
import { getTeam } from "@/lib/team";
import { teamLabel } from "@/lib/team-config";

export const dynamic = "force-dynamic";

export default async function PlannerPage() {
  await requirePlanner();
  const [season, team] = await Promise.all([getActiveSeason(), getTeam()]);
  if (!season) return <p>No active season yet. Set one up with <code>npm run setup:season</code>.</p>;
  const [work, special, changes] = await Promise.all([
    prisma.shiftTemplate.count({ where: { seasonId: season.id } }),
    prisma.specialDate.count({ where: { seasonId: season.id } }),
    computeChanges(prisma, season.id).then(changeCount),
  ]);
  const sections = [
    { href: "/planner/team", title: "Team", detail: `${teamLabel(team)}: name, number and brand color` },
    { href: "/planner/people", title: "People and signups", detail: "Add, move or drop anyone's signups" },
    { href: "/planner/roster", title: "Roster import", detail: "Upload the roster CSV" },
    { href: "/planner/subteams", title: "Subteams", detail: "Slack channels and technical subteams" },
    {
      href: "/planner/season",
      title: "Season settings",
      detail: `${formatLongDate(season.startDate)} to ${formatLongDate(season.endDate)}, rule thresholds`,
    },
    { href: "/planner/templates", title: "Shift templates", detail: `${work} templates` },
    { href: "/planner/special-dates", title: "Special dates", detail: `${special} dates marked` },
  ];
  return (
    <section className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Planner</h1>
        <p className="text-muted-foreground">{season.name}</p>
      </div>
      <Link
        href="/planner/calendar-changes"
        data-testid="pending-changes"
        className={`block rounded-md border px-4 py-3 ${changes ? "border-danger/60 bg-danger/5" : "border-border"}`}
      >
        <span className="block font-medium">
          {changes ? `${changes} calendar changes pending` : "Calendar is up to date"}
        </span>
        <span className="block text-sm text-muted-foreground">
          {changes ? "Review and apply them to update the shifts." : "Shifts match the templates and special dates."}
        </span>
      </Link>
      <ul className="grid gap-2">
        {sections.map((s) => (
          <li key={s.href}>
            <Link href={s.href} className="block rounded-md border border-border px-4 py-3 hover:bg-muted">
              <span className="block font-medium">{s.title}</span>
              <span className="block text-sm text-muted-foreground">{s.detail}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
