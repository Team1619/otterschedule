import { ActionForm } from "@/components/action-form";
import { Button, Card, EmptyState, TextField } from "@/components/m3";
import { PageHeader } from "@/components/page-header";
import { adminEmailsFromEnv } from "@/lib/admin-config";
import { prisma } from "@/lib/db";
import { kindLabel } from "@/lib/permissions";
import { requireAdmin } from "@/lib/session";
import { grantAdmin, revokeAdmin } from "./actions";

export const dynamic = "force-dynamic";

/**
 * Who runs the app. Names only: admins do not see emails. People named in ADMIN_EMAILS on
 * the server are admins whatever is saved here.
 */
export default async function AdminsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const viewer = await requireAdmin();
  const q = ((await searchParams).q ?? "").trim().slice(0, 50);
  const fromServer = [...adminEmailsFromEnv()];
  const admins = await prisma.person.findMany({
    where: { active: true, OR: [{ isAdmin: true }, { email: { in: fromServer, mode: "insensitive" } }] },
    select: { id: true, displayName: true, kind: true, isAdmin: true, email: true },
    orderBy: { displayName: "asc" },
  });
  const found = q
    ? await prisma.person.findMany({
        where: { active: true, pending: false, isAdmin: false, displayName: { contains: q, mode: "insensitive" } },
        select: { id: true, displayName: true, kind: true },
        orderBy: { displayName: "asc" },
        take: 20,
      })
    : [];
  const server = new Set(fromServer);
  return (
    <section className="space-y-6">
      <PageHeader title="Admins" back={{ href: "/admin", label: "Admin" }}>
        Admins manage these settings. Being an admin shows nobody&apos;s signups, reasons or emails.
      </PageHeader>

      <Card variant="outlined" className="p-0">
        <ul className="divide-y divide-outline-variant" data-testid="admins">
          {admins.map((a) => {
            const viaServer = server.has(a.email.toLowerCase());
            return (
              <li key={a.id} className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block text-body-l text-on-surface">{a.displayName}</span>
                  <span className="block text-body-m text-on-surface-variant">
                    {kindLabel(a.kind)}
                    {viaServer ? " · set on the server (ADMIN_EMAILS)" : ""}
                    {a.id === viewer.id ? " · you" : ""}
                  </span>
                </span>
                {a.isAdmin && a.id !== viewer.id && (
                  <ActionForm
                    action={revokeAdmin}
                    submitLabel="Remove"
                    submitVariant="text"
                    submitIcon="person_remove"
                    confirm={{
                      title: `Remove ${a.displayName} as an admin?`,
                      ...(viaServer ? { body: "They stay an admin while the server's ADMIN_EMAILS names them." } : {}),
                      confirmLabel: "Remove",
                    }}
                  >
                    <input type="hidden" name="personId" value={a.id} />
                  </ActionForm>
                )}
              </li>
            );
          })}
        </ul>
      </Card>

      <div className="space-y-3">
        <h2 className="text-title-m text-on-surface">Add an admin</h2>
        <form className="flex items-start gap-2" role="search">
          <TextField label="Search by name" name="q" defaultValue={q} leadingIcon="search" className="flex-1" />
          <Button type="submit" variant="tonal" className="mt-2">
            Search
          </Button>
        </form>
        {q &&
          (found.length === 0 ? (
            <EmptyState icon="search" title="Nobody matches">
              Try part of a name. Only people on the roster who are not admins yet are listed.
            </EmptyState>
          ) : (
            <Card variant="outlined" className="p-0">
              <ul className="divide-y divide-outline-variant" data-testid="admin-candidates">
                {found.map((p) => (
                  <li key={p.id} className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2">
                    <span className="min-w-0 flex-1">
                      <span className="block text-body-l text-on-surface">{p.displayName}</span>
                      <span className="block text-body-m text-on-surface-variant">{kindLabel(p.kind)}</span>
                    </span>
                    <ActionForm action={grantAdmin} submitLabel="Make admin" submitVariant="tonal" submitIcon="person_add">
                      <input type="hidden" name="personId" value={p.id} />
                    </ActionForm>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
      </div>
    </section>
  );
}
