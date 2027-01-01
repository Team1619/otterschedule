import Link from "next/link";
import { Avatar, photoUrl } from "@/components/avatar";
import { CoverageViews } from "@/components/coverage-views";
import { Card, ChipRow, EmptyState, Icon, IconLink, LinkChip, SectionHeader } from "@/components/m3";
import { MentorFlag } from "@/components/mentor-flag";
import { NoSeason } from "@/components/no-season";
import { PageHeader } from "@/components/page-header";
import { iso, pickDate } from "@/lib/calendar/weeks";
import { loadCoverage } from "@/lib/coverage/load";
import { formatTime, zonedDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { withPronouns } from "@/lib/people/profile";
import { canSeeMentorFlag, canSeeSeasonOf, canViewCoverage } from "@/lib/permissions";
import { getActiveSeason } from "@/lib/season";
import { requireAllowed } from "@/lib/session";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

/**
 * Everyone coming on one day, each person once with all their shifts. The same names the
 * shifts' own pages show, so it is for everyone who sees Coverage; reasons, notes and who
 * dropped never appear here. A name opens the person's season for those who may see it.
 */
export default async function CoverageDayPage({ searchParams }: { searchParams: Promise<{ date?: string; subteam?: string; who?: string }> }) {
  const viewer = await requireAllowed(canViewCoverage);
  const season = await getActiveSeason();
  if (!season) return <NoSeason />;
  const sp = await searchParams;
  const day = pickDate(sp.date, zonedDate(new Date(), season.timeZone), season);
  const date = iso(day);
  const who = sp.who === "members" ? "MEMBER" : sp.who === "mentors" ? "MENTOR" : null;
  const subteams = await prisma.subteam.findMany({ where: { seasonId: season.id, archivedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  const subteam = subteams.find((s) => s.id === sp.subteam) ?? null;
  const open = { seasonId: season.id, status: "OPEN" as const };
  const [{ shifts, coverage }, rows, before, after] = await Promise.all([
    loadCoverage(season.id, day, day, season.minMentorsPerShift),
    prisma.signup.findMany({
      where: { status: { in: ["PLANNED", "ATTENDED"] }, person: { active: true }, shift: { ...open, localDate: day } },
      orderBy: [{ person: { displayName: "asc" } }, { shift: { startsAt: "asc" } }],
      select: {
        reason: true,
        subteam: { select: { id: true, name: true } },
        shift: { select: { id: true, name: true, startLocal: true, endLocal: true } },
        person: {
          select: {
            id: true,
            displayName: true,
            pronouns: true,
            kind: true,
            photo: { select: { hash: true } },
            memberships: { where: { subteam: { seasonId: season.id } }, select: { subteamId: true } },
          },
        },
      },
    }),
    // The arrows skip days without shifts.
    prisma.shift.findFirst({ where: { ...open, localDate: { lt: day } }, orderBy: { localDate: "desc" }, select: { localDate: true } }),
    prisma.shift.findFirst({ where: { ...open, localDate: { gt: day } }, orderBy: { localDate: "asc" }, select: { localDate: true } }),
  ]);

  const people = new Map<string, { person: (typeof rows)[number]["person"]; signups: { late: boolean; subteam: { id: string; name: string }; shift: (typeof rows)[number]["shift"] }[] }>();
  for (const { person, reason, ...s } of rows) {
    const p = people.get(person.id) ?? { person, signups: [] };
    p.signups.push({ ...s, late: reason === "LATE" });
    people.set(person.id, p);
  }
  const coming = [...people.values()].filter(
    (p) => (!who || p.person.kind === who) && (!subteam || p.signups.some((s) => s.subteam.id === subteam.id)),
  );
  const groups = [
    { title: "Members", list: coming.filter((p) => p.person.kind === "MEMBER") },
    { title: "Mentors", list: coming.filter((p) => p.person.kind === "MENTOR") },
  ].filter((g) => g.list.length > 0);
  const openShifts = shifts.filter((s) => s.status === "OPEN");

  const href = (o: { date?: string; subteam?: string | null; who?: string | null }) => {
    const q = new URLSearchParams({ date: o.date ?? date });
    const t = o.subteam === undefined ? subteam?.id : o.subteam;
    const w = o.who === undefined ? (who ? sp.who : null) : o.who;
    if (t) q.set("subteam", t);
    if (w) q.set("who", w);
    return `/coverage/day?${q}`;
  };

  return (
    <section className="space-y-4">
      <PageHeader title="Coverage">Everyone coming on one day.</PageHeader>
      <CoverageViews viewer={viewer} view="day" date={date} subteam={subteam?.id} />
      <ChipRow label="Filter by role" className="-my-2">
        <LinkChip href={href({ who: null })} selected={!who}>
          Everyone
        </LinkChip>
        <LinkChip href={href({ who: "members" })} selected={who === "MEMBER"}>
          Members
        </LinkChip>
        <LinkChip href={href({ who: "mentors" })} selected={who === "MENTOR"}>
          Mentors
        </LinkChip>
      </ChipRow>
      <ChipRow label="Filter by subteam" className="-my-2">
        <LinkChip href={href({ subteam: null })} selected={!subteam}>
          All subteams
        </LinkChip>
        {subteams.map((t) => (
          <LinkChip key={t.id} href={href({ subteam: t.id })} selected={subteam?.id === t.id}>
            {t.name}
          </LinkChip>
        ))}
      </ChipRow>
      <nav className="flex min-h-12 items-center justify-between gap-1" aria-label="Day">
        {before ? <IconLink href={href({ date: iso(before.localDate) })} icon="chevron_left" label="Previous day with shifts" /> : <span className="size-12" />}
        <h2 className="text-title-m text-on-surface" data-testid="day-label">
          {day.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "short", day: "numeric" })}
        </h2>
        {after ? <IconLink href={href({ date: iso(after.localDate) })} icon="chevron_right" label="Next day with shifts" /> : <span className="size-12" />}
      </nav>

      {openShifts.length === 0 ? (
        <EmptyState icon="event_busy" title="No shifts this day">
          Use the arrows to go to the nearest day with shifts.
        </EmptyState>
      ) : (
        <>
          <Card variant="outlined" className="p-0">
            <ul className="divide-y divide-outline-variant" data-testid="day-shifts">
              {openShifts.map((s) => {
                const c = coverage.get(s.id)!;
                return (
                  <li key={s.id}>
                    <Link href={`/coverage/shift/${s.id}`} className="state-layer focus-ring flex min-h-14 items-center gap-3 px-4 py-2">
                      <span className="min-w-0 flex-1">
                        <span className="block text-body-l text-on-surface">{s.name}</span>
                        <span className="block text-body-m text-on-surface-variant" data-numeric>
                          {formatTime(s.startLocal)}–{formatTime(s.endLocal)} · {c.members} {c.members === 1 ? "member" : "members"}, {c.mentors}{" "}
                          {c.mentors === 1 ? "mentor" : "mentors"}
                        </span>
                      </span>
                      {canSeeMentorFlag(viewer) && <MentorFlag mentors={c.mentors} min={season.minMentorsPerShift} compact />}
                      <Icon name="chevron_right" className="shrink-0 text-on-surface-variant" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Card>

          {groups.length === 0 ? (
            <EmptyState icon="groups" title={subteam || who ? "Nobody matches these filters" : "Nobody is signed up yet"} />
          ) : (
            groups.map((g) => (
              <Card key={g.title} variant="outlined" className="p-0" data-testid={`day-${g.title.toLowerCase()}`}>
                <SectionHeader>
                  {g.title} ({g.list.length})
                </SectionHeader>
                <ul className="divide-y divide-outline-variant">
                  {g.list.map(({ person, signups }) => {
                    const opens = canSeeSeasonOf(viewer, { id: person.id, kind: person.kind, subteamIds: person.memberships.map((m) => m.subteamId) });
                    const row = cn("flex min-h-14 items-start gap-4 px-4 py-3", opens && "state-layer focus-ring");
                    const body = (
                      <>
                        <Avatar name={person.displayName} src={photoUrl(person.id, person.photo?.hash)} />
                        <span className="min-w-0 flex-1 space-y-0.5">
                          <span className="block text-body-l text-on-surface">{withPronouns(person.displayName, person.pronouns)}</span>
                          {signups.map((s) => (
                            <span key={s.shift.id} className="block text-body-m text-on-surface-variant" data-numeric>
                              {formatTime(s.shift.startLocal)}–{formatTime(s.shift.endLocal)} · {s.subteam.name}
                              {s.late && (
                                <span className="inline-flex items-center gap-1 align-bottom">
                                  {" "}
                                  · <Icon name="directions_run" size={18} /> Running late
                                </span>
                              )}
                            </span>
                          ))}
                        </span>
                        {opens && <Icon name="chevron_right" className="shrink-0 self-center text-on-surface-variant" />}
                      </>
                    );
                    return (
                      <li key={person.id} data-testid="day-person">
                        {opens ? (
                          <Link href={`/coverage/person/${person.id}?from=${date}`} className={row}>
                            {body}
                          </Link>
                        ) : (
                          <div className={row}>{body}</div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </Card>
            ))
          )}
        </>
      )}
    </section>
  );
}
