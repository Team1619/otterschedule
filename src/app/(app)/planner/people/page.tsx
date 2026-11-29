import Link from "next/link";
import { BackLink } from "@/components/back-link";
import { inputClass } from "@/components/action-form";
import { prisma } from "@/lib/db";
import { kindLabel } from "@/lib/permissions";
import { getActiveSeason } from "@/lib/season";
import { parseKind } from "@/lib/roster/csv";
import { requirePlanner } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function PeoplePage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requirePlanner();
  const season = await getActiveSeason();
  if (!season) return <p>No active season yet.</p>;
  const q = ((await searchParams).q ?? "").trim().slice(0, 50);
  // Typing a person type ("members", "mentors", or "students", which means members) lists
  // that type; anything else searches names and subteams. Volunteers never sign up, so
  // "volunteers" is an ordinary search and this page never lists them.
  const typed = parseKind(q.replace(/s$/i, ""));
  const kindWord = typed === "MEMBER" || typed === "MENTOR" ? typed : undefined;
  const people = await prisma.person.findMany({
    where: {
      active: true,
      kind: { in: ["MEMBER", "MENTOR"] },
      ...(kindWord ? { kind: kindWord } : q ? { OR: [{ displayName: { contains: q, mode: "insensitive" } }, { memberships: { some: { subteam: { name: { contains: q, mode: "insensitive" }, seasonId: season.id } } } }] } : {}),
    },
    orderBy: { displayName: "asc" },
    select: {
      id: true,
      displayName: true,
      kind: true,
      memberships: { where: { isPrimary: true, subteam: { seasonId: season.id } }, select: { subteam: { select: { name: true } } } },
    },
  });

  return (
    <section className="space-y-4">
      <BackLink />
      <h1 className="text-2xl font-semibold">People and signups</h1>
      <form className="flex gap-2" role="search">
        <input name="q" defaultValue={q} placeholder="Name or subteam" aria-label="Search people" className={inputClass} />
        <button className="min-h-11 rounded-md border border-border px-4">Search</button>
      </form>
      <ul className="divide-y divide-border rounded-md border border-border" data-testid="people">
        {people.map((p) => (
          <li key={p.id}>
            <Link href={`/planner/people/${p.id}`} className="block px-3 py-2 hover:bg-muted">
              <span className="block">{p.displayName}</span>
              <span className="block text-sm text-muted-foreground">
                {kindLabel(p.kind)}
                {p.memberships[0] ? ` · ${p.memberships[0].subteam.name}` : ""}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {people.length === 0 && <p className="text-muted-foreground">Nobody matches.</p>}
    </section>
  );
}
