import { Avatar, photoUrl } from "@/components/avatar";
import { Banner, Button, Card, EmptyState, ListItemLink, Select, TextField } from "@/components/m3";
import { PageHeader } from "@/components/page-header";
import { prisma } from "@/lib/db";
import { KIND_WORD, withPronouns } from "@/lib/people/profile";
import { requireAdmin } from "@/lib/session";

export const dynamic = "force-dynamic";

const SHOW = { active: "On the team", pending: "Waiting for approval", inactive: "Deactivated", all: "Everyone" } as const;
type Show = keyof typeof SHOW;

/** Everyone in the app, for admins: members, mentors, volunteers, people waiting and people deactivated. */
export default async function AdminPeoplePage({ searchParams }: { searchParams: Promise<{ q?: string; show?: string; deleted?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 50);
  const show: Show = sp.show && sp.show in SHOW ? (sp.show as Show) : "active";
  const people = await prisma.person.findMany({
    where: {
      ...(show === "active" ? { active: true, pending: false } : show === "pending" ? { active: true, pending: true } : show === "inactive" ? { active: false } : {}),
      ...(q
        ? { OR: [{ displayName: { contains: q, mode: "insensitive" } }, { rosterName: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }] }
        : {}),
    },
    orderBy: { displayName: "asc" },
    take: 200,
    select: { id: true, displayName: true, pronouns: true, email: true, kind: true, active: true, pending: true, isPlanner: true, isAdmin: true, isMealCoordinator: true, isTeamLead: true, photo: { select: { hash: true } } },
  });
  return (
    <section className="space-y-6">
      <PageHeader title="People" back={{ href: "/admin", label: "Admin" }}>
        Everyone in the app. Open someone to change anything about them: names, email, roles, subteams, picture, access.
      </PageHeader>
      {sp.deleted === "1" && (
        <Banner tone="success" testId="admin-deleted" role="status">
          Deleted for good.
        </Banner>
      )}
      <form className="flex flex-wrap items-start gap-2" role="search">
        <TextField label="Search" name="q" defaultValue={q} leadingIcon="search" className="min-w-60 flex-1" supportingText="A name or an email" />
        <Select label="Show" name="show" defaultValue={show} className="w-56">
          {Object.entries(SHOW).map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </Select>
        <Button type="submit" variant="tonal" className="mt-2">
          Search
        </Button>
      </form>
      {people.length === 0 ? (
        <EmptyState icon="search" title="Nobody matches" />
      ) : (
        <Card variant="outlined" className="p-0">
          <ul className="divide-y divide-outline-variant" data-testid="admin-people">
            {people.map((p) => (
              <ListItemLink
                key={p.id}
                href={`/admin/people/${p.id}`}
                leading={<Avatar name={p.displayName} src={photoUrl(p.id, p.photo?.hash)} />}
                headline={withPronouns(p.displayName, p.pronouns)}
                supporting={[
                  KIND_WORD[p.kind],
                  p.isPlanner ? "Planner" : null,
                  p.isTeamLead ? "Team lead" : null,
                  p.isMealCoordinator ? "Meal coordinator" : null,
                  p.isAdmin ? "Admin" : null,
                  p.pending ? "Waiting for approval" : null,
                  p.active ? null : "Deactivated",
                  p.email,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              />
            ))}
          </ul>
        </Card>
      )}
    </section>
  );
}
