import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { prisma } from "@/lib/db";
import { isDevLoginEnabled } from "@/lib/dev-login-guard";
import { kindLabel, roleLabel } from "@/lib/permissions";
import { getViewer } from "@/lib/session";
import { googleEnabled } from "@/lib/google";
import { rosterEmailDomain } from "@/lib/roster/config";
import { getTeam } from "@/lib/team";
import { teamLabel } from "@/lib/team-config";
import { devSignIn } from "./actions";
import { signInWithGoogle } from "./google-action";

export const dynamic = "force-dynamic";

const errors = (domain: string): Record<string, string> => ({
  "not-on-roster": `That Google account is not on the team roster, or it has been deactivated. Use your ${domain} account, or ask a planner.`,
  google: "Google sign-in did not start. Try again.",
});

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await getViewer()) redirect("/");
  const [team, code] = await Promise.all([getTeam(), searchParams.then((p) => p.error)]);
  const domain = rosterEmailDomain();
  const ERRORS = errors(domain);
  const error = ERRORS[code ?? ""] ?? (code ? ERRORS["not-on-roster"] : null);

  return (
    <main className="mx-auto max-w-md space-y-6 px-4 py-10">
      <div>
        <h1 className="text-2xl font-semibold">OtterSchedule</h1>
        <p className="text-muted-foreground" data-testid="login-team">
          {teamLabel(team)}
          {team.teamNumber ? ` · ${team.teamName}` : ""}
        </p>
        <p className="text-muted-foreground">Sign in with your {domain} Google account.</p>
      </div>
      {error && (
        <p role="alert" className="rounded-md border border-danger/60 px-3 py-2 text-sm" data-testid="login-error">
          {error}
        </p>
      )}
      {googleEnabled() ? (
        <form action={signInWithGoogle}>
          <Button type="submit" className="w-full" data-testid="google-sign-in">
            Sign in with Google
          </Button>
        </form>
      ) : (
        <p className="rounded-md border border-border px-3 py-2 text-sm text-muted-foreground">
          Google sign-in is turned on once the team&apos;s Google client is set up.
        </p>
      )}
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
      p.isMealCoordinator ? "Meal coordinator" : null,
      m ? m.subteam.name : null,
      m ? roleLabel(m.role) : null,
    ]
      .filter(Boolean)
      .join(" · ");
  };

  const quick = [
    { label: "Member", person: people.find((p) => p.kind === "MEMBER" && p.memberships[0]?.role === "NONE") },
    { label: "Member lead", person: people.find((p) => p.kind === "MEMBER" && p.memberships[0]?.role === "LEAD") },
    { label: "Mentor", person: people.find((p) => p.kind === "MENTOR" && !p.isPlanner) },
    { label: "Planner", person: people.find((p) => p.isPlanner) },
    { label: "Meal coordinator", person: people.find((p) => p.isMealCoordinator) },
  ];

  const groups = [
    { title: "Planners", list: people.filter((p) => p.isPlanner) },
    { title: "Mentors", list: people.filter((p) => p.kind === "MENTOR" && !p.isPlanner) },
    { title: "Members", list: people.filter((p) => p.kind === "MEMBER") },
    { title: "Volunteers", list: people.filter((p) => p.kind === "VOLUNTEER") },
  ];

  return (
    <section className="space-y-4 rounded-md border-2 border-dashed border-danger/60 p-4" aria-labelledby="dev-login">
      <div>
        <h2 id="dev-login" className="font-semibold">
          Dev login (fake users)
        </h2>
        <p className="text-sm text-muted-foreground">Development only. Disabled in production.</p>
      </div>
      {people.length === 0 ? (
        <p className="text-sm">No people in the database. Run the seed: npm run db:seed</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            {quick.map(({ label, person }) =>
              person ? (
                <form key={label} action={devSignIn}>
                  <input type="hidden" name="personId" value={person.id} />
                  <Button type="submit" className="w-full" data-testid={`quick-${label.toLowerCase().replace(/ /g, "-")}`}>
                    {label}
                  </Button>
                </form>
              ) : null,
            )}
          </div>
          {groups.map((g) => (
            <details key={g.title} className="rounded-md border border-border">
              <summary className="cursor-pointer px-3 py-2 font-medium">
                {g.title} ({g.list.length})
              </summary>
              <ul className="divide-y divide-border">
                {g.list.map((p) => (
                  <li key={p.id}>
                    <form action={devSignIn}>
                      <input type="hidden" name="personId" value={p.id} />
                      <button type="submit" className="w-full px-3 py-2 text-left hover:bg-muted">
                        <span className="block">{p.displayName}</span>
                        <span className="block text-xs text-muted-foreground">{describe(p)}</span>
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </>
      )}
    </section>
  );
}
