-- Admins can let people with a team email in without waiting for approval.
ALTER TABLE "AppSettings" ADD COLUMN "openJoining" BOOLEAN NOT NULL DEFAULT false;
