import { ActionForm } from "@/components/action-form";
import { TextField } from "@/components/m3";
import { PageHeader } from "@/components/page-header";
import { requireAdmin } from "@/lib/session";
import { getTeam } from "@/lib/team";
import { teamLabel } from "@/lib/team-config";
import { updateTeam } from "./actions";

export const dynamic = "force-dynamic";

export default async function TeamSettingsPage() {
  await requireAdmin();
  const team = await getTeam();
  return (
    <section className="space-y-6">
      <PageHeader title="Team" back={{ href: "/admin", label: "Admin" }}>
        Shown as <span data-testid="team-label">{teamLabel(team)}</span> in page titles, calendar feeds and on the
        sign-in page. The brand color sets the whole app&apos;s colors.
      </PageHeader>
      <ActionForm action={updateTeam} testId="team-form" className="max-w-md">
        <TextField
          label="Team number"
          name="teamNumber"
          inputMode="numeric"
          defaultValue={team.teamNumber ?? ""}
          pattern="[0-9]*"
          supportingText="Your FRC team number. Leave blank to use the team name instead."
        />
        <TextField label="Team name" name="teamName" defaultValue={team.teamName} required maxLength={100} />
        <TextField
          label="Brand color"
          name="brandColor"
          type="color"
          defaultValue={team.brandColor}
          required
          className="w-32"
          supportingText="The app's colors are built from this one."
        />
      </ActionForm>
    </section>
  );
}
