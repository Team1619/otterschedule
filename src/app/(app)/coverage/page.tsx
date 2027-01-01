import Link from "next/link";
import { cache } from "react";
import { buttonVariants, ChipRow, Disclosure, EmptyState, Icon, IconLink, LinkChip } from "@/components/m3";
import { byWeek, dayList, shortDate, weekLabel, type WeekGroup } from "@/lib/coverage/by-week";
import { PageHeader } from "@/components/page-header";
import { CoverageViews } from "@/components/coverage-views";
import { MentorFlag } from "@/components/mentor-flag";
import { TargetCount } from "@/components/target-count";
import { targetsOf, type MemberTargets } from "@/lib/rules/targets";
import { loadCoverage } from "@/lib/coverage/load";
import { iso, mondayOf, pickDate, weekDays } from "@/lib/calendar/weeks";
import { prisma } from "@/lib/db";
import { addDays, formatTime, hasStarted, parseDateOnly, zonedDate } from "@/lib/dates";
import { canSeeMentorFlag, canSignUp, canViewCoverage, canViewSubteam, type Viewer } from "@/lib/permissions";
import { ShiftSignUp } from "@/components/shift-sign-up";
import { quickSignUps } from "@/lib/signups/quick";
import { daysWithoutLead } from "@/lib/rules/subteam-checks";
import { getActiveSeason } from "@/lib/season";
import { requireAllowed } from "@/lib/session";
import { cn } from "@/lib/utils";
import { NoSeason } from "@/components/no-season";

export const dynamic = "force-dynamic";

/** The whole season's coverage, loaded once per page view for both lists below. */
const loadSeasonCoverage = cache((seasonId: string, start: string, end: string, min: number) =>
  loadCoverage(seasonId, parseDateOnly(start), parseDateOnly(end), min),
);

/**
 * Coverage per shift: replaces the 2026 sheet's Summary and Selector tabs. Coverage
 * lives only here. The two-mentor flag and Mentor gaps are for everyone but
 * members without a lead role; Days without the lead show for the subteams the viewer may see
 * on My subteam.
 */
