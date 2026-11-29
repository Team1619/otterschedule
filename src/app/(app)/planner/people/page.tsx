import { Button, Card, EmptyState, ListItemLink, TextField } from "@/components/m3";
import { Avatar, photoUrl } from "@/components/avatar";
import { withPronouns } from "@/lib/people/profile";
import { PageHeader } from "@/components/page-header";
import { prisma } from "@/lib/db";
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
