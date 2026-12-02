import Link from "next/link";
import { Icon, IconLink, LinkButton } from "@/components/m3";
import { addDays, formatTime, hasStarted, zonedDate } from "@/lib/dates";
import { dayLabel, dayMarkers, noShiftsText } from "@/lib/calendar/no-shifts";
import { addMonths, iso, mondayOf, monthGrid, pickDate, weekDays } from "@/lib/calendar/weeks";
import { SeasonMap } from "@/components/season-map";
import { prisma } from "@/lib/db";
import { canSignUp, canViewCalendar, isPlanner } from "@/lib/permissions";
import { getActiveSeason } from "@/lib/season";
import { requireAllowed } from "@/lib/session";
import { cn } from "@/lib/utils";
import { NoSeason } from "@/components/no-season";

export const dynamic = "force-dynamic";

const MEAL = { LUNCH: "Lunch", DINNER: "Dinner" } as const;

type Search = Promise<{ view?: string; date?: string }>;

export default async function CalendarPage({ searchParams }: { searchParams: Search }) {
  const viewer = await requireAllowed(canViewCalendar);
  const planner = isPlanner(viewer);
  const signsUp = canSignUp(viewer);
  const season = await getActiveSeason();
  if (!season) return <NoSeason />;
  const sp = await searchParams;
  const view = sp.view === "month" ? "month" : "week";
  const today = zonedDate(new Date(), season.timeZone);
  const date = pickDate(sp.date, today, season);

  const days = view === "week" ? weekDays(date) : monthGrid(date).flat();
  // No coverage on the Calendar: shifts and special dates only.
  const shifts = await prisma.shift.findMany({
    where: { seasonId: season.id, localDate: { gte: days[0], lte: days.at(-1)! } },
    orderBy: [{ startsAt: "asc" }, { name: "asc" }],
  });
  const markers = dayMarkers(
    await prisma.specialDate.findMany({
      where: { seasonId: season.id, type: { in: ["NO_MEETING", "FULL_DAY"] }, date: { gte: days[0], lte: days.at(-1)! } },
      select: { date: true, type: true, label: true },
    }),
  );
  // The viewer's own signups this week, for "Change or drop" in place of "Sign up".
  const mine = new Set(
    signsUp && view === "week"
      ? (
          await prisma.signup.findMany({
            where: { personId: viewer.id, status: { in: ["PLANNED", "ATTENDED"] }, shiftId: { in: shifts.map((s) => s.id) } },
            select: { shiftId: true },
          })
        ).map((s) => s.shiftId)
      : [],
  );
  // Sign up opens at the shift's week, scrolled to the shift and marked there.
  const signUpHref = (s?: { id: string }) =>
    `/my-shifts?week=${iso(mondayOf(date))}${s ? `&shift=${s.id}#shift-${s.id}` : ""}`;
  const canTake = (s: (typeof shifts)[number]) => signsUp && s.status === "OPEN" && !hasStarted(s.startsAt);
  const byDay = new Map<string, typeof shifts>();
  for (const s of shifts) byDay.set(iso(s.localDate), [...(byDay.get(iso(s.localDate)) ?? []), s]);

  // Links inside the team calendar land back on it, below the season map.
  const href = (v: string, d: Date) => `/calendar?view=${v}&date=${iso(d)}#team-calendar`;
  const prev = view === "week" ? addDays(date, -7) : addMonths(date, -1);
  const next = view === "week" ? addDays(date, 7) : addMonths(date, 1);
  const title =
    view === "week"
      ? `Week of ${days[0].toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" })}`
      : date.toLocaleDateString("en-US", { timeZone: "UTC", month: "long", year: "numeric" });

  return (
    <section className="space-y-6">
      {/* A personal season map on top, the team calendar underneath. */}
      <SeasonMap viewerId={viewer.id} season={season} today={today} selectedMonday={view === "week" ? iso(mondayOf(date)) : null} />

      <div id="team-calendar" className="scroll-mt-20 space-y-4 border-t border-outline-variant pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-headline-s text-on-surface" data-testid="calendar-title">
            {title}
          </h1>
          <div className="inline-flex" role="group" aria-label="View">
            {(["week", "month"] as const).map((v, i) => (
              <Link
                key={v}
                href={href(v, date)}
                aria-current={view === v ? "page" : undefined}
                className={cn(
                  "state-layer focus-ring inline-flex h-10 min-w-20 items-center justify-center gap-2 border border-outline px-3 text-label-l text-on-surface",
                  i === 0 ? "rounded-l-shape-full" : "-ml-px rounded-r-shape-full",
                  view === v && "bg-secondary-container text-on-secondary-container",
                )}
              >
                {view === v && <Icon name="check" size={18} />}
                {v === "week" ? "Week" : "Month"}
              </Link>
            ))}
          </div>
        </div>
        <nav className="flex items-center justify-between gap-1" aria-label="Calendar navigation">
          <IconLink href={href(view, prev)} icon="chevron_left" label={view === "week" ? "Previous week" : "Previous month"} />
          <LinkButton href={`/calendar?view=${view}#team-calendar`} variant="text">
            Today
          </LinkButton>
          <IconLink href={href(view, next)} icon="chevron_right" label={view === "week" ? "Next week" : "Next month"} />
        </nav>
        {view === "week" && shifts.some(canTake) && (
          <LinkButton href={signUpHref()} variant="tonal" icon="event_available" data-testid="sign-up-week">
            Sign up for this week
          </LinkButton>
        )}

        {view === "week" ? (
          <ol className="space-y-5" data-testid="week">
            {days.map((d) => {
              const list = byDay.get(iso(d)) ?? [];
              return (
                <li key={iso(d)} data-date={iso(d)} className="space-y-2">
                  <h2 className={cn("text-title-s", iso(d) === today ? "text-primary" : "text-on-surface-variant")}>
                    {d.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "short", day: "numeric" })}
                    {iso(d) === today ? " · Today" : ""}
                    {dayLabel(markers.get(iso(d)), list.length) && (
                      <span data-testid="day-label"> · {dayLabel(markers.get(iso(d)), list.length)}</span>
                    )}
                  </h2>
                  {list.length === 0 ? (
                    <p className="text-body-m text-on-surface-variant" data-testid="no-shifts">
                      {noShiftsText(markers.get(iso(d)))}
                    </p>
                  ) : (
                    <ul className="divide-y divide-outline-variant overflow-hidden rounded-shape-md border border-outline-variant">
                      {list.map((s) => (
                        <li key={s.id} data-testid="shift" className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3">
                          <span className={cn("min-w-0", s.status === "CANCELLED" && "text-on-surface-variant line-through")}>
                            <time className="block text-title-s text-on-surface" data-numeric>
                              {formatTime(s.startLocal)}–{formatTime(s.endLocal)}
                            </time>
                            <span className="block text-body-m text-on-surface-variant">
                              {s.name}
                              {s.code ? ` · ${s.code}` : ""}
                              {s.meals.length ? ` · ${s.meals.map((m) => MEAL[m]).join(", ")}` : ""}
                            </span>
                          </span>
                          <span data-slot="flags" className="flex shrink-0 flex-wrap items-center gap-2">
                            {s.status === "CANCELLED" && (
                              <span className="rounded-shape-sm bg-error-container px-2 py-0.5 text-label-l text-on-error-container">
                                Cancelled
                              </span>
                            )}
                            {/* Planners keep Edit, as the secondary action next to Sign up. */}
                            {planner && !hasStarted(s.startsAt) && (
                              <LinkButton href={`/planner/shifts/${s.id}`} variant="text" icon="edit" data-testid="edit-shift">
                                Edit
                              </LinkButton>
                            )}
                            {canTake(s) &&
                              (mine.has(s.id) ? (
                                <LinkButton href={signUpHref(s)} variant="outlined" icon="edit" data-testid="change-shift">
                                  Change or drop
                                </LinkButton>
                              ) : (
                                <LinkButton href={signUpHref(s)} variant="tonal" icon="event_available" data-testid="sign-up-shift">
                                  Sign up
                                </LinkButton>
                              ))}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ol>
        ) : (
          <div data-testid="month" className="space-y-2">
            <div className="grid grid-cols-7 text-center text-label-m text-on-surface-variant">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                <div key={d} className="py-1">
                  {d}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {days.map((d) => {
                const work = (byDay.get(iso(d)) ?? []).filter((s) => s.status === "OPEN");
                const inMonth = d.getUTCMonth() === date.getUTCMonth();
                const isToday = iso(d) === today;
                return (
                  <Link
                    key={iso(d)}
                    href={href("week", d)}
                    data-date={iso(d)}
                    className={cn(
                      "state-layer focus-ring flex min-h-16 flex-col rounded-shape-sm p-1.5 text-left",
                      work.length ? "bg-surface-container" : "bg-surface-container-lowest",
                      !inMonth && "opacity-50",
                    )}
                  >
                    {/* The link's name is its own text with the words a sighted reader infers
                        from the grid added for screen readers: "Monday, February 1 E, 1 shift". */}
                    <span className="sr-only">
                      {d.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long" })},{" "}
                      {d.toLocaleDateString("en-US", { timeZone: "UTC", month: "long" })}{" "}
                    </span>
                    <span
                      className={cn(
                        "inline-grid size-6 place-items-center rounded-shape-full text-label-m text-on-surface",
                        isToday && "bg-primary text-on-primary",
                      )}
                      data-numeric
                    >
                      {d.getUTCDate()}
                    </span>{" "}
                    {work.length > 0 && (
                      <span className="mt-auto block text-label-m text-primary" data-testid="work-count">
                        {work.map((s) => s.code).join(" ")}
                      </span>
                    )}
                    <span className="sr-only">
                      , {work.length} {work.length === 1 ? "shift" : "shifts"}
                      {isToday ? ", today" : ""}
                    </span>
                  </Link>
                );
              })}
            </div>
            <p className="text-body-s text-on-surface-variant">
              Letters are the day&apos;s shifts (M, A, E). Tap a day to see its week.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
