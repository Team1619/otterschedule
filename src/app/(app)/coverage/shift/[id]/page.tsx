import { notFound } from "next/navigation";
import { Avatar, photoUrl } from "@/components/avatar";
import { withPronouns } from "@/lib/people/profile";
import { Card, EmptyState, Icon, SectionHeader } from "@/components/m3";
import { PageHeader } from "@/components/page-header";
import { MentorFlag } from "@/components/mentor-flag";
import { formatDateOnly, formatLongDate, formatTime } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { canSeeDroppedList, canSeeMentorFlag, canSeeReasonsAndNotes, canSignUp, canViewCoverage } from "@/lib/permissions";
import { ShiftSignUp } from "@/components/shift-sign-up";
import { quickSignUps } from "@/lib/signups/quick";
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
  if (!shift || !shift.season.isActive) notFound();

  const rows = await prisma.signup.findMany({
    where: { shiftId: shift.id },
    select: {
      personId: true,
      subteamId: true,
      status: true,
      reason: true,
      reasonNote: true,
      subteam: { select: { name: true } },
      extraSubteams: { select: { subteamId: true, subteam: { select: { name: true } } } },
      person: { select: { displayName: true, pronouns: true, kind: true, active: true, photo: { select: { hash: true } } } },
    },
    orderBy: { person: { displayName: "asc" } },
  });
  // Strip what this viewer may not see before anything else touches the rows. "Running late"
  // itself is for everyone; its note, and every drop reason and note, are not.
  const signups = rows
    .filter((s) => showDropped || s.status !== "DROPPED")
    .map((s) => (showNotes ? s : { ...s, reason: s.reason === "LATE" && s.status !== "DROPPED" ? s.reason : null, reasonNote: null }))
    // Someone working for two subteams is listed under each.
    .map((s) => ({ ...s, subteamNames: [s.subteam.name, ...s.extraSubteams.map((e) => e.subteam.name)] }));
  const c = coverageOf(
    { id: shift.id, localDate: formatDateOnly(shift.localDate), status: shift.status },
    signups.map((s) => ({ ...s, otherSubteamIds: s.extraSubteams.map((e) => e.subteamId), shiftId: shift.id, personKind: s.person.kind, personActive: s.person.active })),
    shift.season.minMentorsPerShift,
  );
  const coming = signups.filter((s) => s.person.active && (s.status === "PLANNED" || s.status === "ATTENDED"));
  const dropped = signups.filter((s) => s.status === "DROPPED");
  const groups = [...new Set(coming.flatMap((s) => s.subteamNames))].sort();
  // Sign up right here, for anyone who can (not volunteers, nor people waiting for approval).
  const offer = canSignUp(viewer) ? (await quickSignUps(viewer.id, shift.seasonId, [shift]))?.(shift) : null;

  return (
    <section className="space-y-6">
      <PageHeader title={shift.name} back={{ href: `/coverage?week=${formatDateOnly(shift.localDate)}`, label: "Coverage" }}>
        {formatLongDate(shift.localDate)} ·{" "}
        <time data-numeric>
          {formatTime(shift.startLocal)}–{formatTime(shift.endLocal)}
        </time>
        {shift.status === "CANCELLED" ? " · Cancelled" : ""}
      </PageHeader>
      <div className="flex flex-wrap items-center gap-3 rounded-shape-md bg-surface-container px-4 py-3" data-testid="roster-counts">
        <span className="text-title-s text-on-surface" data-numeric>
          {c.mentors} mentors · {c.members} members · {c.total} at HQ
        </span>
        {showFlag && shift.status === "OPEN" && <MentorFlag mentors={c.mentors} min={shift.season.minMentorsPerShift} />}
      </div>
      {offer && <ShiftSignUp {...offer} variant="full" />}

      {coming.length === 0 ? (
        <EmptyState icon="groups" title="Nobody is signed up yet" />
      ) : (
        <div className="space-y-4" data-testid="roster">
          {groups.map((g) => {
            const list = coming
              .filter((s) => s.subteamNames.includes(g))
              .sort((a, b) => (a.person.kind === b.person.kind ? 0 : a.person.kind === "MENTOR" ? -1 : 1));
            return (
              <Card key={g} variant="outlined" className="p-0">
                <SectionHeader>
                  {g} ({list.length})
                </SectionHeader>
                <ul className="divide-y divide-outline-variant">
                  {list.map((s) => (
                    <li key={s.personId} className="flex min-h-14 items-center gap-4 px-4 py-2">
                      <Avatar name={s.person.displayName} src={photoUrl(s.personId, s.person.photo?.hash)} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-body-l text-on-surface">{withPronouns(s.person.displayName, s.person.pronouns)}</span>
                        {s.reason === "LATE" && (
                          <span className="flex items-center gap-1 text-body-m text-on-surface-variant" data-testid="running-late">
                            <Icon name="directions_run" size={18} />
                            Running late
                            {showNotes && s.reasonNote ? <span data-testid="private">: {s.reasonNote}</span> : ""}
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 text-label-m text-on-surface-variant">
                        {s.person.kind === "MENTOR" ? "Mentor" : "Member"}
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}
        </div>
      )}

      {showDropped && dropped.length > 0 && (
        <Card variant="outlined" className="p-0" data-testid="dropped">
          <SectionHeader>Dropped</SectionHeader>
          <ul className="divide-y divide-outline-variant">
            {dropped.map((s) => (
              <li key={s.personId} className="px-4 py-2">
                <span className="block text-body-l text-on-surface">
                  {s.person.displayName} · {s.subteamNames.join(", ")}
                </span>
                {showNotes && (
                  <span className="block text-body-m text-on-surface-variant" data-testid="private">
                    {s.reason ? REASON_LABEL[s.reason] : "No reason"}
                    {s.reasonNote ? `: ${s.reasonNote}` : ""}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </section>
  );
}
