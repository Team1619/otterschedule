import { Banner } from "@/components/m3";
import { NoSeason } from "@/components/no-season";
import { PageHeader } from "@/components/page-header";
import { PersonWeek } from "@/components/person-week";
import { RepeatNotices } from "@/components/repeat-notices";
import { MonthView, ReadOnlyWeek, ScheduleSwitch, type ScheduleView } from "@/components/schedule-views";
import { SeasonMap } from "@/components/season-map";
import { iso, mondayOf, pickDate } from "@/lib/calendar/weeks";
import { zonedDate } from "@/lib/dates";
import { canSignUp, canViewCalendar, isPlanner } from "@/lib/permissions";
import { getActiveSeason } from "@/lib/season";
import { requireAllowed } from "@/lib/session";
import { loadWeekPerson } from "@/lib/signups/load-person";

export const dynamic = "force-dynamic";

const INTRO: Record<ScheduleView, string> = {
  week: "Sign up for each shift you will come to, week by week. Each signup is a commitment.",
  month: "The team's shifts, month by month.",
  season: "The whole season at a glance.",
};

/**
 * Schedule: the team's shifts and one's own signups in one place. Week is where people sign up,
 * change and drop; Month and Season are ways to find a week. Someone who never signs up (an admin
 * who is a volunteer) sees the same shifts without the controls. No coverage here.
 */
export default async function SchedulePage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; week?: string; date?: string; added?: string; run?: string; undone?: string; dropped?: string; shift?: string }>;
}) {
  const viewer = await requireAllowed(canViewCalendar);
  const season = await getActiveSeason();
  if (!season) return <NoSeason />;
  const sp = await searchParams;
  const view: ScheduleView = sp.view === "month" || sp.view === "season" ? sp.view : "week";
  const today = zonedDate(new Date(), season.timeZone);
  // `date` also picks the week, for links made when this was the Calendar.
  const date = pickDate(sp.week ?? sp.date, today, season);
  const monday = mondayOf(date);
  const signsUp = canSignUp(viewer);
  const person = view === "week" && signsUp ? await loadWeekPerson(viewer.id, season.id) : null;

  return (
    <section className="space-y-4">
      <PageHeader title="Schedule">{view === "week" && !signsUp ? "The team's shifts, week by week." : INTRO[view]}</PageHeader>
      <ScheduleSwitch view={view} date={date} />
      {view === "month" && <MonthView viewerId={viewer.id} season={season} date={date} today={today} />}
      {view === "season" && <SeasonMap viewerId={viewer.id} season={season} today={today} selectedMonday={iso(monday)} />}
      {view === "week" && person && <RepeatNotices personId={person.id} season={season} mode="self" params={sp} />}
      {view === "week" &&
        (person?.memberships.length ? (
          <PersonWeek person={person} season={season} week={monday} mode="self" basePath="/schedule" focusShiftId={sp.shift} canEditShifts={isPlanner(viewer)} />
        ) : (
          <>
            {signsUp && (
              <Banner title="You are not on a subteam yet">Ask a planner to add you to a subteam for this season, then you can sign up.</Banner>
            )}
            <ReadOnlyWeek season={season} monday={monday} today={today} canEdit={isPlanner(viewer)} />
          </>
        ))}
    </section>
  );
}
