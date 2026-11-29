import { ActionForm } from "@/components/action-form";
import { Checkbox, Switch, TextField } from "@/components/m3";
import { PageHeader } from "@/components/page-header";
import { getAppSettings } from "@/lib/app-settings";
import { requireAdmin } from "@/lib/session";
import { testPlannersWebhook, updateNotifications } from "./actions";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  await requireAdmin();
  const s = await getAppSettings();
  return (
    <section className="space-y-6">
      <PageHeader title="Notifications" back={{ href: "/admin", label: "Admin" }}>
        Slack messages for planners, and the reminders each subteam&apos;s channel gets. Subteam webhooks are on Planner →
        Subteams.
      </PageHeader>
      <ActionForm action={updateNotifications} testId="notifications-form" className="max-w-md">
        <TextField
          label="Planners' Slack webhook"
          name="plannersWebhook"
          type="password"
          autoComplete="off"
          supportingText={
            s.plannersWebhook
              ? "A webhook is set. Leave blank to keep it."
              : "From your Slack workspace. Kept secret: never shown again."
          }
        />
        {s.plannersWebhook && <Checkbox name="clearWebhook">Remove the webhook</Checkbox>}
        <Switch name="remindersEnabled" defaultChecked={s.remindersEnabled} disabled={s.remindersForcedOff}>
          <span>
            <span className="block text-body-l text-on-surface">Slack reminders</span>
            <span className="block text-body-m text-on-surface-variant">
              {s.remindersForcedOff
                ? "Off on this server (REMINDERS=off). Ask whoever runs the server to change it."
                : "The signup-deadline reminder and the evening-before headcounts in each subteam's channel."}
            </span>
          </span>
        </Switch>
      </ActionForm>
      {s.plannersWebhook && (
        <ActionForm action={testPlannersWebhook} submitLabel="Send a test message" submitVariant="tonal" submitIcon="send" />
      )}
    </section>
  );
}
