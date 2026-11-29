-- Planners archive a subteam instead of deleting one that has history.
ALTER TABLE "Subteam" ADD COLUMN "archivedAt" TIMESTAMP(3);
