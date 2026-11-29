import { ActionForm, Field, inputClass } from "@/components/action-form";
import { BackLink } from "@/components/back-link";
import { requirePlanner } from "@/lib/session";
import { getTeam } from "@/lib/team";
import { teamLabel } from "@/lib/team-config";
import { updateTeam } from "./actions";

export const dynamic = "force-dynamic";

export default async function TeamSettingsPage() {
  await requirePlanner();
  const team = await getTeam();
  return (
    <section className="space-y-4">
      <BackLink />
      <div>
        <h1 className="text-2xl font-semibold">Team</h1>
        <p className="text-muted-foreground">
          Shown as <span data-testid="team-label">{teamLabel(team)}</span> in page titles, calendar feeds and on the
          sign-in page.
        </p>
      </div>
      <ActionForm action={updateTeam} testId="team-form">
        <Field label="Team number" hint="Your FRC team number. Leave blank to use the team name instead.">
          <input
            name="teamNumber"
            inputMode="numeric"
            defaultValue={team.teamNumber ?? ""}
            pattern="[0-9]*"
            className={inputClass}
          />
        </Field>
        <Field label="Team name">
          <input name="teamName" defaultValue={team.teamName} required maxLength={100} className={inputClass} />
        </Field>
        <Field label="Brand color" hint="The app's colors are built from this one.">
          <input
            name="brandColor"
            type="color"
            defaultValue={team.brandColor}
            required
            className="h-11 w-20 rounded-md border border-border bg-background"
          />
        </Field>
      </ActionForm>
    </section>
  );
}
