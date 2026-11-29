import { ActionForm, Field, inputClass } from "@/components/action-form";
import { BackLink } from "@/components/back-link";
import { prisma } from "@/lib/db";
import { getActiveSeason } from "@/lib/season";
import { requirePlanner } from "@/lib/session";
import { plannersWebhook } from "@/lib/slack/send";
import { targetsOf } from "@/lib/rules/targets";
import {
  testSubteamWebhook,
  updateMemberTargets,
  updateSubteam,
} from "./actions";

export const dynamic = "force-dynamic";

export default async function SubteamsPage() {
  await requirePlanner();
  const season = await getActiveSeason();
  if (!season) return <p>No active season yet.</p>;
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
    <section className="space-y-4">
      <BackLink />
      <div>
        <h1 className="text-2xl font-semibold">Subteams</h1>
        <p className="text-sm text-muted-foreground">
          Late drops (within the late-drop window) are posted to the
          subteam&apos;s own Slack channel through its incoming webhook, or to
          the planners&apos; channel if it has none. Planners&apos; channel
          webhook:{" "}
          {plannersWebhook()
            ? "set"
            : "not set (your server admin sets SLACK_WEBHOOK_PLANNERS)"}
          .
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          The core subteams have member targets per shift, members only: below
          the minimum shows amber on Coverage, the goal and optimal show green,
          and the cap warns anyone signing up past it (it never blocks).
        </p>
      </div>
      <ul className="space-y-2" data-testid="subteams">
        {subteams.map((s) => {
          const t = targetsOf(s);
          return (
            <li key={s.id} className="rounded-md border border-border">
              <details>
                <summary className="cursor-pointer px-3 py-2">
                  <span className="font-medium">{s.name}</span>
                  <span className="block text-sm text-muted-foreground">
                    {s.slackChannel ? `#${s.slackChannel}` : "No channel"} ·
                    webhook {s.slackWebhookUrl ? "set" : "not set"}
                  </span>
                  {t && (
                    <span
                      className="block text-sm text-muted-foreground"
                      data-testid="targets-summary"
                    >
                      Members per shift: minimum {t.min} · goal {t.goal} ·
                      optimal {t.optimal} · cap {t.cap}
                    </span>
                  )}
                </summary>
                <div className="space-y-3 border-t border-border p-3">
                  <ActionForm
                    action={updateSubteam}
                    testId={`subteam-${s.name}`}
                  >
                    <input type="hidden" name="id" value={s.id} />
                    <Field label="Slack channel">
                      <input
                        name="slackChannel"
                        defaultValue={s.slackChannel ?? ""}
                        placeholder="fab"
                        className={inputClass}
                      />
                    </Field>
                    <Field
                      label="Slack incoming webhook URL"
                      hint={
                        s.slackWebhookUrl
                          ? "A webhook is set. Leave blank to keep it."
                          : "From your Slack workspace. Kept secret: never shown again."
                      }
                    >
                      <input
                        name="slackWebhookUrl"
                        type="password"
                        autoComplete="off"
                        className={inputClass}
                      />
                    </Field>
                    {s.slackWebhookUrl && (
                      <label className="flex min-h-11 items-center gap-2">
                        <input
                          type="checkbox"
                          name="clearWebhook"
                          className="size-5"
                        />{" "}
                        Remove the webhook
                      </label>
                    )}
                  </ActionForm>
                  {s.slackWebhookUrl && (
                    <ActionForm
                      action={testSubteamWebhook}
                      submitLabel="Send a test message"
                    >
                      <input type="hidden" name="id" value={s.id} />
                    </ActionForm>
                  )}
                  {t && (
                    <ActionForm
                      action={updateMemberTargets}
                      submitLabel="Save targets"
                      testId={`targets-${s.name}`}
                    >
                      <input type="hidden" name="id" value={s.id} />
                      <p className="text-sm font-medium">Members per shift</p>
                      <div className="grid grid-cols-4 gap-2">
                        {(
                          [
                            ["memberMin", "Minimum", t.min],
                            ["memberGoal", "Goal", t.goal],
                            ["memberOptimal", "Optimal", t.optimal],
                            ["memberCap", "Cap", t.cap],
                          ] as const
                        ).map(([name, label, value]) => (
                          <Field key={name} label={label}>
                            <input
                              name={name}
                              type="number"
                              min={0}
                              max={99}
                              step={1}
                              required
                              defaultValue={value}
                              className={inputClass}
                            />
                          </Field>
                        ))}
                      </div>
                    </ActionForm>
                  )}
                </div>
              </details>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
