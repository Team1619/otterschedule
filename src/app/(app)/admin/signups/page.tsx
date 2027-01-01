import { ActionForm } from "@/components/action-form";
import { Card, Switch } from "@/components/m3";
import { PageHeader } from "@/components/page-header";
import { getAppSettings } from "@/lib/app-settings";
import { requireAdmin } from "@/lib/session";
import { setRepeatAfterDeadline } from "./actions";

export const dynamic = "force-dynamic";

/** How signing up works, whatever the season. Admins only; the deadline itself is on Planner -> Season. */
export default async function SignupsPage() {
  await requireAdmin();
  const settings = await getAppSettings();
  return (
    <section className="space-y-6">
      <PageHeader title="Signups" back={{ href: "/admin", label: "Admin" }}>
        What people can do after the signup deadline. The deadline itself is on Planner → Season.
      </PageHeader>
      <Card variant="outlined" className="space-y-3 p-4">
        <h2 className="text-title-l text-on-surface">After the deadline</h2>
        <ActionForm action={setRepeatAfterDeadline} testId="repeat-after-deadline-form" className="max-w-xl">
          <Switch name="repeatAfterDeadline" defaultChecked={settings.repeatAfterDeadline}>
            <span>
              <span className="block text-body-l text-on-surface">Keep Repeat weekly open</span>
              <span className="block text-body-m text-on-surface-variant">
                Members and mentors can still sign up for a weekly shift for the rest of the season. Off: only planners can,
                and everyone else adds single shifts. Either way, drops after the deadline need a reason.
              </span>
            </span>
          </Switch>
        </ActionForm>
      </Card>
    </section>
  );
}
