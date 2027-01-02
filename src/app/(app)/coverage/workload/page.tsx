import Link from "next/link";
import { CoverageViews } from "@/components/coverage-views";
import { ChipRow, Disclosure, EmptyState, Icon, LinkButton, LinkChip, ListItemLink } from "@/components/m3";
import { NoSeason } from "@/components/no-season";
import { PeoplePicker } from "@/components/people-picker";
import { PageHeader } from "@/components/page-header";
import { Avatar, photoUrl } from "@/components/avatar";
import { loadWorkloads, peopleInView } from "@/lib/coverage/workload";
import { parseDateOnly, zonedDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { withPronouns } from "@/lib/people/profile";
import { canViewWorkload, isPlanner, ownSubteamIds, seesEveryMember } from "@/lib/permissions";
import { weekOf } from "@/lib/rules/weekly";
import { aheadOf, limitsFor } from "@/lib/rules/workload";
import { limitsText, warningText } from "@/lib/coverage/workload-text";
import { getActiveSeason } from "@/lib/season";
import { requireAllowed } from "@/lib/session";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const MAX_ROWS = 40;

const short = (date: string) => parseDateOnly(date).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });

/**
 * Workload: a group of people against the season's weeks, heaviest first, so leads and mentors
 * can see who is doing too much. Starts with the viewer's own subteam; they can pick any set of
 * people whose season they may see (canSeeSeasonOf). Names and counts only.
 */
