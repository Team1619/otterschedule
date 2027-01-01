-- Mentors burn out too: their own weekly maximum and long run, apart from the members'. 0 is off.
ALTER TABLE "Season" ADD COLUMN "mentorMaxShiftsPerWeek" INTEGER NOT NULL DEFAULT 7;
ALTER TABLE "Season" ADD COLUMN "mentorLongRunDays" INTEGER NOT NULL DEFAULT 6;