export default async function CoveragePage({ searchParams }: { searchParams: Promise<{ week?: string; subteam?: string; needs?: string }> }) {
  const viewer = await requireAllowed(canViewCoverage);
  const showFlag = canSeeMentorFlag(viewer);
  const season = await getActiveSeason();
  if (!season) return <NoSeason />;
  const sp = await searchParams;
  const days = weekDays(mondayOf(pickDate(sp.week, zonedDate(new Date(), season.timeZone), season)));
  const subteams = (
    await prisma.subteam.findMany({
      where: { seasonId: season.id, archivedAt: null },
      orderBy: { name: "asc" },
      select: { id: true, name: true, memberMin: true, memberGoal: true, memberOptimal: true, memberCap: true },
    })
  ).map((s) => ({ id: s.id, name: s.name, targets: targetsOf(s) }));
  // The core subteams: those with member targets.
  const core = subteams.filter((s): s is { id: string; name: string; targets: MemberTargets } => s.targets !== null);
  const subteam = subteams.find((s) => s.id === sp.subteam) ?? null;
  const { shifts, coverage } = await loadCoverage(season.id, days[0], days[6], season.minMentorsPerShift);
  // "Needs mentors": only the open shifts short of mentors, for those who see the mentor flag.
  const needsMentors = showFlag && sp.needs === "mentors";
  const work = needsMentors ? shifts.filter((s) => s.status === "OPEN" && coverage.get(s.id)?.shortOfMentors) : shifts;
  const href = (week: Date, o: { subteam?: string | null; needs?: boolean } = {}) => {
    const t = o.subteam === undefined ? subteam?.id : o.subteam;
    const n = o.needs ?? needsMentors;
    return `/coverage?week=${iso(week)}${t ? `&subteam=${t}` : ""}${n ? "&needs=mentors" : ""}`;
  };
  // A mentor can sign up for a short shift right here; members and everyone else open the shift.
  const offerFor = viewer.kind === "MENTOR" && canSignUp(viewer) ? await quickSignUps(viewer.id, season.id, shifts) : null;

  return (
    <section className="space-y-4">
      <PageHeader title="Coverage">Who is coming to each shift. Tap a shift to see the names.</PageHeader>
      <CoverageViews viewer={viewer} view="shift" date={sp.week ? iso(days[0]) : undefined} subteam={subteam?.id} />
      <div className="space-y-2">
        {showFlag && <MentorGaps seasonId={season.id} min={season.minMentorsPerShift} startDate={season.startDate} endDate={season.endDate} />}
        <MemberGaps
          seasonId={season.id}
          min={season.minMentorsPerShift}
          startDate={season.startDate}
          endDate={season.endDate}
          core={subteam ? core.filter((t) => t.id === subteam.id) : core}
        />
        <DaysWithoutLead viewer={viewer} season={season} onlySubteam={subteam?.id} />
      </div>
      {showFlag && (
        <ChipRow label="Filter by mentors" className="-my-2">
          <LinkChip href={href(days[0], { needs: !needsMentors })} selected={needsMentors} icon="supervisor_account" data-testid="needs-mentors">
            Needs mentors
          </LinkChip>
        </ChipRow>
      )}
      <ChipRow label="Filter by subteam" className="-my-2">
        <LinkChip href={href(days[0], { subteam: null })} selected={!subteam}>
          All subteams
        </LinkChip>
        {subteams.map((t) => (
          <LinkChip key={t.id} href={href(days[0], { subteam: t.id })} selected={subteam?.id === t.id}>
            {t.name}
          </LinkChip>
        ))}
      </ChipRow>
      <nav className="flex items-center justify-between gap-1" aria-label="Week">
        <IconLink href={href(addDays(days[0], -7))} icon="chevron_left" label="Previous week" />
        <span className="text-title-m text-on-surface" data-testid="week-label">
          {days[0].toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" })} –{" "}
          {days[6].toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" })}
        </span>
        <IconLink href={href(addDays(days[0], 7))} icon="chevron_right" label="Next week" />
      </nav>
      <ol className="space-y-5">
        {days.map((d) => {
          const list = work.filter((s) => iso(s.localDate) === iso(d));
          if (list.length === 0) return null;
          return (
            <li key={iso(d)} data-date={iso(d)} className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-title-s text-on-surface-variant">
                  {d.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "short", day: "numeric" })}
                </h2>
                <Link
                  href={`/coverage/day?date=${iso(d)}${subteam ? `&subteam=${subteam.id}` : ""}`}
                  className="touch-target focus-ring relative rounded-shape-xs text-label-l text-primary underline-offset-2 hover:underline"
                  data-testid="day-link"
                >
                  Everyone this day
                  <span className="sr-only">, {shortDate(iso(d))}</span>
                </Link>
              </div>
              <ul className="space-y-2">
                {list.map((s) => {
                  const c = coverage.get(s.id)!;
                  const part = subteam ? c.bySubteam[subteam.id] ?? { mentors: 0, members: 0 } : null;
                  const cancelled = s.status === "CANCELLED";
                  const offer = c.shortOfMentors ? offerFor?.(s) : null;
                  return (
                    <li
                      key={s.id}
                      data-testid="coverage-shift-card"
                      data-shift-id={s.id}
                      className={cn(
                        "overflow-hidden rounded-shape-md border",
                        showFlag && !cancelled && c.shortOfMentors ? "border-error" : "border-outline-variant",
                      )}
                    >
                      <Link
                        href={`/coverage/shift/${s.id}`}
                        data-testid="coverage-shift"
                        className={cn("state-layer focus-ring block space-y-2 p-4", cancelled && "text-on-surface-variant")}
                      >
                        <span className="flex items-start justify-between gap-3">
                          <span className={cn("min-w-0 space-y-0.5", cancelled && "line-through")}>
                            <span className="block text-title-s text-on-surface">
                              <time data-numeric>
                                {formatTime(s.startLocal)}–{formatTime(s.endLocal)}
                              </time>{" "}
                              · {s.name}
                            </span>
                            <span className="block text-body-m text-on-surface-variant" data-testid="counts" data-numeric>
                              {part ? `${subteam!.name}: ${part.mentors} mentors, ${part.members} members · ` : ""}
                              {c.mentors} mentors · {c.members} members · {c.total} at HQ
                            </span>
                          </span>
                          <span className="flex shrink-0 items-center gap-1">
                            {cancelled && (
                              <span className="rounded-shape-sm bg-error-container px-2 py-0.5 text-label-l text-on-error-container">
                                Cancelled
                              </span>
                            )}
                            <Icon name="chevron_right" className="text-on-surface-variant" />
                          </span>
                        </span>
                        {!cancelled && (
                          <span className="flex flex-wrap items-center gap-1.5">
                            {showFlag && <MentorFlag mentors={c.mentors} min={season.minMentorsPerShift} />}
                            {(subteam ? core.filter((t) => t.id === subteam.id) : core).map((t) => (
                              <TargetCount key={t.id} name={t.name} members={c.bySubteam[t.id]?.members ?? 0} targets={t.targets} />
                            ))}
                          </span>
                        )}
                      </Link>
                      {offer && <ShiftSignUp {...offer} className="px-4 pb-4" />}
                    </li>
                  );
                })}
              </ul>
            </li>
          );
        })}
      </ol>
      {work.length === 0 &&
        (needsMentors ? (
          <EmptyState icon="check_circle" title="No shifts short of mentors this week">
            Use the arrows to look at another week.
          </EmptyState>
        ) : (
          <EmptyState icon="event_busy" title="No shifts this week">
            Use the arrows to look at another week.
          </EmptyState>
        ))}
    </section>
  );
}

