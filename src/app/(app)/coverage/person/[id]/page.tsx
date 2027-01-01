import { notFound } from "next/navigation";
import Link from "next/link";
import { Avatar, photoUrl } from "@/components/avatar";
import { BackLink } from "@/components/back-link";
import { Card, Disclosure, Icon, LinkButton } from "@/components/m3";
import { MentorFlag } from "@/components/mentor-flag";
import { NoSeason } from "@/components/no-season";
import { shortDate, weekLabel } from "@/lib/coverage/by-week";
import { loadCoverage } from "@/lib/coverage/load";
import { loadWorkloads, peopleInView } from "@/lib/coverage/workload";
import { longestRun, runText } from "@/lib/coverage/workload-text";
import { formatTime, isDateOnly, zonedDate } from "@/lib/dates";
import { canSeeMentorFlag, canViewCoverage, canViewWorkload, isPlanner, kindLabel } from "@/lib/permissions";
import { weekOf } from "@/lib/rules/weekly";
import { aheadOf, hoursText, limitsFor } from "@/lib/rules/workload";
import { getActiveSeason } from "@/lib/season";
import { requireAllowed } from "@/lib/session";

export const dynamic = "force-dynamic";

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/**
 * One person's whole season, week by week, for those who may see it (canSeeSeasonOf): is this
 * too much? Read-only. Never reasons, notes, emails or dropped shifts.
 */
export default async function PersonSeasonPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string }> }) {
  const viewer = await requireAllowed(canViewCoverage);
  const season = await getActiveSeason();
  if (!season) return <NoSeason />;
  const { id } = await params;
  const person = (await peopleInView(viewer, season.id)).find((p) => p.id === id);
  if (!person) notFound();
  const [loads, { coverage }] = await Promise.all([
    loadWorkloads(season, [person]),
    loadCoverage(season.id, season.startDate, season.endDate, season.minMentorsPerShift),
  ]);
  const load = loads.get(person.id)!;
  const today = zonedDate(new Date(), season.timeZone);
  const limits = limitsFor(person.kind, season);
  const ahead = aheadOf(load, today);
  const longest = longestRun(ahead.longRuns);
  const { from } = await searchParams;
  const back =
    from && isDateOnly(from)
      ? { href: `/coverage/day?date=${from}`, label: shortDate(from) }
      : canViewWorkload(viewer)
        ? { href: "/coverage/workload", label: "Workload" }
        : { href: "/coverage", label: "Coverage" };
  const earlier = load.weeks.filter((w) => w.week < weekOf(today));
  const upcoming = load.weeks.filter((w) => w.week >= weekOf(today));

  const week = (w: (typeof load.weeks)[number]) => (
    <li key={w.week} data-testid="season-week" data-week={w.week}>
      <Card variant="outlined" className="p-0">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-3">
          <h3 className="text-title-s text-on-surface">{weekLabel(w.week)}</h3>
          <span className="flex items-center gap-2 text-body-m text-on-surface-variant" data-numeric>
            {w.over && (
              <span className="inline-flex items-center gap-1 rounded-shape-sm bg-warning-container px-2 py-0.5 text-label-l text-on-warning-container" data-testid="week-over">
                <Icon name="warning" size={18} />
                Over {limits.max}
              </span>
            )}
            {w.shifts === 0 ? "No shifts" : `${plural(w.shifts, "shift")} · ${hoursText(w.hours)} hours`}
          </span>
        </div>
        {w.shifts > 0 && (
          <ul className="divide-y divide-outline-variant border-t border-outline-variant">
            {load.list
              .filter((s) => weekOf(s.localDate) === w.week)
              .map((s) => (
                <li key={s.id}>
                  <Link href={`/coverage/shift/${s.id}`} className="state-layer focus-ring flex min-h-12 items-center gap-3 px-4 py-2">
                    <span className="min-w-0 flex-1">
                      <span className="block text-body-l text-on-surface">
                        {shortDate(s.localDate)} · {s.name}
                      </span>
                      <span className="block text-body-m text-on-surface-variant" data-numeric>
                        {formatTime(s.startLocal)}–{formatTime(s.endLocal)} · {s.subteam}
                      </span>
                    </span>
                    {canSeeMentorFlag(viewer) && <MentorFlag mentors={coverage.get(s.id)?.mentors ?? 0} min={season.minMentorsPerShift} compact />}
                    <Icon name="chevron_right" className="shrink-0 text-on-surface-variant" />
                  </Link>
                </li>
              ))}
          </ul>
        )}
      </Card>
    </li>
  );

  return (
    <section className="space-y-6">
      <div className="space-y-1 pt-2">
        <BackLink href={back.href} label={back.label} />
        <div className="flex items-center gap-3">
          <Avatar name={person.displayName} src={photoUrl(person.id, person.photo?.hash)} />
          <h1 className="text-headline-s text-on-surface" data-testid="person-name">
            {person.displayName}
            {person.pronouns && <span className="text-title-m text-on-surface-variant"> ({person.pronouns})</span>}
          </h1>
        </div>
        <p className="text-body-m text-on-surface-variant">
          {[kindLabel(person.kind), person.memberships.map((m) => m.subteam.name).join(", ")].filter(Boolean).join(" · ")}
        </p>
      </div>

      <div className="space-y-3">
        <p className="text-title-m text-on-surface" data-testid="season-totals" data-numeric>
          {plural(load.shifts, "shift")} this season · {hoursText(load.hours)} hours · busiest week {load.busiest}
        </p>
        {(ahead.overWeeks.length > 0 || ahead.longRuns.length > 0) && (
          <ul className="space-y-2 rounded-shape-md bg-warning-container px-4 py-3 text-body-m text-on-warning-container" data-testid="season-warnings">
            {ahead.overWeeks.length > 0 && (
              <li className="flex items-start gap-2">
                <Icon name="warning" size={20} className="shrink-0" />
                {plural(ahead.overWeeks.length, "week")} over the maximum of {limits.max} shifts
              </li>
            )}
            {longest && (
              <li className="flex items-start gap-2">
                <Icon name="warning" size={20} className="shrink-0" />
                {ahead.longRuns.length === 1
                  ? runText(longest)
                  : `${ahead.longRuns.length} runs of ${limits.run} or more days in a row; the longest is ${runText(longest)}`}
              </li>
            )}
          </ul>
        )}
        {isPlanner(viewer) && (
          <LinkButton href={`/planner/people/${person.id}`} variant="tonal" icon="edit">
            Change their signups
          </LinkButton>
        )}
      </div>

      {earlier.length > 0 && (
        <Disclosure summary={`Earlier weeks (${earlier.length})`} data-testid="earlier-weeks">
          <ol className="space-y-3">{earlier.map(week)}</ol>
        </Disclosure>
      )}
      <ol className="space-y-3">{upcoming.map(week)}</ol>
    </section>
  );
}
