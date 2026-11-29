import { ActionForm } from "@/components/action-form";
import { Avatar, photoUrl } from "@/components/avatar";
import { Card, Checkbox, EmptyState, Select } from "@/components/m3";
import { PageHeader } from "@/components/page-header";
import { prisma } from "@/lib/db";
import { KIND_WORD, LEAD_WORD, withPronouns } from "@/lib/people/profile";
import { getActiveSeason } from "@/lib/season";
import { requirePlanner } from "@/lib/session";
import { approvePerson, declinePerson, decideRoleRequest } from "./actions";

export const dynamic = "force-dynamic";

/** People waiting to be let in, and team members asking for another kind or a lead role. */
export default async function RequestsPage() {
  await requirePlanner();
  const season = await getActiveSeason();
  const membershipSelect = {
    where: { subteam: { seasonId: season?.id ?? "" } },
    orderBy: [{ isPrimary: "desc" as const }, { subteam: { name: "asc" as const } }],
    select: { isPrimary: true, role: true, requestedRole: true, subteam: { select: { name: true } } },
  };
  const personSelect = {
    id: true,
    displayName: true,
    pronouns: true,
    email: true,
    kind: true,
    onboarded: true,
    requestedKind: true,
    photo: { select: { hash: true } },
    memberships: membershipSelect,
  };
  const [waiting, asking] = await Promise.all([
    prisma.person.findMany({ where: { active: true, pending: true }, orderBy: { createdAt: "asc" }, select: personSelect }),
    prisma.person.findMany({
      where: {
        active: true,
        pending: false,
        OR: [{ requestedKind: { not: null } }, { memberships: { some: { requestedRole: { not: null }, subteam: { seasonId: season?.id ?? "" } } } }],
      },
      orderBy: { displayName: "asc" },
      select: personSelect,
    }),
  ]);
  const subteamsOf = (p: (typeof waiting)[number]) => p.memberships.map((m) => m.subteam.name).join(", ") || "None";
  const leadAsk = (p: (typeof waiting)[number]) => p.memberships.find((m) => m.requestedRole);

  return (
    <section className="space-y-6">
      <PageHeader title="Requests" back={{ href: "/planner", label: "Planner" }}>
        People who signed in with a team email and are waiting to be let in, and team members asking for another role.
        Only approve a mentor once they have cleared FIRST screening.
      </PageHeader>

      <div className="space-y-3">
        <h2 className="text-title-l text-on-surface">Waiting to join ({waiting.length})</h2>
        {waiting.length === 0 ? (
          <EmptyState icon="person_add" title="Nobody is waiting" />
        ) : (
          <ul className="space-y-3" data-testid="waiting-people">
            {waiting.map((p) => {
              const lead = leadAsk(p);
              return (
                <li key={p.id}>
                  <Card variant="outlined" className="space-y-3 p-4" data-testid={`waiting-${p.email}`}>
                    <div className="flex items-center gap-3">
                      <Avatar name={p.displayName} src={photoUrl(p.id, p.photo?.hash)} />
                      <div className="min-w-0">
                        <p className="text-title-m text-on-surface">{withPronouns(p.displayName, p.pronouns)}</p>
                        <p className="text-body-m text-on-surface-variant">{p.email}</p>
                      </div>
                    </div>
                    {p.onboarded ? (
                      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-body-m">
                        <dt className="text-on-surface-variant">Asked to join as</dt>
                        <dd className="text-on-surface">{KIND_WORD[p.requestedKind ?? p.kind]}</dd>
                        <dt className="text-on-surface-variant">Subteams</dt>
                        <dd className="text-on-surface">{subteamsOf(p)}</dd>
                        <dt className="text-on-surface-variant">Lead role</dt>
                        <dd className="text-on-surface">{lead?.requestedRole ? `${LEAD_WORD[lead.requestedRole]}, ${lead.subteam.name}` : "None"}</dd>
                      </dl>
                    ) : (
                      <p className="text-body-m text-on-surface-variant">Hasn&apos;t finished signing up yet.</p>
                    )}
                    <ActionForm action={approvePerson} submitLabel="Let them in" submitIcon="check" className="space-y-3">
                      <input type="hidden" name="personId" value={p.id} />
                      <Select label="As" name="kind" defaultValue={p.requestedKind ?? p.kind} className="max-w-60">
                        {(["MEMBER", "MENTOR", "VOLUNTEER"] as const).map((k) => (
                          <option key={k} value={k}>
                            {KIND_WORD[k]}
                          </option>
                        ))}
                      </Select>
                      {lead?.requestedRole && (
                        <Checkbox name="acceptLead" defaultChecked>
                          Also make them {LEAD_WORD[lead.requestedRole].toLowerCase()} of {lead.subteam.name}
                        </Checkbox>
                      )}
                    </ActionForm>
                    <ActionForm
                      action={declinePerson}
                      submitLabel="Turn away"
                      submitVariant="text"
                      submitIcon="close"
                      confirm={{ title: `Turn away ${p.displayName}?`, body: "They can no longer sign in. Adding them to the roster lets them in later.", confirmLabel: "Turn away" }}
                    >
                      <input type="hidden" name="personId" value={p.id} />
                    </ActionForm>
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="space-y-3">
        <h2 className="text-title-l text-on-surface">Role changes ({asking.length})</h2>
        {asking.length === 0 ? (
          <EmptyState icon="badge" title="No role changes asked for" />
        ) : (
          <ul className="space-y-3" data-testid="role-requests">
            {asking.map((p) => {
              const lead = leadAsk(p);
              const current = p.memberships.find((m) => m.isPrimary);
              return (
                <li key={p.id}>
                  <Card variant="outlined" className="space-y-3 p-4" data-testid={`asking-${p.email}`}>
                    <div className="flex items-center gap-3">
                      <Avatar name={p.displayName} src={photoUrl(p.id, p.photo?.hash)} />
                      <div className="min-w-0">
                        <p className="text-title-m text-on-surface">{withPronouns(p.displayName, p.pronouns)}</p>
                        <p className="text-body-m text-on-surface-variant">
                          {KIND_WORD[p.kind]}
                          {current && current.role !== "NONE" ? ` · ${LEAD_WORD[current.role]}, ${current.subteam.name}` : ""}
                        </p>
                      </div>
                    </div>
                    {p.requestedKind && (
                      <Decision personId={p.id} part="kind" text={`Asks to be a ${KIND_WORD[p.requestedKind].toLowerCase()}`} />
                    )}
                    {lead?.requestedRole && (
                      <Decision
                        personId={p.id}
                        part="lead"
                        text={lead.requestedRole === "NONE" ? `Asks to step down as a lead of ${lead.subteam.name}` : `Asks to be ${LEAD_WORD[lead.requestedRole].toLowerCase()} of ${lead.subteam.name}`}
                      />
                    )}
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

function Decision({ personId, part, text }: { personId: string; part: "kind" | "lead"; text: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2" data-testid={`decide-${part}`}>
      <span className="min-w-0 flex-1 text-body-l text-on-surface">{text}</span>
      <ActionForm action={decideRoleRequest} submitLabel="Approve" submitVariant="tonal" submitIcon="check" className="space-y-0">
        <input type="hidden" name="personId" value={personId} />
        <input type="hidden" name="part" value={part} />
        <input type="hidden" name="decision" value="approve" />
      </ActionForm>
      <ActionForm action={decideRoleRequest} submitLabel="Decline" submitVariant="text" className="space-y-0">
        <input type="hidden" name="personId" value={personId} />
        <input type="hidden" name="part" value={part} />
        <input type="hidden" name="decision" value="decline" />
      </ActionForm>
    </div>
  );
}
