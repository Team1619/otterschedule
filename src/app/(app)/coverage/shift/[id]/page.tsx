import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { MentorFlag } from "@/components/mentor-flag";
import { formatDateOnly, formatLongDate, formatTime } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { canSeeDroppedList, canSeeMentorFlag, canSeeReasonsAndNotes, canViewCoverage } from "@/lib/permissions";
import { coverageOf } from "@/lib/rules/coverage";
import { requireAllowed } from "@/lib/session";
import { REASON_LABEL } from "@/lib/signups/policy";

export const dynamic = "force-dynamic";

/**
 * Who is signed up for one shift, by subteam (the 2026 Selector tab). Who sees what:
 * names and "running late" for everyone; reasons and notes (the late note included)
 * for mentors and planners; the dropped list for mentors, planners, member leads and assistant
 * leads (names only for member leads); the two-mentor flag for everyone but members without a
 * lead role. Emails never appear here.
 */
export default async function ShiftRosterPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireAllowed(canViewCoverage);
  const showNotes = canSeeReasonsAndNotes(viewer);
  const showDropped = canSeeDroppedList(viewer);
  const showFlag = canSeeMentorFlag(viewer);
  const { id } = await params;
  const shift = await prisma.shift.findUnique({ where: { id }, include: { season: true } });
  if (!shift || !shift.season.isActive || shift.type !== "WORK_SHIFT") notFound();

  const rows = await prisma.signup.findMany({
    where: { shiftId: shift.id },
    select: {
      personId: true,
      subteamId: true,
      status: true,
      reason: true,
      reasonNote: true,
      subteam: { select: { name: true } },
      person: { select: { displayName: true, kind: true, active: true } },
    },
    orderBy: { person: { displayName: "asc" } },
  });
  // Strip what this viewer may not see before anything else touches the rows. "Running late"
  // itself is for everyone; its note, and every drop reason and note, are not.
  const signups = rows
    .filter((s) => showDropped || s.status !== "DROPPED")
    .map((s) => (showNotes ? s : { ...s, reason: s.reason === "LATE" && s.status !== "DROPPED" ? s.reason : null, reasonNote: null }));
  const c = coverageOf(
    { id: shift.id, localDate: formatDateOnly(shift.localDate), type: shift.type, status: shift.status },
    signups.map((s) => ({ ...s, shiftId: shift.id, personKind: s.person.kind, personActive: s.person.active })),
    shift.season.minMentorsPerShift,
  );
  const coming = signups.filter((s) => s.person.active && (s.status === "PLANNED" || s.status === "ATTENDED"));
  const dropped = signups.filter((s) => s.status === "DROPPED");
  const groups = [...new Set(coming.map((s) => s.subteam.name))].sort();

  return (
    <section className="space-y-4">
      <BackLink href={`/coverage?week=${formatDateOnly(shift.localDate)}`} label="Coverage" />
      <div>
        <h1 className="text-2xl font-semibold">{shift.name}</h1>
        <p className="text-muted-foreground">
          {formatLongDate(shift.localDate)} · {formatTime(shift.startLocal)}–{formatTime(shift.endLocal)}
          {shift.status === "CANCELLED" ? " · Cancelled" : ""}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2" data-testid="roster-counts">
        <span className="font-medium">
          {c.mentors} mentors · {c.members} members · {c.total} at HQ
        </span>
        {showFlag && shift.status === "OPEN" && <MentorFlag mentors={c.mentors} min={shift.season.minMentorsPerShift} />}
      </div>

      {coming.length === 0 ? (
        <p className="text-muted-foreground">Nobody is signed up yet.</p>
      ) : (
        <div className="space-y-3" data-testid="roster">
          {groups.map((g) => {
            const list = coming.filter((s) => s.subteam.name === g).sort((a, b) => (a.person.kind === b.person.kind ? 0 : a.person.kind === "MENTOR" ? -1 : 1));
            return (
              <div key={g}>
                <h2 className="mb-1 text-sm font-medium text-muted-foreground">
                  {g} ({list.length})
                </h2>
                <ul className="divide-y divide-border rounded-md border border-border">
                  {list.map((s) => (
                    <li key={s.personId} className="flex items-center justify-between gap-2 px-3 py-2">
                      <span>{s.person.displayName}</span>
                      <span className="text-right text-sm text-muted-foreground">
                        {s.person.kind === "MENTOR" ? "Mentor" : "Member"}
                        {s.reason === "LATE" && (
                          <span className="block" data-testid="running-late">
                            Running late
                            {showNotes && s.reasonNote ? <span data-testid="private">: {s.reasonNote}</span> : ""}
                          </span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}

      {showDropped && dropped.length > 0 && (
        <div data-testid="dropped">
          <h2 className="mb-1 text-sm font-medium text-muted-foreground">
            Dropped
          </h2>
          <ul className="divide-y divide-border rounded-md border border-border text-sm">
            {dropped.map((s) => (
              <li key={s.personId} className="px-3 py-2">
                {s.person.displayName} · {s.subteam.name}
                {showNotes && (
                  <span className="block text-muted-foreground" data-testid="private">
                    {s.reason ? REASON_LABEL[s.reason] : "No reason"}
                    {s.reasonNote ? `: ${s.reasonNote}` : ""}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
