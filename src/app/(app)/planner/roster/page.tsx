import { PageHeader } from "@/components/page-header";
import { RosterImport } from "@/components/roster-import";
import { domainList, rosterEmailDomains } from "@/lib/roster/config";
import { requirePlanner } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function RosterPage() {
  await requirePlanner();
  return (
    <section className="space-y-6">
      <PageHeader title="Roster import" back={{ href: "/planner", label: "Planner" }}>
        <p>
          Upload the whole roster as CSV. People missing from the file are deactivated, never deleted. Columns:{" "}
          <code>name, email, kind, primary_subteam, secondary_subteams, lead_role, planner, meal_coordinator</code>.
          Kind is member, mentor or volunteer; secondary subteams are separated by “;”; lead role is lead, assistant
          lead or lead mentor; planner and meal coordinator are “yes” or blank. Emails must be {domainList(rosterEmailDomains(), "@")} addresses.
          Optional: <code>team_lead</code> and <code>admin</code> (“yes” or blank), and <code>allergies</code>, <code>diets</code> and <code>food_note</code> for meals
          (names from Meals → Diets and allergies, separated by “;”, such as “peanuts; tree nuts”). Diets and allergies someone set in the app
          are left alone. No other personal details.
        </p>
      </PageHeader>
      <RosterImport />
    </section>
  );
}
