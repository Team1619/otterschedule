import Link from "next/link";
import { Icon } from "@/components/m3";
import { dayMarkers } from "@/lib/calendar/no-shifts";
import { seasonMap, type MapDay, type MapDayKind, type Zone } from "@/lib/calendar/season-map";
import { iso } from "@/lib/calendar/weeks";
import { prisma } from "@/lib/db";
import { parseDateOnly } from "@/lib/dates";
import { cn } from "@/lib/utils";

const ZONES: Zone[] = ["M", "A", "E"];
const ZONE_NAME = { M: "morning", A: "afternoon", E: "evening" } as const;

// Signed up is the one solid fill. Competition days are outlined in tertiary, with the name in
// tertiary on the day's own surface, so the two never sit fill against fill: primary and
// tertiary share a tone in the generated scheme.
const SIGNED_UP = "bg-primary";
const STRIPES = {
  backgroundImage: "repeating-linear-gradient(135deg, var(--md-sys-color-outline-variant) 0 2px, transparent 2px 5px)",
} as const;

const DAY_CLASS: Record<MapDayKind, string> = {
  OUTSIDE: "border-dashed border-outline-variant",
  MEETING: "border-outline-variant bg-surface-container-lowest",
  FULL_DAY: "border-secondary bg-secondary-container",
  NO_MEETING: "border-outline-variant bg-surface-container-high",
  COMPETITION: "border-tertiary bg-surface-container-lowest",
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
        "flex h-8 flex-col gap-px overflow-hidden rounded-[4px] border p-px",
        DAY_CLASS[day.kind],
        day.today && "ring-2 ring-on-surface ring-offset-1 ring-offset-surface",
      )}
    >
      {ZONES.map((z) => (
        <span
          key={z}
          data-testid="map-zone"
          data-zone={z}
          data-filled={day.zones[z] ? "true" : undefined}
          className={cn("flex-1 rounded-[1px]", day.zones[z] && SIGNED_UP)}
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
    prisma.shift.findMany({ where: { seasonId: season.id, status: "OPEN" }, select: { localDate: true } }),
    prisma.specialDate.findMany({
      where: { seasonId: season.id, type: { in: ["NO_MEETING", "FULL_DAY"] } },
      select: { date: true, type: true, label: true },
    }),
    // The viewer's own signups only.
    prisma.signup.findMany({
      where: {
        personId: viewerId,
        status: { in: ["PLANNED", "ATTENDED"] },
        shift: { seasonId: season.id, status: "OPEN" },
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
        <h2 className="text-title-l text-on-surface">My season</h2>
        <p className="text-body-m text-on-surface-variant" data-testid="map-subtitle">
          {short(iso(season.startDate))} – {short(iso(season.endDate))}, {year} · Signup deadline {deadline}
        </p>
      </div>

      <div className="space-y-1">
        <div className={cn(cols, "text-center text-label-s text-on-surface-variant")} aria-hidden>
          <span />
          {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
            <span key={i}>{d}</span>
          ))}
        </div>
        <ol className="space-y-1">
          {weeks.map((w) => {
            const count = w.days.reduce((n, d) => n + ZONES.filter((z) => d.zones[z]).length, 0);
            // The link's name carries what the colors show: my shifts, competitions and labels, with
            // the visible words (date, then labels) in their visible order (WCAG 2.5.3).
            const extras = [...new Set([...w.bands.map((b) => b.label), ...w.notes.map((n) => n.label)])];
            return (
              <li key={w.monday}>
                <Link
                  href={`/calendar?view=week&date=${w.monday}#team-calendar`}
                  data-testid="map-week"
                  data-week={w.monday}
                  aria-current={selectedMonday === w.monday ? "true" : undefined}
                  aria-label={`Week of ${short(w.monday)}${extras.map((x) => `, ${x}`).join("")}: ${count} ${count === 1 ? "shift" : "shifts"}`}
                  className={cn(cols, "state-layer focus-ring gap-y-0.5 rounded-shape-xs py-0.5", selectedMonday === w.monday && "bg-secondary-container")}
                >
                  <span style={{ gridRow: 1, gridColumn: 1 }} className="self-center text-label-s leading-none text-on-surface-variant" data-numeric>
                    {short(w.monday)}
                  </span>{" "}
                  {/* The spaces between items keep the words apart in the link's text, as the
                      accessible name has them (a grid ignores whitespace-only text in layout). */}
                  {w.days.map((d, i) => (
                    <Day key={d.date} day={d} column={i + 2} />
                  ))}
                  {w.bands.map((b) => (
                    <span
                      key={`${b.label}-${b.from}`}
                      data-testid="map-band"
                      style={{ gridRow: 1, gridColumn: `${b.from + 1} / ${b.to + 2}` }}
                      className="pointer-events-none z-10 h-3.5 self-center truncate bg-surface-container-lowest px-1 text-center text-label-s leading-3.5 text-tertiary"
                    >
                      {b.showLabel ? b.label : null}
                    </span>
                  )).flatMap((el) => [el, " "])}
                  {w.notes.map((n) => (
                    <span
                      key={n.label}
                      data-testid="map-note"
                      style={{ gridRow: 2, gridColumn: `${n.column + 1} / -1` }}
                      className="flex items-center gap-0.5 text-label-s leading-3 text-on-surface"
                    >
                      <Icon name="arrow_drop_down" size={18} className="-my-1 -ml-1 rotate-180" />
                      {n.label}
                    </span>
                  ))}
                </Link>
              </li>
            );
          })}
        </ol>
      </div>

      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-body-s text-on-surface-variant" data-testid="map-legend">
        <li className="flex items-center gap-1">
          <span className={cn("size-3 rounded-[3px]", SIGNED_UP)} /> Signed up
        </li>
        <li className="flex items-center gap-1">
          <span className={cn("size-3 rounded-[3px] border", DAY_CLASS.MEETING)} /> Meeting day
        </li>
        <li className="flex items-center gap-1">
          <span className={cn("size-3 rounded-[3px] border", DAY_CLASS.FULL_DAY)} /> Full day
        </li>
        <li className="flex items-center gap-1">
          <span className={cn("size-3 rounded-[3px] border", DAY_CLASS.NO_MEETING)} style={STRIPES} /> No meeting
        </li>
        <li className="flex items-center gap-1">
          <span className={cn("size-3 rounded-[3px] border", DAY_CLASS.COMPETITION)} /> Competition
        </li>
        <li className="flex items-center gap-1">
          <span className={cn("size-3 rounded-[3px] border", DAY_CLASS.OUTSIDE)} /> Outside the season
        </li>
        <li className="flex items-center gap-1">
          <span className="size-3 rounded-[3px] ring-2 ring-on-surface" /> Today
        </li>
      </ul>
      <p className="text-body-s text-on-surface-variant">Each day: morning, afternoon and evening, top to bottom. Tap a week to see it below.</p>
    </div>
  );
}
