import Link from "next/link";
import { Icon, IconLink, LinkButton } from "@/components/m3";
import { WeekNav } from "@/components/week-nav";
import { dayLabel, dayMarkers, noShiftsText } from "@/lib/calendar/no-shifts";
import { addMonths, iso, mondayOf, monthGrid, weekDays } from "@/lib/calendar/weeks";
import { formatTime, hasStarted } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { cn } from "@/lib/utils";

const MEAL = { LUNCH: "Lunch", DINNER: "Dinner" } as const;

type Season = { id: string; startDate: Date; endDate: Date; timeZone: string };
export type ScheduleView = "week" | "month" | "season";

/** Week (where people sign up), Month and Season: the same schedule, from close up to far away. */
export function ScheduleSwitch({ view, date }: { view: ScheduleView; date: Date }) {
  const views = [
    { key: "week", label: "Week", href: `/schedule?week=${iso(mondayOf(date))}` },
    { key: "month", label: "Month", href: `/schedule?view=month&date=${iso(date)}` },
    { key: "season", label: "Season", href: `/schedule?view=season&date=${iso(date)}` },
  ];
  return (
    <div className="flex" role="group" aria-label="View" data-testid="schedule-views">
      {views.map((v, i) => (
        <Link
          key={v.key}
          href={v.href}
          aria-current={view === v.key ? "page" : undefined}
          className={cn(
            "state-layer focus-ring inline-flex h-10 min-w-20 flex-1 items-center justify-center gap-2 border border-outline px-3 text-label-l text-on-surface medium:flex-none",
            i === 0 ? "rounded-l-shape-full" : "-ml-px",
            i === views.length - 1 && "rounded-r-shape-full",
            view === v.key && "bg-secondary-container text-on-secondary-container",
          )}
        >
          {view === v.key && <Icon name="check" size={18} />}
          {v.label}
        </Link>
      ))}
    </div>
  );
}

async function load(season: Season, days: Date[]) {
  const range = { gte: days[0], lte: days.at(-1)! };
  const [shifts, special] = await Promise.all([
    prisma.shift.findMany({ where: { seasonId: season.id, localDate: range }, orderBy: [{ startsAt: "asc" }, { name: "asc" }] }),
    prisma.specialDate.findMany({
      where: { seasonId: season.id, type: { in: ["NO_MEETING", "FULL_DAY"] }, date: range },
      select: { date: true, type: true, label: true },
    }),
  ]);
  const byDay = new Map<string, typeof shifts>();
  for (const s of shifts) byDay.set(iso(s.localDate), [...(byDay.get(iso(s.localDate)) ?? []), s]);
  return { byDay, markers: dayMarkers(special) };
}

/**
 * The week's shifts to read, for someone with nothing to sign up under: an admin who is a
 * volunteer, or a person on no subteam yet. Shifts and special dates only, no coverage.
 */
export async function ReadOnlyWeek({ season, monday, today, canEdit }: { season: Season; monday: Date; today: string; canEdit: boolean }) {
  const days = weekDays(monday);
  const { byDay, markers } = await load(season, days);
  return (
    <div className="space-y-4">
      <div className="flex">
        <WeekNav monday={days[0]} season={season} basePath="/schedule" />
      </div>
      <ol className="space-y-5" data-testid="week">
        {days.map((d) => {
          const list = byDay.get(iso(d)) ?? [];
          const label = dayLabel(markers.get(iso(d)), list.length);
          return (
            <li key={iso(d)} data-date={iso(d)} className="space-y-2">
              <h2 className={cn("text-title-s", iso(d) === today ? "text-primary" : "text-on-surface-variant")}>
                {d.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "short", day: "numeric" })}
                {iso(d) === today ? " · Today" : ""}
                {label && <span data-testid="day-label"> · {label}</span>}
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
                      <span className="flex shrink-0 flex-wrap items-center gap-2">
                        {s.status === "CANCELLED" && (
                          <span className="rounded-shape-sm bg-error-container px-2 py-0.5 text-label-l text-on-error-container">Cancelled</span>
                        )}
                        {canEdit && !hasStarted(s.startsAt) && (
                          <LinkButton href={`/planner/shifts/${s.id}`} variant="text" icon="edit" data-testid="edit-shift">
                            Edit
                          </LinkButton>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** A month at a glance: each day's shifts as letters, filled where the viewer is signed up. */
export async function MonthView({ viewerId, season, date, today }: { viewerId: string; season: Season; date: Date; today: string }) {
  const days = monthGrid(date).flat();
  const [{ byDay }, own] = await Promise.all([
    load(season, days),
    prisma.signup.findMany({
      where: {
        personId: viewerId,
        status: { in: ["PLANNED", "ATTENDED"] },
        shift: { seasonId: season.id, status: "OPEN", localDate: { gte: days[0], lte: days.at(-1)! } },
      },
      select: { shift: { select: { localDate: true } } },
    }),
  ]);
  const mine = new Map<string, number>();
  for (const s of own) mine.set(iso(s.shift.localDate), (mine.get(iso(s.shift.localDate)) ?? 0) + 1);
  const href = (d: Date) => `/schedule?view=month&date=${iso(d)}`;
  return (
    <div data-testid="month" className="space-y-2">
      <nav className="flex items-center justify-between gap-1" aria-label="Month">
        <IconLink href={href(addMonths(date, -1))} icon="chevron_left" label="Previous month" />
        <h2 className="text-title-m text-on-surface" data-testid="month-title">
          {date.toLocaleDateString("en-US", { timeZone: "UTC", month: "long", year: "numeric" })}
        </h2>
        <IconLink href={href(addMonths(date, 1))} icon="chevron_right" label="Next month" />
      </nav>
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
          const signedUp = mine.get(iso(d)) ?? 0;
          const inMonth = d.getUTCMonth() === date.getUTCMonth();
          const isToday = iso(d) === today;
          return (
            <Link
              key={iso(d)}
              href={`/schedule?week=${iso(mondayOf(d))}`}
              data-date={iso(d)}
              data-mine={signedUp || undefined}
              className={cn(
                "state-layer focus-ring flex min-h-16 flex-col rounded-shape-sm p-1.5 text-left text-on-surface",
                signedUp ? "bg-secondary-container text-on-secondary-container" : work.length ? "bg-surface-container" : "bg-surface-container-lowest",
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
                className={cn("inline-grid size-6 place-items-center rounded-shape-full text-label-m", isToday && "bg-primary text-on-primary")}
                data-numeric
              >
                {d.getUTCDate()}
              </span>{" "}
              {work.length > 0 && (
                <span className={cn("mt-auto block text-label-m", !signedUp && "text-primary")} data-testid="work-count">
                  {work.map((s) => s.code).join(" ")}
                </span>
              )}
              <span className="sr-only">
                , {work.length} {work.length === 1 ? "shift" : "shifts"}
                {signedUp ? `, signed up for ${signedUp}` : ""}
                {isToday ? ", today" : ""}
              </span>
            </Link>
          );
        })}
      </div>
      <p className="text-body-s text-on-surface-variant">
        Letters are the day&apos;s shifts (M, A, E). Filled days are ones you are signed up for. Tap a day to open its week.
      </p>
    </div>
  );
}
