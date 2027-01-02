import Link from "next/link";
import { CoverageViews } from "@/components/coverage-views";
import { ChipRow, Disclosure, EmptyState, Icon, IconLink, LinkChip } from "@/components/m3";
import { MentorFlag } from "@/components/mentor-flag";
import { NoSeason } from "@/components/no-season";
import { PageHeader } from "@/components/page-header";
import { iso, mondayOf, pickDate } from "@/lib/calendar/weeks";
import { shortDate, weekLabel } from "@/lib/coverage/by-week";
import { gapsByWeek, loadHandoffs, shiftLabel } from "@/lib/coverage/handoffs";
import { addDays, formatTime, zonedDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { canSeeMentorFlag, canSeeSeasonOf, canViewWorkload, ownSubteamIds, seesEveryMember } from "@/lib/permissions";
import { overlapMinutes } from "@/lib/rules/handoffs";
import { getActiveSeason } from "@/lib/season";
import { requireAllowed } from "@/lib/session";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

/**
 * Handoffs: one subteam's members and mentors against the week's shifts, with how many stay on from each
 * shift to the next, so leads and mentors see where the work would pass to an all-new group.
 * Names and shifts only, as on the shifts' own pages: never reasons, notes or who dropped.
 */
export default async function HandoffsPage({ searchParams }: { searchParams: Promise<{ week?: string; subteam?: string }> }) {
  const viewer = await requireAllowed(canViewWorkload);
  const season = await getActiveSeason();
  if (!season) return <NoSeason />;
  const sp = await searchParams;
  const own = ownSubteamIds(viewer);
  const subteams = (
    await prisma.subteam.findMany({ where: { seasonId: season.id, archivedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } })
  ).filter((s) => seesEveryMember(viewer) || own.includes(s.id));
  const subteam = subteams.find((s) => s.id === sp.subteam) ?? subteams.find((s) => own.includes(s.id)) ?? subteams[0];
  const monday = mondayOf(pickDate(sp.week, zonedDate(new Date(), season.timeZone), season));
  const [from, to] = [iso(monday), iso(addDays(monday, 6))];
  const href = (o: { week?: string; subteam?: string }) => `/coverage/handoffs?week=${o.week ?? from}&subteam=${o.subteam ?? subteam?.id ?? ""}`;
  if (!subteam) return <EmptyState icon="groups" title="No subteams yet" />;

  const { shifts, handoffs, on, people, coverage } = await loadHandoffs(season, subteam.id);
  const into = new Map(handoffs.map((h) => [h.to.id, h]));
  const inWeek = shifts.filter((s) => s.status === "OPEN" && s.localDate >= from && s.localDate <= to);
  // The shift the week's first group takes over from, so the handoff into the week shows too.
  const first = inWeek.map((s) => into.get(s.id)).find(Boolean);
  const lead = first && first.from.localDate < from ? first.from : null;
  const columns = [...(lead ? [lead] : []), ...inWeek];
  const everyone = [...new Set(columns.flatMap((s) => [...(on.get(s.id) ?? [])]))]
    .map((id) => people.get(id)!)
    // Members first, then mentors.
    .sort((a, b) => Number(a.kind === "MENTOR") - Number(b.kind === "MENTOR") || a.displayName.localeCompare(b.displayName));
  const gaps = inWeek.flatMap((s) => (into.get(s.id)?.state === "GAP" ? [into.get(s.id)!] : []));
  const otherWeeks = gapsByWeek(handoffs).filter((g) => g.monday !== from);
  const names = (ids: string[]) =>
    ids
      .map((id) => people.get(id)!)
      .map((p) => (p.kind === "MENTOR" ? `${p.displayName} (mentor)` : p.displayName))
      .sort()
      .join(", ");

  return (
    <section className="space-y-4">
      <PageHeader title="Coverage">Who carries {subteam.name}&apos;s work from one shift to the next.</PageHeader>
      <CoverageViews viewer={viewer} view="handoffs" date={from} subteam={subteam.id} />
      <ChipRow label="Subteam" className="-my-2">
        {subteams.map((t) => (
          <LinkChip key={t.id} href={href({ subteam: t.id })} selected={t.id === subteam.id}>
            {t.name}
          </LinkChip>
        ))}
      </ChipRow>
      <nav className="flex items-center justify-between gap-1" aria-label="Week">
        <IconLink href={href({ week: iso(addDays(monday, -7)) })} icon="chevron_left" label="Previous week" />
        <h2 className="text-title-m text-on-surface" data-testid="handoff-week">
          {weekLabel(from)}
        </h2>
        <IconLink href={href({ week: iso(addDays(monday, 7)) })} icon="chevron_right" label="Next week" />
      </nav>

      {everyone.length === 0 ? (
        <EmptyState icon="event_busy" title="Nobody signed up this week">
          Nobody on {subteam.name} is on a shift this week.
        </EmptyState>
      ) : (
        <>
          {gaps.length === 0 ? (
            <p className="flex items-center gap-2 rounded-shape-md bg-surface-container-low px-4 py-3 text-body-m text-on-surface-variant" data-testid="handoffs-clear">
              <Icon name="check_circle" size={20} className="shrink-0 text-success" />
              Every group this week stays on or meets the next one.
            </p>
          ) : (
            <ul className="space-y-2" data-testid="handoff-gaps">
              {gaps.map((h) => (
                <li key={h.to.id} className="flex items-start gap-3 rounded-shape-md bg-warning-container px-4 py-3 text-body-m text-on-warning-container">
                  <Icon name="warning" size={20} className="mt-0.5 shrink-0" />
                  <span className="min-w-0 space-y-0.5">
                    <span className="block text-title-s">
                      Nobody carries over: {shiftLabel(h.from)} → {shiftLabel(h.to)}
                    </span>
                    <span className="block">Leaving: {names(h.leaving)}</span>
                    <span className="block">Coming in: {names(h.arriving)}</span>
                    <span className="block">One of them on both shifts would fix it.</span>
                  </span>
                </li>
              ))}
            </ul>
          )}

          {/* `relative` keeps the hidden labels in this box; outside it they widen the page on a phone. */}
          <div
            className="focus-ring relative overflow-x-auto rounded-shape-md border border-outline-variant"
            role="region"
            aria-label={`${subteam.name} people by shift`}
            tabIndex={0}
          >
            <table className="w-full border-collapse text-center text-body-m text-on-surface" data-testid="handoff-table">
              <thead>
                <tr className="align-bottom text-label-m text-on-surface-variant">
                  <th scope="col" className="sticky left-0 z-10 w-36 min-w-36 bg-surface px-4 py-2 text-left font-medium medium:w-56">
                    Name
                  </th>
                  {columns.map((s) => (
                    <th key={s.id} scope="col" className={cn("min-w-16 px-1 py-2 font-medium", s === lead && "bg-surface-container")}>
                      <Link
                        href={`/coverage/shift/${s.id}`}
                        className="focus-ring block rounded-shape-xs text-primary underline-offset-2 hover:underline"
                        aria-label={`${shortDate(s.localDate)}, ${s.name}, ${formatTime(s.startLocal)}`}
                      >
                        <span className="block">{shortDate(s.localDate).split(", ")[0]}</span>
                        <span className="block">{shortDate(s.localDate).split(", ")[1]}</span>
                        <span className="block text-on-surface-variant" data-numeric>
                          {formatTime(s.startLocal).replace(":00", "")}
                        </span>
                      </Link>
                      {canSeeMentorFlag(viewer) && <MentorFlag mentors={coverage.get(s.id)?.mentors ?? 0} min={season.minMentorsPerShift} compact />}
                    </th>
                  ))}
                </tr>
                <tr className="border-t border-outline-variant bg-surface-container-low" data-testid="handoff-row">
                  <th scope="row" className="sticky left-0 z-10 bg-surface-container-low px-4 py-2 text-left text-label-l text-on-surface">
                    Carry over
                  </th>
                  {columns.map((s) => {
                    const h = s === lead ? undefined : into.get(s.id);
                    return (
                      <td key={s.id} className="p-0.5 text-label-m" data-shift-id={s.id} data-state={h?.state}>
                        {!h ? (
                          <span className="text-on-surface-variant">
                            <span aria-hidden>–</span>
                            <span className="sr-only">{on.has(s.id) ? "First shift shown" : "Nobody on this shift"}</span>
                          </span>
                        ) : (
                          <span
                            className={cn(
                              "grid min-h-10 place-items-center rounded-shape-xs px-1",
                              h.state === "GAP" && "border-2 border-warning bg-warning-container text-on-warning-container",
                              h.state === "MEETS" && "border border-outline text-on-surface",
                              h.state === "STAYS" && "bg-secondary-container text-on-secondary-container",
                            )}
                          >
                            {h.state === "STAYS" ? `${h.staying.length} ${h.staying.length === 1 ? "stays" : "stay"}` : h.state === "MEETS" ? `Meet ${overlapMinutes(h.from, h.to)} min` : "Nobody"}
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {everyone.map((p) => (
                  <tr key={p.id} className="border-t border-outline-variant" data-testid="handoff-person">
                    <th scope="row" className="sticky left-0 z-10 bg-surface px-4 py-1 text-left font-normal">
                      {canSeeSeasonOf(viewer, { id: p.id, kind: p.kind, subteamIds: p.subteamIds }) ? (
                        <Link href={`/coverage/person/${p.id}`} className="focus-ring flex min-h-10 items-center rounded-shape-xs text-title-s text-primary underline-offset-2 hover:underline">
                          {p.displayName}
                        </Link>
                      ) : (
                        <span className="flex min-h-10 items-center text-title-s">{p.displayName}</span>
                      )}
                      {p.kind === "MENTOR" && <span className="-mt-2 block pb-1 text-body-s text-on-surface-variant">Mentor</span>}
                    </th>
                    {columns.map((s) => {
                      const here = !!on.get(s.id)?.has(p.id);
                      const stayed = here && s !== lead && !!into.get(s.id)?.staying.includes(p.id);
                      return (
                        <td key={s.id} className={cn("relative p-0.5", s === lead && "bg-surface-container")}>
                          {/* Someone on both shifts reads as one bar across them. */}
                          {stayed && <span aria-hidden className="absolute top-1/2 left-0 h-9 w-1/2 -translate-x-1/2 -translate-y-1/2 bg-primary-container" />}
                          {here && (
                            <span className="relative grid h-9 place-items-center rounded-shape-xs bg-primary-container text-on-primary-container">
                              <Icon name="check" size={18} />
                              <span className="sr-only">{stayed ? "On this shift and the one before" : "On this shift"}</span>
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-body-s text-on-surface-variant">
            Carry over: members and mentors also on {subteam.name}&apos;s shift before. “Meet” means nobody is on both, but the shifts overlap, so
            the groups see each other.{lead ? " The first column is the last shift before this week." : ""}
          </p>
        </>
      )}

      {otherWeeks.length > 0 && (
        <Disclosure
          summary={`Other weeks where nobody carries over (${otherWeeks.length})`}
          supporting="From today to the end of the season."
          icon="calendar_month"
          data-testid="handoff-other-weeks"
        >
          <ul className="flex flex-wrap gap-2">
            {otherWeeks.map((g) => (
              <li key={g.monday}>
                <LinkChip href={href({ week: g.monday })}>
                  {weekLabel(g.monday)} ({g.items.length})
                </LinkChip>
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
    </section>
  );
}
