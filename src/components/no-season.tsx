import { EmptyState } from "@/components/m3";

/** Shown wherever a page needs the active season and there is none yet. */
export function NoSeason() {
  return (
    <EmptyState icon="calendar_month" title="No active season yet">
      The season, its shifts and subteams appear here once a planner sets it up (with the season setup command; see
      the Configuration page in the wiki).
    </EmptyState>
  );
}
