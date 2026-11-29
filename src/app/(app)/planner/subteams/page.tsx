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
  addSubteam,
  archiveSubteamAction,
  clearMemberTargets,
  deleteSubteam,
  renameSubteam,
  restoreSubteam,
  testSubteamWebhook,
  updateMemberTargets,
  updateSubteam,
} from "./actions";

export const dynamic = "force-dynamic";

export default async function SubteamsPage() {
  await requirePlanner();
  const season = await getActiveSeason();
  if (!season) return <NoSeason />;
  const all = await prisma.subteam.findMany({
    where: { seasonId: season.id },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      archivedAt: true,
      _count: { select: { memberships: true, signups: true } },
      slackChannel: true,
      slackWebhookUrl: true,
      memberMin: true,
      memberGoal: true,
      memberOptimal: true,
      memberCap: true,
    },
  });
  const subteams = all.filter((s) => !s.archivedAt);
  const archived = all.filter((s) => s.archivedAt);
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
      <ActionForm action={addSubteam} submitLabel="Add subteam" submitVariant="tonal" submitIcon="add" testId="add-subteam" resetOnSuccess className="flex flex-wrap items-center gap-2 space-y-0 [&>[role=alert]]:basis-full [&>[role=status]]:basis-full">
        <TextField label="New subteam" name="name" required maxLength={60} className="min-w-60 flex-1" />
      </ActionForm>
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
                  <ActionForm action={renameSubteam} submitLabel="Rename" submitVariant="tonal" testId={`rename-${s.name}`} className="flex max-w-xl flex-wrap items-center gap-2 space-y-0 [&>[role=alert]]:basis-full [&>[role=status]]:basis-full">
                    <input type="hidden" name="id" value={s.id} />
                    <TextField label="Name" name="name" defaultValue={s.name} required maxLength={60} className="min-w-48 flex-1" />
                  </ActionForm>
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
                  {t ? (
                    <ActionForm action={clearMemberTargets} submitLabel="Remove targets" submitVariant="text" className="space-y-0">
                      <input type="hidden" name="id" value={s.id} />
                    </ActionForm>
                  ) : (
                    <ActionForm action={updateMemberTargets} submitLabel="Add member targets" submitVariant="tonal" testId={`add-targets-${s.name}`}>
                      <input type="hidden" name="id" value={s.id} />
                      <p className="text-body-m text-on-surface-variant">
                        Members per shift. With targets, this subteam shows on Coverage against them and warns at the cap.
                      </p>
                      <div className="grid grid-cols-2 gap-3 medium:grid-cols-4">
                        {(
                          [
                            ["memberMin", "Minimum"],
                            ["memberGoal", "Goal"],
                            ["memberOptimal", "Optimal"],
                            ["memberCap", "Cap"],
                          ] as const
                        ).map(([name, label]) => (
                          <TextField key={name} label={label} name={name} type="number" min={0} max={99} step={1} required />
                        ))}
                      </div>
                    </ActionForm>
                  )}
                  <div className="border-t border-outline-variant pt-4">
                    {s._count.memberships || s._count.signups ? (
                      <ActionForm
                        action={archiveSubteamAction}
                        submitLabel="Archive subteam"
                        submitVariant="text"
                        submitIcon="delete"
                        testId={`archive-${s.name}`}
                        confirm={{
                          title: `Archive ${s.name}?`,
                          body: `Its ${s._count.memberships} ${s._count.memberships === 1 ? "person leaves" : "people leave"} it. Upcoming signups under it move to each person's primary subteam, or are dropped for someone with no other subteam. Past signups stay. You can restore it later.`,
                          confirmLabel: "Archive",
                        }}
                      >
                        <input type="hidden" name="id" value={s.id} />
                      </ActionForm>
                    ) : (
                      <ActionForm
                        action={deleteSubteam}
                        submitLabel="Delete subteam"
                        submitVariant="text"
                        submitIcon="delete"
                        testId={`delete-${s.name}`}
                        confirm={{ title: `Delete ${s.name}?`, body: "Nobody has used it, so nothing else changes.", confirmLabel: "Delete" }}
                      >
                        <input type="hidden" name="id" value={s.id} />
                      </ActionForm>
                    )}
                  </div>
                </div>
              </Disclosure>
            </li>
          );
        })}
      </ul>
      {archived.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-title-l text-on-surface">Archived</h2>
          <ul className="divide-y divide-outline-variant rounded-shape-md border border-outline-variant" data-testid="archived-subteams">
            {archived.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2">
                <span className="min-w-0 flex-1 text-body-l text-on-surface">{s.name}</span>
                <ActionForm action={restoreSubteam} submitLabel="Restore" submitVariant="text" submitIcon="refresh" className="space-y-0">
                  <input type="hidden" name="id" value={s.id} />
                </ActionForm>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
