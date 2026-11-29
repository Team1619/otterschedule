-- Self sign-up with approval, first-sign-in onboarding, and role requests.
ALTER TABLE "Person"
ADD COLUMN "pending" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "onboarded" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "requestedKind" "PersonKind";
-- Everyone already here has been using the app: no onboarding for them.
UPDATE "Person" SET "onboarded" = true;
-- A pending person holds no planner role until approved.
ALTER TABLE "Person" ADD CONSTRAINT "Person_pending_no_planner" CHECK (NOT ("pending" AND "isPlanner"));

ALTER TABLE "SubteamMembership" ADD COLUMN "requestedRole" "MembershipRole";
