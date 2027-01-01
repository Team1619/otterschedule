-- Team leads: members in a team-wide leadership role (captain, president, ...). They see what a
-- subteam's member lead sees, for everyone.
ALTER TABLE "Person" ADD COLUMN "isTeamLead" BOOLEAN NOT NULL DEFAULT false;

-- Days in a row with a shift that count as a long run, flagged on Workload.
ALTER TABLE "Season" ADD COLUMN "longRunDays" INTEGER NOT NULL DEFAULT 6;
