import { Button, Card, Disclosure, EmptyState, Icon, LinearProgress, ListItemLink, TextField } from "@/components/m3";
import { Avatar, photoUrl } from "@/components/avatar";
import { withPronouns } from "@/lib/people/profile";
import { PageHeader } from "@/components/page-header";
import { prisma } from "@/lib/db";
import { loadSignupProgress } from "@/lib/people/signup-progress";
import { kindLabel } from "@/lib/permissions";
import { getActiveSeason } from "@/lib/season";
import { parseKind } from "@/lib/roster/csv";
import { requirePlanner } from "@/lib/session";
import { NoSeason } from "@/components/no-season";

export const dynamic = "force-dynamic";

export default async function PeoplePage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requirePlanner();
  const season = await getActiveSeason();
  if (!season) return <NoSeason />;
  const q = ((await searchParams).q ?? "").trim().slice(0, 50);
  // Typing a person type ("members", "mentors", or "students", which means members) lists
  // that type; anything else searches names and subteams. Volunteers never sign up, so
  // "volunteers" is an ordinary search and this page never lists them.
  const typed = parseKind(q.replace(/s$/i, ""));
  const kindWord = typed === "MEMBER" || typed === "MENTOR" ? typed : undefined;
  const people = await prisma.person.findMany({
    where: {
      active: true,
      // People waiting for approval are on Requests, not here.
      pending: false,
      kind: { in: ["MEMBER", "MENTOR"] },
      ...(kindWord ? { kind: kindWord } : q ? { OR: [{ displayName: { contains: q, mode: "insensitive" } }, { rosterName: { contains: q, mode: "insensitive" } }, { memberships: { some: { subteam: { name: { contains: q, mode: "insensitive" }, seasonId: season.id } } } }] } : {}),
    },
    orderBy: { displayName: "asc" },
    select: {
      id: true,
      displayName: true,
      pronouns: true,
      photo: { select: { hash: true } },
      kind: true,
      memberships: { where: { isPrimary: true, subteam: { seasonId: season.id } }, select: { subteam: { select: { name: true } } } },
    },
  });

  return (
    <section className="space-y-6">
      <PageHeader title="People and signups" back={{ href: "/planner", label: "Planner" }} />
      {!q && <SeasonSignups seasonId={season.id} deadline={season.signupDeadline} timeZone={season.timeZone} />}
      <form className="flex items-start gap-2" role="search">
        <TextField
          label="Search people"
          name="q"
          defaultValue={q}
          leadingIcon="search"
          className="flex-1"
          supportingText="A name or a subteam; or members, mentors"
        />
        <Button type="submit" variant="tonal" className="mt-2">
          Search
        </Button>
      </form>
      {people.length === 0 ? (
        <EmptyState icon="search" title="Nobody matches">
          Try part of a name, a subteam, or “members” or “mentors”.
        </EmptyState>
      ) : (
        <Card variant="outlined" className="p-0">
          <ul className="divide-y divide-outline-variant" data-testid="people">
            {people.map((p) => (
              <ListItemLink
                key={p.id}
                href={`/planner/people/${p.id}`}
                leading={<Avatar name={p.displayName} src={photoUrl(p.id, p.photo?.hash)} />}
                headline={withPronouns(p.displayName, p.pronouns)}
                supporting={`${kindLabel(p.kind)}${p.memberships[0] ? ` · ${p.memberships[0].subteam.name}` : ""}`}
              />
            ))}
          </ul>
        </Card>
      )}
    </section>
  );
}

/** How many have signed up this season, and who has not: members and mentors, names only. */
async function SeasonSignups({ seasonId, deadline, timeZone }: { seasonId: string; deadline: Date; timeZone: string }) {
  const p = await loadSignupProgress(seasonId);
  const missing = p.notSignedUp;
  return (
    <Card variant="outlined" className="space-y-3" data-testid="season-signups">
      <div className="space-y-1">
        <h2 className="text-title-m text-on-surface" data-testid="season-signups-count">
          {p.all.signedUp} of {p.all.total} {p.all.total === 1 ? "person has" : "people have"} signed up
        </h2>
        <p className="text-body-m text-on-surface-variant">
          Members {p.members.signedUp} of {p.members.total} · Mentors {p.mentors.signedUp} of {p.mentors.total} · Deadline{" "}
          {deadline.toLocaleDateString("en-US", { timeZone, month: "short", day: "numeric" })}
        </p>
      </div>
      <LinearProgress value={p.all.total ? p.all.signedUp / p.all.total : 0} label="People signed up this season" />
      {missing.length === 0 ? (
        <p className="flex items-center gap-2 text-body-m text-on-surface">
          <Icon name="check_circle" size={20} className="text-success" />
          Everyone has signed up.
        </p>
      ) : (
        <Disclosure
          summary={`Not signed up yet (${missing.length})`}
          supporting="No planned shift this season. Open someone to sign them up."
          icon="person_off"
          open={missing.length <= 8}
          data-testid="season-not-signed-up"
        >
          <ul className="divide-y divide-outline-variant">
            {missing.map((m) => (
              <ListItemLink
                key={m.id}
                href={`/planner/people/${m.id}`}
                leading={<Avatar name={m.displayName} src={photoUrl(m.id, m.photo?.hash)} />}
                headline={withPronouns(m.displayName, m.pronouns)}
                supporting={`${kindLabel(m.kind)}${m.memberships[0] ? ` · ${m.memberships[0].subteam.name}` : ""}`}
              />
            ))}
          </ul>
        </Disclosure>
      )}
    </Card>
  );
}
