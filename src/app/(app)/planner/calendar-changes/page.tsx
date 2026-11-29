import { ActionForm } from "@/components/action-form";
import { BackLink } from "@/components/back-link";
import { computeChanges } from "@/lib/calendar/apply";
import { changeCount, type ShiftChange } from "@/lib/calendar/generate";
import { prisma } from "@/lib/db";
import { formatLongDate, formatTime, parseDateOnly } from "@/lib/dates";
import { getActiveSeason } from "@/lib/season";
import { requirePlanner } from "@/lib/session";
import { applyCalendarChanges } from "../actions";

export const dynamic = "force-dynamic";

const when = (c: { localDate: string; startLocal: string }) =>
  `${formatLongDate(parseDateOnly(c.localDate))}, ${formatTime(c.startLocal)}`;

export default async function CalendarChangesPage() {
  await requirePlanner();
  const season = await getActiveSeason();
  if (!season) return <p>No active season yet.</p>;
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
    <section className="space-y-4">
      <BackLink />
      <div>
        <h1 className="text-2xl font-semibold">Calendar changes</h1>
        <p className="text-muted-foreground">
          Shifts follow the templates and special dates only when you apply. Shifts that have started never change.
        </p>
      </div>
      {last && (
        <p className="rounded-md border border-border px-3 py-2 text-sm" data-testid="last-applied">
          Last applied{" "}
          {last.createdAt.toLocaleString("en-US", { timeZone: season.timeZone, dateStyle: "medium", timeStyle: "short" })}
          {last.actor ? ` by ${last.actor.displayName}` : " by the system"}: {lastParts.join(", ") || "no changes"}.
        </p>
      )}
      {total === 0 ? (
        <p data-testid="no-changes">The calendar is up to date.</p>
      ) : (
        <>
          <table className="w-full text-sm" data-testid="change-summary">
            <tbody>
              {rows
                .filter(([, n]) => n > 0)
                .map(([label, n]) => (
                  <tr key={label} className="border-b border-border">
                    <td className="py-2">{label}</td>
                    <td className="py-2 text-right font-medium">{n}</td>
                  </tr>
                ))}
            </tbody>
          </table>
          {affected.length > 0 && (
            <div className="space-y-2">
              <h2 className="font-medium text-danger">Shifts people have signed up for</h2>
              <ul className="divide-y divide-border rounded-md border border-danger/50" data-testid="affected">
                {affected.map((a) => (
                  <li key={a.id} className="px-3 py-2 text-sm">
                    <span className="block font-medium">
                      {a.name}, {when(a)}
                    </span>
                    <span className="block text-muted-foreground">
                      {a.what} · {a.signupCount} signed up
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <ActionForm action={applyCalendarChanges} submitLabel={`Apply ${total} changes`} testId="apply-changes" />
        </>
      )}
    </section>
  );
}
