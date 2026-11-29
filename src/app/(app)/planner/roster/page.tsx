import { BackLink } from "@/components/back-link";
import { RosterImport } from "@/components/roster-import";
import { rosterEmailDomain } from "@/lib/roster/config";
import { requirePlanner } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function RosterPage() {
  await requirePlanner();
  return (
    <section className="space-y-4">
      <BackLink />
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold">Roster import</h1>
        <p className="text-sm text-muted-foreground">
          Upload the whole roster as CSV. People missing from the file are deactivated, never deleted. Columns:{" "}
          <code>name, email, kind, primary_subteam, secondary_subteams, lead_role, planner, meal_coordinator</code>.
          Kind is member, mentor or volunteer; secondary subteams are separated by “;”; lead role is lead, assistant
          lead or lead mentor; planner and meal coordinator are “yes” or blank. Emails must be @{rosterEmailDomain()}.
          Only names, emails and roles: no other personal details.
        </p>
      </div>
      <RosterImport />
    </section>
  );
}
