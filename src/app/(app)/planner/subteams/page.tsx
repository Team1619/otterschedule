import { ActionForm } from "@/components/action-form";
import { Checkbox, Disclosure, TextField } from "@/components/m3";
import { PageHeader } from "@/components/page-header";
import { prisma } from "@/lib/db";
import { getActiveSeason } from "@/lib/season";
import { requirePlanner } from "@/lib/session";
import { plannersWebhook } from "@/lib/app-settings";
import { targetsOf } from "@/lib/rules/targets";
import { NoSeason } from "@/components/no-season";
import {
  testSubteamWebhook,
  updateMemberTargets,
  updateSubteam,
} from "./actions";

export const dynamic = "force-dynamic";

export default async function SubteamsPage() {
  await requirePlanner();
  const season = await getActiveSeason();
  if (!season) return <NoSeason />;
  const subteams = await prisma.subteam.findMany({
    where: { seasonId: season.id },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      slackChannel: true,
      slackWebhookUrl: true,
      memberMin: true,
      memberGoal: true,
      memberOptimal: true,
      memberCap: true,
    },
  });
  return (
    <section className="space-y-6">
      <PageHeader title="Subteams" back={{ href: "/planner", label: "Planner" }}>
        <p>
          Late drops (within the late-drop window) are posted to the subteam&apos;s own Slack channel through its incoming
          webhook, or to the planners&apos; channel if it has none. Planners&apos; channel webhook:{" "}
          {(await plannersWebhook()) ? "set" : "not set (an admin sets it on Admin → Notifications)"}.
        </p>
        <p className="mt-2">
          The core subteams have member targets per shift, members only: below the minimum shows as a warning on
          Coverage, the goal and optimal show as met, and the cap warns anyone signing up past it (it never blocks).
        </p>
      </PageHeader>
      <ul className="space-y-2" data-testid="subteams">
        {subteams.map((s) => {
          const t = targetsOf(s);
          return (
            <li key={s.id}>
              <Disclosure
                icon="groups"
                summary={s.name}
                supporting={
                  <>
                    <span className="block">
                      {s.slackChannel ? `#${s.slackChannel}` : "No channel"} · webhook {s.slackWebhookUrl ? "set" : "not set"}
                    </span>
                    {t && (
                      <span className="block" data-testid="targets-summary">
                        Members per shift: minimum {t.min} · goal {t.goal} · optimal {t.optimal} · cap {t.cap}
                      </span>
                    )}
                  </>
                }
              >
                <div className="space-y-6">
                  <ActionForm action={updateSubteam} testId={`subteam-${s.name}`} className="max-w-xl">
                    <input type="hidden" name="id" value={s.id} />
                    <TextField
                      label="Slack channel"
                      name="slackChannel"
                      defaultValue={s.slackChannel ?? ""}
                      supportingText="Without the #, e.g. fab"
                    />
                    <TextField
                      label="Slack incoming webhook URL"
                      name="slackWebhookUrl"
                      type="password"
                      autoComplete="off"
                      supportingText={
                        s.slackWebhookUrl
                          ? "A webhook is set. Leave blank to keep it."
                          : "From your Slack workspace. Kept secret: never shown again."
                      }
                    />
                    {s.slackWebhookUrl && <Checkbox name="clearWebhook">Remove the webhook</Checkbox>}
                  </ActionForm>
                  {s.slackWebhookUrl && (
                    <ActionForm action={testSubteamWebhook} submitLabel="Send a test message" submitVariant="tonal" submitIcon="send">
                      <input type="hidden" name="id" value={s.id} />
                    </ActionForm>
                  )}
                  {t && (
                    <ActionForm action={updateMemberTargets} submitLabel="Save targets" testId={`targets-${s.name}`}>
                      <input type="hidden" name="id" value={s.id} />
                      <p className="text-title-s text-on-surface">Members per shift</p>
                      <div className="grid grid-cols-2 gap-3 medium:grid-cols-4">
                        {(
                          [
                            ["memberMin", "Minimum", t.min],
                            ["memberGoal", "Goal", t.goal],
                            ["memberOptimal", "Optimal", t.optimal],
                            ["memberCap", "Cap", t.cap],
                          ] as const
                        ).map(([name, label, value]) => (
                          <TextField
                            key={name}
                            label={label}
                            name={name}
                            type="number"
                            min={0}
                            max={99}
                            step={1}
                            required
                            defaultValue={value}
                          />
                        ))}
                      </div>
                    </ActionForm>
                  )}
                </div>
              </Disclosure>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