export default async function WorkloadPage({ searchParams }: { searchParams: Promise<{ subteam?: string; p?: string | string[]; weeks?: string; rows?: string }> }) {
  const viewer = await requireAllowed(canViewWorkload);
  const season = await getActiveSeason();
  if (!season) return <NoSeason />;
  const sp = await searchParams;
  const everyone = seesEveryMember(viewer);
  const own = ownSubteamIds(viewer);
  const [people, all] = await Promise.all([
    peopleInView(viewer, season.id),
    prisma.subteam.findMany({ where: { seasonId: season.id, archivedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const subteams = all.filter((s) => everyone || own.includes(s.id));

  // Who is shown: the people picked, else one subteam, else everyone the viewer may see.
  const picked = new Set([sp.p ?? []].flat());
  const custom = people.some((p) => picked.has(p.id));
  const fallback = subteams.find((s) => own.includes(s.id)) ?? null;
  const subteam = custom || (sp.subteam === "all" && everyone) ? null : (subteams.find((s) => s.id === sp.subteam) ?? fallback);
  const shown = people.filter((p) => (custom ? picked.has(p.id) : !subteam || p.memberships.some((m) => m.subteam.id === subteam.id)));

  const today = zonedDate(new Date(), season.timeZone);
  const loads = await loadWorkloads(season, shown);
  const allWeeks = [...new Set([...loads.values()].flatMap((w) => w.weeks.map((x) => x.week)))];
  const started = allWeeks.some((w) => w < weekOf(today));
  const whole = !started || sp.weeks === "all";
  const weeks = allWeeks.filter((w) => whole || w >= weekOf(today));
  const rows = shown
    .map((person) => {
      const load = loads.get(person.id)!;
      const cells = load.weeks.filter((w) => weeks.includes(w.week));
      return { person, cells, total: cells.reduce((n, w) => n + w.shifts, 0), warning: warningText(aheadOf(load, today), limitsFor(person.kind, season).max) };
    })
    .sort((a, b) => b.total - a.total || a.person.displayName.localeCompare(b.person.displayName));
  const limits = limitsText(season, isPlanner(viewer));
  const flagged = rows.filter((r) => r.warning);

  // Heaviest first, so a big team starts with the people who matter here.
  const visible = sp.rows === "all" || rows.length <= MAX_ROWS + 10 ? rows : rows.slice(0, MAX_ROWS);

  const query = (o: { whole?: boolean; rows?: boolean } = {}) => {
    const q = new URLSearchParams();
    if (custom) for (const r of shown) q.append("p", r.id);
    else q.set("subteam", subteam?.id ?? "all");
    if (o.whole ?? sp.weeks === "all") q.set("weeks", "all");
    if (o.rows) q.set("rows", "all");
    return `/coverage/workload?${q}`;
  };
  const weeksParam = sp.weeks === "all" ? "&weeks=all" : "";

  return (
    <section className="space-y-4">
      <PageHeader title="Coverage">Who has a heavy season. Tap a name to see all their shifts.</PageHeader>
      <CoverageViews viewer={viewer} view="workload" subteam={subteam?.id} />
      <ChipRow label="People" className="-mt-2">
        {custom && (
          <LinkChip href={query()} selected>
            Picked people ({shown.length})
          </LinkChip>
        )}
        {everyone && (
          <LinkChip href={`/coverage/workload?subteam=all${weeksParam}`} selected={!custom && !subteam}>
            Everyone
          </LinkChip>
        )}
        {subteams.map((t) => (
          <LinkChip key={t.id} href={`/coverage/workload?subteam=${t.id}${weeksParam}`} selected={subteam?.id === t.id}>
            {t.name}
          </LinkChip>
        ))}
      </ChipRow>

      <Disclosure summary="Choose people" supporting="Compare any set of people, by name or subteam." icon="person_add" data-testid="choose-people">
        <form className="space-y-4">
          {sp.weeks === "all" && <input type="hidden" name="weeks" value="all" />}
          <PeoplePicker
            // Starts over when other people are shown.
            key={custom ? shown.map((p) => p.id).join() : "none"}
            name="p"
            people={people.map((p) => ({ id: p.id, name: p.displayName, subteams: p.memberships.map((m) => m.subteam.name) }))}
            picked={custom ? shown.map((p) => p.id) : []}
            submitLabel="Show these people"
          />
        </form>
      </Disclosure>

      {rows.length === 0 ? (
        <EmptyState icon="groups" title="Nobody to show">
          Nobody on this subteam signs up for shifts.
        </EmptyState>
      ) : (
        <>
          {!limits ? null : flagged.length === 0 ? (
            <p className="flex items-center gap-2 rounded-shape-md bg-surface-container-low px-4 py-3 text-body-m text-on-surface-variant" data-testid="workload-clear">
              <Icon name="check_circle" size={20} className="shrink-0 text-success" />
              Nobody here is signed up for too much from this week on ({limits}).
            </p>
          ) : (
            <Disclosure
              summary={`Worth a check-in (${flagged.length})`}
              supporting={`From this week on: ${limits}.`}
              icon="warning"
              open={flagged.length <= 5}
              data-testid="workload-flagged"
            >
              <ul className="-mx-4 -my-4 divide-y divide-outline-variant">
                {flagged.map((r) => (
                  <ListItemLink
                    key={r.person.id}
                    href={`/coverage/person/${r.person.id}`}
                    leading={<Avatar name={r.person.displayName} src={photoUrl(r.person.id, r.person.photo?.hash)} />}
                    headline={withPronouns(r.person.displayName, r.person.pronouns)}
                    supporting={r.warning}
                  />
                ))}
              </ul>
            </Disclosure>
          )}

          <div className="space-y-2">
            <div className="flex min-h-12 flex-wrap items-center justify-between gap-2">
              <h2 className="text-title-m text-on-surface">Shifts per week</h2>
              {started && (
                <LinkChip href={query({ whole: !whole })} selected={whole}>
                  Whole season
                </LinkChip>
              )}
            </div>
            {/* `relative` keeps the hidden labels in this box; outside it they widen the page on a phone. */}
            <div
              className="focus-ring relative overflow-x-auto rounded-shape-md border border-outline-variant"
              role="region"
              aria-label="Shifts per week, by person"
              tabIndex={0}
            >
              <table className="w-full border-collapse text-center text-body-m text-on-surface" data-testid="workload-table" data-numeric>
                <thead>
                  <tr className="text-label-m text-on-surface-variant">
                    <th scope="col" className="sticky left-0 z-10 w-36 min-w-36 bg-surface px-4 py-2 text-left font-medium medium:w-56">
                      Name
                    </th>
                    <th scope="col" className="px-2 py-2 font-medium">
                      Total
                    </th>
                    {weeks.map((w) => (
                      <th key={w} scope="col" className="min-w-11 px-1 py-2 font-medium">
                        <span className="sr-only">Week of </span>
                        <span className="block">{short(w).split(" ")[0]}</span> <span className="block">{short(w).split(" ")[1]}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visible.map(({ person, cells, total }) => (
                    <tr key={person.id} className="border-t border-outline-variant" data-testid="workload-row" data-person={person.id}>
                      <th scope="row" className="sticky left-0 z-10 bg-surface p-0 text-left font-normal">
                        <Link
                          href={`/coverage/person/${person.id}`}
                          className="focus-ring flex min-h-12 items-center rounded-shape-xs px-4 py-1 text-title-s text-primary underline-offset-2 hover:underline"
                        >
                          {person.displayName}
                        </Link>
                      </th>
                      <td className="px-2 text-title-s">{total}</td>
                      {cells.map((w) => (
                        <td key={w.week} className="p-0.5">
                          <span
                            data-over={w.over ? "true" : undefined}
                            className={cn(
                              "grid h-10 place-items-center rounded-shape-xs",
                              w.over
                                ? "border-2 border-warning bg-warning-container text-title-s text-on-warning-container"
                                : w.shifts >= season.minShiftsPerWeek
                                  ? "bg-secondary-container text-on-secondary-container"
                                  : "text-on-surface-variant",
                            )}
                          >
                            {w.shifts}
                            {w.over && <span className="sr-only">, over the maximum</span>}
                          </span>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {visible.length < rows.length && (
              <LinkButton href={query({ rows: true })} variant="text" scroll={false}>
                Show all {rows.length} people
              </LinkButton>
            )}
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-body-s text-on-surface-variant">
              <li className="flex items-center gap-1.5">
                <span className="size-3 rounded-[3px] bg-secondary-container" /> {season.minShiftsPerWeek} or more shifts
              </li>
              <li className="flex items-center gap-1.5">
                <span className="size-3 rounded-[3px] border-2 border-warning bg-warning-container" /> Over the weekly maximum
              </li>
            </ul>
          </div>
        </>
      )}
    </section>
  );
}