/** How many weeks each gap list shows before "Show all". */
const FIRST_WEEKS = 4;

/**
 * A gap list grouped by week, soonest first: each week a heading that opens that week on
 * Coverage, with its count, then its rows. The first few weeks show; the rest of the season
 * sits behind "Show all".
 */
function ByWeek<T>({
  groups,
  weekHref,
  count,
  children,
  testId,
}: {
  groups: WeekGroup<T>[];
  weekHref: (monday: string) => string;
  count: (n: number) => string;
  children: (items: T[], monday: string) => React.ReactNode;
  testId: string;
}) {
  const week = (g: WeekGroup<T>) => (
    <li key={g.monday} data-testid={testId} data-week={g.monday} className="space-y-1">
      <Link
        href={weekHref(g.monday)}
        className="focus-ring flex items-baseline justify-between gap-2 rounded-shape-xs text-title-s text-primary underline-offset-2 hover:underline"
        data-testid="gap-week-link"
      >
        {weekLabel(g.monday)}
        <span className="shrink-0 text-label-l text-on-surface-variant" data-numeric>
          {count(g.items.length)}
        </span>
      </Link>
      {children(g.items, g.monday)}
    </li>
  );
  const first = groups.slice(0, FIRST_WEEKS);
  const rest = groups.slice(FIRST_WEEKS);
  return (
    <div className="space-y-3">
      <ul className="space-y-3">{first.map(week)}</ul>
      {rest.length > 0 && (
        <details className="group/all space-y-3" data-testid="gap-show-all">
          <summary className="focus-ring w-fit cursor-pointer list-none rounded-shape-full [&::-webkit-details-marker]:hidden">
            <span className={buttonVariants({ variant: "text" })}>
              <span className="group-open/all:hidden">
                Show all ({rest.length} more {rest.length === 1 ? "week" : "weeks"})
              </span>
              <span className="hidden group-open/all:inline">Show fewer</span>
              <Icon name="keyboard_arrow_down" size={18} className="transition-transform group-open/all:rotate-180" />
            </span>
          </summary>
          <ul className="space-y-3">{rest.map(week)}</ul>
        </details>
      )}
    </div>
  );
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Mentor gaps (moved here from Planner's Short shifts): every upcoming shift short of mentors, by week. */
async function MentorGaps({ seasonId, min, startDate, endDate }: { seasonId: string; min: number; startDate: Date; endDate: Date }) {
  const { shifts, coverage } = await loadSeasonCoverage(seasonId, iso(startDate), iso(endDate), min);
  const short = shifts.filter((s) => !hasStarted(s.startsAt) && coverage.get(s.id)?.shortOfMentors);
  return (
    <Disclosure
      data-testid="mentor-gaps"
      id="mentor-gaps"
      icon="supervisor_account"
      className={short.length ? "border-error" : undefined}
      summary={
        <>
          Mentor gaps: <span data-testid="mentor-gap-count">{short.length}</span> upcoming {short.length === 1 ? "shift" : "shifts"}{" "}
          with fewer than {min} mentors
        </>
      }
      supporting={short.length ? `Next: ${shortDate(iso(short[0].localDate))}` : undefined}
    >
      {short.length === 0 ? (
        <p className="text-body-m text-on-surface-variant">Every upcoming shift has at least {min} mentors.</p>
      ) : (
        <ByWeek
          groups={byWeek(short, (s) => iso(s.localDate))}
          // The week on Coverage, showing only its shifts short of mentors.
          weekHref={(monday) => `/coverage?week=${monday}&needs=mentors`}
          count={(n) => plural(n, "shift")}
          testId="mentor-gap-week"
        >
          {(list, monday) => (
            <ul className="-mx-2">
              {list.map((s) => (
                <li key={s.id}>
                  <Link
                    href={`/coverage/shift/${s.id}`}
                    className="state-layer focus-ring flex min-h-10 items-center justify-between gap-3 rounded-shape-xs px-2 py-1"
                  >
                    <span className="text-body-m text-on-surface">
                      {dayList([iso(s.localDate)], monday)}, <span data-numeric>{formatTime(s.startLocal)}</span> · {s.name}
                    </span>
                    <MentorFlag mentors={coverage.get(s.id)!.mentors} min={min} compact />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </ByWeek>
      )}
    </Disclosure>
  );
}

/**
 * Days without the lead or assistant lead (moved here from My subteam): for each subteam the
 * viewer may open on My subteam, upcoming meeting days where neither its member lead nor its
 * assistant lead is signed up. One collapsed row per subteam, its days by week; each week
 * opens that week on Coverage for the subteam.
 */
async function DaysWithoutLead({
  viewer,
  season,
  onlySubteam,
}: {
  viewer: Viewer;
  season: { id: string; startDate: Date; endDate: Date; timeZone: string; minMentorsPerShift: number };
  /** Coverage filtered to one subteam: only its row. */
  onlySubteam?: string;
}) {
  const subteams = (
    await prisma.subteam.findMany({ where: { seasonId: season.id, archivedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } })
  ).filter((s) => canViewSubteam(viewer, s.id) && (!onlySubteam || s.id === onlySubteam));
  if (subteams.length === 0) return null;
  const memberships = await prisma.subteamMembership.findMany({
    where: { subteamId: { in: subteams.map((s) => s.id) } },
    select: { subteamId: true, personId: true, isPrimary: true, role: true, person: { select: { kind: true, active: true, pending: true } } },
  });
  const { ruleShifts, ruleSignups } = await loadSeasonCoverage(season.id, iso(season.startDate), iso(season.endDate), season.minMentorsPerShift);
  const today = zonedDate(new Date(), season.timeZone);
  const rows = subteams.map((s) => {
    const members = memberships
      .filter((m) => m.subteamId === s.id)
      .map((m) => ({ personId: m.personId, kind: m.person.kind, active: m.person.active && !m.person.pending, isPrimary: m.isPrimary, role: m.role }));
    const hasLead = members.some((m) => m.active && (m.role === "LEAD" || m.role === "ASSISTANT_LEAD"));
    return { ...s, hasLead, days: hasLead ? [...daysWithoutLead(members, ruleShifts, ruleSignups, today)].sort() : [] };
  });
  return (
    <Disclosure
      data-testid="no-lead-days"
      icon="badge"
      summary="Days without the lead or assistant lead"
      supporting="Upcoming meeting days where neither is signed up for any shift."
    >
      <ul className="-mx-4 -my-2 divide-y divide-outline-variant">
        {rows.map((r) =>
          r.days.length === 0 ? (
            <li key={r.id} data-testid="no-lead-subteam" data-subteam={r.id} className="flex min-h-12 items-center px-4 py-2 text-body-m">
              <span>
                <span className="text-title-s text-on-surface">{r.name}:</span>{" "}
                <span className="text-on-surface-variant">{r.hasLead ? "the lead or assistant lead is on every day" : "no lead assigned"}</span>
              </span>
            </li>
          ) : (
            <li key={r.id} data-testid="no-lead-subteam" data-subteam={r.id}>
              <Disclosure variant="plain" summary={`${r.name}: ${plural(r.days.length, "day")}, next ${shortDate(r.days[0])}`}>
                <ByWeek
                  groups={byWeek(r.days, (d) => d)}
                  weekHref={(monday) => `/coverage?week=${monday}&subteam=${r.id}`}
                  count={(n) => plural(n, "day")}
                  testId="no-lead-week"
                >
                  {(days, monday) => <p className="text-body-m text-on-surface-variant">{dayList(days, monday)}</p>}
                </ByWeek>
              </Disclosure>
            </li>
          ),
        )}
      </ul>
    </Disclosure>
  );
}

/**
 * Member gaps: upcoming shifts where a core subteam has fewer members than its minimum, by
 * subteam, then by week. Everyone who can open Coverage sees it; no Slack message. Filtered to
 * a subteam, only that subteam's.
 */
async function MemberGaps({
  seasonId,
  min,
  startDate,
  endDate,
  core,
}: {
  seasonId: string;
  min: number;
  startDate: Date;
  endDate: Date;
  core: { id: string; name: string; targets: MemberTargets }[];
}) {
  if (core.length === 0) return null;
  const { shifts, coverage } = await loadSeasonCoverage(seasonId, iso(startDate), iso(endDate), min);
  const upcoming = shifts.filter((s) => s.status === "OPEN" && !hasStarted(s.startsAt));
  const bySubteam = core.map((t) => ({
    ...t,
    gaps: upcoming
      .map((s) => ({ s, members: coverage.get(s.id)?.bySubteam[t.id]?.members ?? 0 }))
      .filter((g) => g.members < t.targets.min),
  }));
  const total = bySubteam.reduce((n, t) => n + t.gaps.length, 0);
  return (
    <Disclosure
      data-testid="member-gaps"
      icon="groups"
      summary={
        <>
          Member gaps: <span data-testid="member-gap-count">{total}</span> below a subteam&apos;s minimum
        </>
      }
    >
      <ul className="-mx-4 -my-2 divide-y divide-outline-variant">
        {bySubteam.map((t) => (
          <li key={t.id} data-testid="member-gap-subteam" data-subteam={t.name}>
            {t.gaps.length === 0 ? (
              <p className="flex min-h-12 items-center px-4 py-2 text-body-m">
                <span>
                  <span className="text-title-s text-on-surface">{t.name}:</span>{" "}
                  <span className="text-on-surface-variant">every upcoming shift has {t.targets.min} members or more</span>
                </span>
              </p>
            ) : (
              <Disclosure
                variant="plain"
                summary={`${t.name}: ${plural(t.gaps.length, "shift")} under ${t.targets.min} members, next ${shortDate(iso(t.gaps[0].s.localDate))}`}
              >
                <ByWeek
                  groups={byWeek(t.gaps, (g) => iso(g.s.localDate))}
                  weekHref={(monday) => `/coverage?week=${monday}&subteam=${t.id}`}
                  count={(n) => plural(n, "shift")}
                  testId="member-gap-week"
                >
                  {(list, monday) => (
                    <ul className="-mx-2">
                      {list.map(({ s, members }) => (
                        <li key={s.id}>
                          <Link
                            href={`/coverage/shift/${s.id}`}
                            className="state-layer focus-ring flex min-h-10 items-center justify-between gap-3 rounded-shape-xs px-2 py-1"
                          >
                            <span className="text-body-m text-on-surface">
                              {dayList([iso(s.localDate)], monday)}, <span data-numeric>{formatTime(s.startLocal)}</span> · {s.name}
                            </span>
                            <span className="rounded-shape-sm bg-warning-container px-2 text-label-m text-on-warning-container" data-numeric>
                              {members}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </ByWeek>
              </Disclosure>
            )}
          </li>
        ))}
      </ul>
    </Disclosure>
  );
}
