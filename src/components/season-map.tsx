import Link from "next/link";
import { dayMarkers } from "@/lib/calendar/no-shifts";
import { seasonMap, type MapDay, type MapDayKind, type Zone } from "@/lib/calendar/season-map";
import { iso } from "@/lib/calendar/weeks";
import { prisma } from "@/lib/db";
import { parseDateOnly } from "@/lib/dates";
import { cn } from "@/lib/utils";

const ZONES: Zone[] = ["M", "A", "E"];
const ZONE_NAME = { M: "morning", A: "afternoon", E: "evening" } as const;

const NAVY = "bg-blue-950 dark:bg-blue-300";
const STRIPES = {
  backgroundImage: "repeating-linear-gradient(135deg, var(--border) 0 2px, transparent 2px 5px)",
} as const;

const DAY_CLASS: Record<MapDayKind, string> = {
  OUTSIDE: "border-dashed border-border/70",
  MEETING: "border-border bg-background",
  FULL_DAY: "border-blue-300 bg-blue-200 dark:border-blue-800 dark:bg-blue-900/60",
  NO_MEETING: "border-border bg-muted/40",
  COMPETITION: "border-orange-300 bg-orange-100 dark:border-orange-800 dark:bg-orange-950/60",
};

const KIND_NAME: Record<MapDayKind, string> = {
  OUTSIDE: "outside the season",
  MEETING: "meeting day",
  FULL_DAY: "full day",
  NO_MEETING: "no meeting",
  COMPETITION: "competition",
};

const short = (date: string) => parseDateOnly(date).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });

function Day({ day, column }: { day: MapDay; column: number }) {
  const held = ZONES.filter((z) => day.zones[z]);
  return (
    <span
      data-testid="map-day"
      data-day={day.date}
      data-kind={day.kind}
      data-today={day.today ? "true" : undefined}
      title={`${short(day.date)}: ${KIND_NAME[day.kind]}${held.length ? `, signed up ${held.map((z) => ZONE_NAME[z]).join(", ")}` : ""}`}
      style={{ gridRow: 1, gridColumn: column, ...(day.kind === "NO_MEETING" ? STRIPES : {}) }}
      className={cn(
        "flex h-8 flex-col gap-px overflow-hidden rounded-sm border p-px",
        DAY_CLASS[day.kind],
        day.today && "ring-2 ring-foreground ring-offset-1 ring-offset-background",
      )}
    >
      {ZONES.map((z) => (
        <span
          key={z}
          data-testid="map-zone"
          data-zone={z}
          data-filled={day.zones[z] ? "true" : undefined}
          className={cn("flex-1 rounded-[1px]", day.zones[z] && NAVY)}
        />
      ))}
    </span>
  );
}

/**
 * The personal season map: the whole season at a
 * glance, filled only where the viewer is signed up. No coverage of any kind. Tapping a week
 * opens it in the week view below.
 */
