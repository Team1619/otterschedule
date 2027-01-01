import { redirect } from "next/navigation";
import { Banner, Button, Card, Disclosure } from "@/components/m3";
import { prisma } from "@/lib/db";
import { isDevLoginEnabled } from "@/lib/dev-login-guard";
import { kindLabel, roleLabel } from "@/lib/permissions";
import { getViewer } from "@/lib/session";
import { signInButtons } from "@/lib/sign-in/runtime";
import { domainList, rosterEmailDomains } from "@/lib/roster/config";
import { TeamLogo } from "@/components/team-logo";
import { getBrand } from "@/lib/brand/assets";
import { getTeam } from "@/lib/team";
import { teamLabel } from "@/lib/team-config";
import { devSignIn } from "./actions";
import { signInWithProvider } from "./provider-action";

export const dynamic = "force-dynamic";

const errors = (domains: string): Record<string, string> => ({
  "not-on-roster": `That account is not on the team roster, or it has been deactivated. Use your ${domains} account, or ask a planner.`,
  provider: "Sign-in did not start. Try again, or ask an admin to check the sign-in settings.",
});

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await getViewer()) redirect("/");
  const [team, brand, buttons, code] = await Promise.all([getTeam(), getBrand(), signInButtons(), searchParams.then((p) => p.error)]);
  const domains = domainList(rosterEmailDomains());
  const ERRORS = errors(domains);
  const error = ERRORS[code ?? ""] ?? (code ? ERRORS["not-on-roster"] : null);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-4 py-10">
      <Card variant="filled" className="space-y-6 p-6">
        <TeamLogo brand={brand} className="h-28 max-w-full" />
        <div className="space-y-1">
          <h1 className="text-headline-m text-on-surface">OtterSchedule</h1>
          <p className="text-title-m text-on-surface-variant" data-testid="login-team">
            {teamLabel(team)}
            {team.teamNumber ? ` · ${team.teamName}` : ""}
          </p>
        </div>
        <p className="text-body-l text-on-surface">Sign in with your {domains} account.</p>
        {error && (
          <Banner tone="error" role="alert" className="py-3">
            <span data-testid="login-error">{error}</span>
          </Banner>
        )}
        {buttons.length ? (
          <div className="space-y-3" data-testid="sign-in-providers">
            {buttons.map((b) => (
              <form key={b.slug} action={signInWithProvider}>
                <input type="hidden" name="provider" value={b.slug} />
                <Button type="submit" size="lg" variant={b.style} icon={b.icon} className="w-full" data-testid={`sign-in-${b.slug}`}>
                  {b.label}
                </Button>
              </form>
            ))}
          </div>
        ) : (
          <Banner tone="info">Sign-in is turned on once an admin sets up a sign-in provider.</Banner>
        )}
      </Card>
      {isDevLoginEnabled() && <DevLogin />}
    </main>
  );
}

async function DevLogin() {
  const people = await prisma.person.findMany({
    where: { active: true },
    orderBy: [{ kind: "asc" }, { displayName: "asc" }],
    select: {
      id: true,
      displayName: true,
      kind: true,
      isPlanner: true,
      isMealCoordinator: true,
      isTeamLead: true,
      isAdmin: true,
      memberships: {
        where: { isPrimary: true },
        select: { role: true, subteam: { select: { name: true } } },
      },
    },
  });

  const describe = (p: (typeof people)[number]) => {
    const m = p.memberships[0];
    return [
      p.isPlanner ? "Planner" : kindLabel(p.kind),
      p.isTeamLead ? "Team lead" : null,
      p.isMealCoordinator ? "Meal coordinator" : null,
      p.isAdmin ? "Admin" : null,
      m ? m.subteam.name : null,
      m ? roleLabel(m.role) : null,
    ]
      .filter(Boolean)
      .join(" · ");
  };

  const quick = [
    { label: "Member", person: people.find((p) => p.kind === "MEMBER" && !p.isTeamLead && p.memberships[0]?.role === "NONE") },
    { label: "Member lead", person: people.find((p) => p.kind === "MEMBER" && p.memberships[0]?.role === "LEAD") },
    { label: "Team lead", person: people.find((p) => p.isTeamLead) },
    { label: "Mentor", person: people.find((p) => p.kind === "MENTOR" && !p.isPlanner) },
    { label: "Planner", person: people.find((p) => p.isPlanner) },
    { label: "Meal coordinator", person: people.find((p) => p.isMealCoordinator) },
    { label: "Admin", person: people.find((p) => p.isAdmin && !p.isPlanner) },
  ];

  const groups = [
    { title: "Planners", list: people.filter((p) => p.isPlanner) },
    { title: "Mentors", list: people.filter((p) => p.kind === "MENTOR" && !p.isPlanner) },
    { title: "Members", list: people.filter((p) => p.kind === "MEMBER") },
    { title: "Volunteers", list: people.filter((p) => p.kind === "VOLUNTEER") },
  ];

  return (
    <section className="space-y-4 rounded-shape-md border-2 border-dashed border-outline p-4" aria-labelledby="dev-login">
      <div>
        <h2 id="dev-login" className="text-title-m text-on-surface">
          Dev login (fake users)
        </h2>
        <p className="text-body-m text-on-surface-variant">Development only. Disabled in production.</p>
      </div>
      {people.length === 0 ? (
        <p className="text-body-m">No people in the database. Run the seed: npm run db:seed</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            {quick.map(({ label, person }) =>
              person ? (
                <form key={label} action={devSignIn}>
                  <input type="hidden" name="personId" value={person.id} />
                  <Button type="submit" variant="tonal" className="w-full" data-testid={`quick-${label.toLowerCase().replace(/ /g, "-")}`}>
                    {label}
                  </Button>
                </form>
              ) : null,
            )}
          </div>
          {groups.map((g) => (
            <Disclosure key={g.title} summary={`${g.title} (${g.list.length})`}>
              <ul className="-mx-4 -my-4 divide-y divide-outline-variant">
                {g.list.map((p) => (
                  <li key={p.id}>
                    <form action={devSignIn}>
                      <input type="hidden" name="personId" value={p.id} />
                      <button type="submit" className="state-layer focus-ring w-full px-4 py-2 text-left">
                        <span className="block text-body-l text-on-surface">{p.displayName}</span>
                        <span className="block text-body-m text-on-surface-variant">{describe(p)}</span>
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            </Disclosure>
          ))}
        </>
      )}
    </section>
  );
}
