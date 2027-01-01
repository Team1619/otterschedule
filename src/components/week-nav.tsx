import { IconLink, WeekPicker } from "@/components/m3";
import { iso } from "@/lib/calendar/weeks";
import { addDays, zonedDate } from "@/lib/dates";

const short = (d: Date) => d.toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });

/** Previous week, the week shown (opens the week picker) and next week, within the season. */
export function WeekNav({
  monday,
  season,
  basePath,
  marked = [],
}: {
  monday: Date;
  season: { startDate: Date; endDate: Date; timeZone: string };
  basePath: string;
  /** Days marked in the picker: the ones signed up for. */
  marked?: string[];
}) {
  const href = (d: Date) => `${basePath}?week=${iso(d)}`;
  const inSeason = (d: Date) => d <= season.endDate && addDays(d, 6) >= season.startDate;
  const prev = addDays(monday, -7);
  const next = addDays(monday, 7);
  return (
    <nav className="flex flex-1 items-center justify-between gap-1" aria-label="Week">
      {inSeason(prev) ? <IconLink href={href(prev)} icon="chevron_left" label="Previous week" /> : <span className="size-10" />}
      <WeekPicker
        label={`${short(monday)} – ${short(addDays(monday, 6))}`}
        week={iso(monday)}
        bounds={{ min: iso(season.startDate), max: iso(season.endDate) }}
        today={zonedDate(new Date(), season.timeZone)}
        marked={marked}
        hrefPrefix={`${basePath}?week=`}
      />
      {inSeason(next) ? <IconLink href={href(next)} icon="chevron_right" label="Next week" /> : <span className="size-10" />}
    </nav>
  );
}