export async function SeasonMap({
  viewerId,
  season,
  today,
  selectedMonday,
}: {
  viewerId: string;
  season: { id: string; startDate: Date; endDate: Date; kickoff: Date; signupDeadline: Date; timeZone: string };
  today: string;
  selectedMonday: string | null;
}) {
  const [shifts, specialDates, mine] = await Promise.all([
    // Open shifts only: a day whose shifts are all cancelled has no meeting.
    prisma.shift.findMany({ where: { seasonId: season.id, type: "WORK_SHIFT", status: "OPEN" }, select: { localDate: true } }),
    prisma.specialDate.findMany({
      where: { seasonId: season.id, type: { in: ["NO_MEETING", "FULL_DAY"] } },
      select: { date: true, type: true, label: true },
    }),
    // The viewer's own signups only.
    prisma.signup.findMany({
      where: {
        personId: viewerId,
        status: { in: ["PLANNED", "ATTENDED"] },
        shift: { seasonId: season.id, type: "WORK_SHIFT", status: "OPEN" },
      },
      select: { shift: { select: { localDate: true, code: true, startLocal: true } } },
    }),
  ]);
  const weeks = seasonMap({
    season,
    shiftDates: new Set(shifts.map((s) => iso(s.localDate))),
    markers: dayMarkers(specialDates),
    mine: mine.map((s) => ({ localDate: iso(s.shift.localDate), code: s.shift.code, startLocal: s.shift.startLocal })),
    today,
  });
  const year = season.endDate.getUTCFullYear();
  const deadline = season.signupDeadline.toLocaleDateString("en-US", { timeZone: season.timeZone, month: "short", day: "numeric" });
  const cols = "grid grid-cols-[2.75rem_repeat(7,minmax(0,1fr))] gap-x-1";

  return (
    <div className="space-y-2" data-testid="season-map">
      <div>
        <h2 className="font-semibold">My season</h2>
        <p className="text-sm text-muted-foreground" data-testid="map-subtitle">
          {short(iso(season.startDate))} – {short(iso(season.endDate))}, {year} · Signup deadline {deadline}
        </p>
      </div>

      <div className="space-y-1">
        <div className={cn(cols, "text-center text-[10px] text-muted-foreground")} aria-hidden>
          <span />
          {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
            <span key={i}>{d}</span>
          ))}
        </div>
        <ol className="space-y-1">
          {weeks.map((w) => {
            const count = w.days.reduce((n, d) => n + ZONES.filter((z) => d.zones[z]).length, 0);
            // The link's name carries what the colors show: my shifts, competitions and labels.
            const extras = [...new Set([...w.bands.map((b) => b.label), ...w.notes.map((n) => n.label)])];
            return (
              <li key={w.monday}>
                <Link
                  href={`/calendar?view=week&date=${w.monday}#team-calendar`}
                  data-testid="map-week"
                  data-week={w.monday}
                  aria-current={selectedMonday === w.monday ? "true" : undefined}
                  aria-label={`Week of ${short(w.monday)}: ${count} ${count === 1 ? "shift" : "shifts"}${extras.map((x) => `, ${x}`).join("")}`}
                  className={cn(cols, "gap-y-0.5 rounded-sm py-0.5 hover:bg-muted", selectedMonday === w.monday && "bg-muted")}
                >
                  <span style={{ gridRow: 1, gridColumn: 1 }} className="self-center text-[10px] leading-none text-muted-foreground">
                    {short(w.monday)}
                  </span>
                  {w.days.map((d, i) => (
                    <Day key={d.date} day={d} column={i + 2} />
                  ))}
                  {w.bands.map((b) => (
                    <span
                      key={`${b.label}-${b.from}`}
                      data-testid="map-band"
                      style={{ gridRow: 1, gridColumn: `${b.from + 1} / ${b.to + 2}` }}
                      className="pointer-events-none z-10 h-3 self-center truncate rounded-sm bg-orange-500 px-1 text-center text-[9px] font-medium leading-3 text-white dark:bg-orange-600"
                    >
                      {b.showLabel ? b.label : null}
                    </span>
                  ))}
                  {w.notes.map((n) => (
                    <span
                      key={n.label}
                      data-testid="map-note"
                      style={{ gridRow: 2, gridColumn: `${n.column + 1} / -1` }}
                      className="text-[10px] font-medium leading-3"
                    >
                      ▲ {n.label}
                    </span>
                  ))}
                </Link>
              </li>
            );
          })}
        </ol>
      </div>

      <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground" data-testid="map-legend">
        <li className="flex items-center gap-1">
          <span className={cn("size-3 rounded-sm", NAVY)} /> Signed up
        </li>
        <li className="flex items-center gap-1">
          <span className={cn("size-3 rounded-sm border", DAY_CLASS.MEETING)} /> Meeting day
        </li>
        <li className="flex items-center gap-1">
          <span className={cn("size-3 rounded-sm border", DAY_CLASS.FULL_DAY)} /> Full day
        </li>
        <li className="flex items-center gap-1">
          <span className={cn("size-3 rounded-sm border", DAY_CLASS.NO_MEETING)} style={STRIPES} /> No meeting
        </li>
        <li className="flex items-center gap-1">
          <span className="size-3 rounded-sm bg-orange-500 dark:bg-orange-600" /> Competition
        </li>
        <li className="flex items-center gap-1">
          <span className={cn("size-3 rounded-sm border", DAY_CLASS.OUTSIDE)} /> Outside the season
        </li>
        <li className="flex items-center gap-1">
          <span className="size-3 rounded-sm ring-2 ring-foreground" /> Today
        </li>
      </ul>
      <p className="text-xs text-muted-foreground">Each day: morning, afternoon and evening, top to bottom. Tap a week to see it below.</p>
    </div>
  );
}
