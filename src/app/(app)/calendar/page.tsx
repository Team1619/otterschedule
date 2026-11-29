import Link from "next/link";
import { addDays, formatTime, hasStarted, zonedDate } from "@/lib/dates";
import { dayLabel, dayMarkers, noShiftsText } from "@/lib/calendar/no-shifts";
import { addMonths, iso, mondayOf, monthGrid, pickDate, weekDays } from "@/lib/calendar/weeks";
import { SeasonMap } from "@/components/season-map";
import { prisma } from "@/lib/db";
import { canSignUp, isPlanner } from "@/lib/permissions";
import { getActiveSeason } from "@/lib/season";
import { requireAllowed } from "@/lib/session";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const MEAL = { LUNCH: "Lunch", DINNER: "Dinner" } as const;

type Search = Promise<{ view?: string; date?: string }>;

export default async function CalendarPage({ searchParams }: { searchParams: Search }) {
  const viewer = await requireAllowed(canSignUp);
  const planner = isPlanner(viewer);
  const season = await getActiveSeason();
  if (!season) return <p>No active season yet.</p>;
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
    <section className="space-y-4">
      {/* A personal season map on top, the team calendar underneath. */}
      <SeasonMap viewerId={viewer.id} season={season} today={today} selectedMonday={view === "week" ? iso(mondayOf(date)) : null} />

      <div id="team-calendar" className="flex scroll-mt-28 flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
        <h1 className="text-2xl font-semibold" data-testid="calendar-title">
          {title}
        </h1>
        <div className="flex rounded-md border border-border text-sm" role="group" aria-label="View">
          {(["week", "month"] as const).map((v) => (
            <Link
              key={v}
              href={href(v, date)}
              aria-current={view === v ? "page" : undefined}
              className={cn("min-h-10 px-3 py-2", view === v && "bg-muted font-medium")}
            >
              {v === "week" ? "Week" : "Month"}
            </Link>
          ))}
        </div>
      </div>
      <nav className="flex justify-between text-sm" aria-label="Calendar navigation">
        <Link href={href(view, prev)} className="min-h-10 rounded-md px-3 py-2 hover:bg-muted">
          ← Previous
        </Link>
        <Link href={`/calendar?view=${view}#team-calendar`} className="min-h-10 rounded-md px-3 py-2 hover:bg-muted">
          Today
        </Link>
        <Link href={href(view, next)} className="min-h-10 rounded-md px-3 py-2 hover:bg-muted">
          Next →
        </Link>
      </nav>

      {view === "week" ? (
        <ol className="space-y-3" data-testid="week">
          {days.map((d) => {
            const list = byDay.get(iso(d)) ?? [];
            return (
              <li key={iso(d)} data-date={iso(d)}>
                <h2 className="mb-1 text-sm font-medium text-muted-foreground">
                  {d.toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "short", day: "numeric" })}
                  {dayLabel(markers.get(iso(d)), list.length) && (
                    <span data-testid="day-label"> · {dayLabel(markers.get(iso(d)), list.length)}</span>
                  )}
                </h2>
                {list.length === 0 ? (
                  <p className="text-sm text-muted-foreground" data-testid="no-shifts">
                    {noShiftsText(markers.get(iso(d)))}
                  </p>
                ) : (
                  <ul className="space-y-1">
                    {list.map((s) => (
                      <li
                        key={s.id}
                        data-testid="shift"
                        className={cn(
                          "flex items-start justify-between gap-2 rounded-md border px-3 py-2",
                          "border-border",
                          s.status === "CANCELLED" && "opacity-60",
                        )}
                      >
                        <span className={cn(s.status === "CANCELLED" && "line-through")}>
                          <span className="block font-medium">
                            {formatTime(s.startLocal)}–{formatTime(s.endLocal)}
                          </span>
                          <span className="block text-sm">
                            {s.name}
                            {s.code ? ` · ${s.code}` : ""}
                            {s.meals.length ? ` · ${s.meals.map((m) => MEAL[m]).join(", ")}` : ""}
                          </span>
                        </span>
                        <span data-slot="flags" className="flex shrink-0 flex-col items-end gap-1 text-sm">
                          {s.status === "CANCELLED" && <span className="font-medium text-danger">Cancelled</span>}
                          {planner && !hasStarted(s.startsAt) && (
                            <Link href={`/planner/shifts/${s.id}`} className="text-primary underline">
                              Edit
                            </Link>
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
      ) : (
        <div data-testid="month">
          <div className="grid grid-cols-7 text-center text-xs text-muted-foreground">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <div key={d} className="py-1">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-px overflow-hidden rounded-md border border-border bg-border">
            {days.map((d) => {
              const list = (byDay.get(iso(d)) ?? []).filter((s) => s.status === "OPEN");
              const work = list.filter((s) => s.type === "WORK_SHIFT");
              const inMonth = d.getUTCMonth() === date.getUTCMonth();
              return (
                <Link
                  key={iso(d)}
                  href={href("week", d)}
                  data-date={iso(d)}
                  className={cn("min-h-16 bg-background p-1 text-left hover:bg-muted", !inMonth && "opacity-40")}
                >
                  <span className="block text-xs">{d.getUTCDate()}</span>
                  {work.length > 0 && (
                    <span className="block text-xs font-medium" data-testid="work-count">
                      {work.map((s) => s.code).join(" ")}
                    </span>
                  )}
                  {list.length > work.length && <span className="block text-[10px] text-muted-foreground">+ leads</span>}
                </Link>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Letters are the day&apos;s shifts (M, A, E). Tap a day to see its week.
          </p>
        </div>
      )}
    </section>
  );
}
