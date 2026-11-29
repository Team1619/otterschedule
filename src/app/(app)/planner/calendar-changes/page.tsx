import { ActionForm } from "@/components/action-form";
import { EmptyState, Icon } from "@/components/m3";
import { PageHeader } from "@/components/page-header";
import { computeChanges } from "@/lib/calendar/apply";
import { changeCount, type ShiftChange } from "@/lib/calendar/generate";
import { prisma } from "@/lib/db";
import { formatLongDate, formatTime, parseDateOnly } from "@/lib/dates";
import { getActiveSeason } from "@/lib/season";
import { requirePlanner } from "@/lib/session";
import { applyCalendarChanges } from "../actions";
import { NoSeason } from "@/components/no-season";

export const dynamic = "force-dynamic";

const when = (c: { localDate: string; startLocal: string }) =>
  `${formatLongDate(parseDateOnly(c.localDate))}, ${formatTime(c.startLocal)}`;

export default async function CalendarChangesPage() {
  await requirePlanner();
  const season = await getActiveSeason();
  if (!season) return <NoSeason />;
  const r = await computeChanges(prisma, season.id);
  const total = changeCount(r);
  const last = await prisma.auditLog.findFirst({
    where: { entityType: "Season", entityId: season.id, action: "generate" },
    orderBy: { createdAt: "desc" },
    include: { actor: { select: { displayName: true } } },
  });
  const lastCounts = (last?.after ?? {}) as Record<string, number>;
  const lastParts = [
    ["created", "created"],
    ["updated", "changed"],
    ["reopened", "reopened"],
    ["cancelled", "cancelled"],
    ["deleted", "removed"],
  ]
    .filter(([k]) => lastCounts[k] > 0)
    .map(([k, label]) => `${lastCounts[k]} ${label}`);
  // Changes that affect people who have signed up are listed one by one.
  const affected: (ShiftChange & { what: string })[] = [
    ...r.cancel.map((c) => ({ ...c, what: "Cancelled" })),
    ...r.update.filter((u) => u.signupCount > 0).map((u) => ({ ...u, what: `Changes to ${formatTime(u.data.startLocal)}–${formatTime(u.data.endLocal)}` })),
    ...r.reopen.filter((u) => u.signupCount > 0).map((u) => ({ ...u, what: "Reopened" })),
  ].sort((a, b) => a.localDate.localeCompare(b.localDate));

  const rows = [
    ["New shifts", r.create.length],
    ["Changed", r.update.length],
    ["Reopened", r.reopen.length],
    ["Cancelled (people had signed up)", r.cancel.length],
    ["Removed (nobody had signed up)", r.delete.length],
  ] as const;

  return (
    <section className="space-y-6">
      <PageHeader title="Calendar changes" back={{ href: "/planner", label: "Planner" }}>
        Shifts follow the templates and special dates only when you apply. Shifts that have started never change.
      </PageHeader>
      {last && (
        <p className="flex items-start gap-2 rounded-shape-md bg-surface-container px-4 py-3 text-body-m text-on-surface" data-testid="last-applied">
          <Icon name="schedule" size={20} className="mt-px text-on-surface-variant" />
          <span>
            Last applied{" "}
            {last.createdAt.toLocaleString("en-US", { timeZone: season.timeZone, dateStyle: "medium", timeStyle: "short" })}
            {last.actor ? ` by ${last.actor.displayName}` : " by the system"}: {lastParts.join(", ") || "no changes"}.
          </span>
        </p>
      )}
      {total === 0 ? (
        <EmptyState icon="check_circle" title="The calendar is up to date">
          <span data-testid="no-changes">Shifts match the templates and special dates.</span>
        </EmptyState>
      ) : (
        <>
          <div className="overflow-hidden rounded-shape-md border border-outline-variant">
            <table className="w-full text-body-m" data-testid="change-summary">
              <tbody className="divide-y divide-outline-variant">
                {rows
                  .filter(([, n]) => n > 0)
                  .map(([label, n]) => (
                    <tr key={label}>
                      <td className="px-4 py-3 text-on-surface">{label}</td>
                      <td className="px-4 py-3 text-right text-title-s text-on-surface">{n}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          {affected.length > 0 && (
            <div className="space-y-2">
              <h2 className="flex items-center gap-2 text-title-m text-error">
                <Icon name="warning" size={20} />
                Shifts people have signed up for
              </h2>
              <ul className="divide-y divide-outline-variant rounded-shape-md border border-error" data-testid="affected">
                {affected.map((a) => (
                  <li key={a.id} className="px-4 py-3">
                    <span className="block text-title-s text-on-surface">
                      {a.name}, {when(a)}
                    </span>
                    <span className="block text-body-m text-on-surface-variant">
                      {a.what} · {a.signupCount} signed up
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <ActionForm action={applyCalendarChanges} submitLabel={`Apply ${total} changes`} submitIcon="check" testId="apply-changes" />
        </>
      )}
    </section>
  );
}
