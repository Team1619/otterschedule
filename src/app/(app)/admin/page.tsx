import { Card, type IconName, List, ListItemLink } from "@/components/m3";
import { PageHeader } from "@/components/page-header";
import { getAppSettings } from "@/lib/app-settings";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { getTeam } from "@/lib/team";
import { teamLabel } from "@/lib/team-config";

export const dynamic = "force-dynamic";

/** Running the app itself. Admins only; nothing here shows people's signups or data. */
export default async function AdminPage() {
  await requireAdmin();
  const [team, settings, admins] = await Promise.all([
    getTeam(),
    getAppSettings(),
    prisma.person.count({ where: { isAdmin: true, active: true } }),
  ]);
  const sections: { href: string; title: string; detail: string; icon: IconName }[] = [
    { href: "/admin/team", title: "Team", detail: `${teamLabel(team)}: name, number and brand color`, icon: "palette" },
    {
      href: "/admin/notifications",
      title: "Notifications",
      detail: `Planners' Slack webhook ${settings.plannersWebhook ? "set" : "not set"} · reminders ${settings.remindersEnabled ? "on" : "off"}`,
      icon: "notifications",
    },
    { href: "/admin/admins", title: "Admins", detail: `${admins} in the app`, icon: "admin_panel_settings" },
  ];
  return (
    <section className="space-y-6">
      <PageHeader title="Admin">Settings for running OtterSchedule. Season settings and people are on Planner.</PageHeader>
      <Card variant="outlined" className="p-0">
        <List className="divide-y divide-outline-variant py-0">
          {sections.map((s) => (
            <ListItemLink key={s.href} href={s.href} leadingIcon={s.icon} headline={s.title} supporting={s.detail} />
          ))}
        </List>
      </Card>
    </section>
  );
}
