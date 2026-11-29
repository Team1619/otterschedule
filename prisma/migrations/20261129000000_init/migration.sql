-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "PersonKind" AS ENUM ('MEMBER', 'MENTOR', 'VOLUNTEER');

-- CreateEnum
CREATE TYPE "MembershipRole" AS ENUM ('NONE', 'LEAD', 'ASSISTANT_LEAD', 'LEAD_MENTOR');

-- CreateEnum
CREATE TYPE "SignupStatus" AS ENUM ('PLANNED', 'DROPPED', 'ATTENDED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "SignupReason" AS ENUM ('SICK', 'LATE', 'CONFLICT');

-- CreateEnum
CREATE TYPE "ShiftType" AS ENUM ('WORK_SHIFT', 'LEADS_MEETING');

-- CreateEnum
CREATE TYPE "ShiftStatus" AS ENUM ('OPEN', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ShiftCode" AS ENUM ('M', 'A', 'E');

-- CreateEnum
CREATE TYPE "Meal" AS ENUM ('LUNCH', 'DINNER');

-- CreateEnum
CREATE TYPE "SpecialDateType" AS ENUM ('NO_MEETING', 'FULL_DAY', 'EXCEPTION');

-- CreateTable
CREATE TABLE "Person" (
    "id" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "kind" "PersonKind" NOT NULL,
    "isPlanner" BOOLEAN NOT NULL DEFAULT false,
    "isMealCoordinator" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "calendarToken" TEXT,
    "calendarTokenAt" TIMESTAMP(3),
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Person_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QualificationGrant" (
    "id" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "qualification" TEXT NOT NULL,
    "grantedBy" TEXT,
    "seasonId" TEXT,
    "expiresAt" TIMESTAMP(3),
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "importedById" TEXT,

    CONSTRAINT "QualificationGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Season" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "timeZone" TEXT NOT NULL DEFAULT 'America/Denver',
    "kickoff" DATE NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "signupOpens" TIMESTAMP(3) NOT NULL,
    "signupDeadline" TIMESTAMP(3) NOT NULL,
    "minMentorsPerShift" INTEGER NOT NULL DEFAULT 2,
    "minShiftsPerWeek" INTEGER NOT NULL DEFAULT 3,
    "leadMinShiftsPerWeek" INTEGER NOT NULL DEFAULT 4,
    "maxShiftsPerWeek" INTEGER NOT NULL DEFAULT 7,
    "requireTueOrThu" BOOLEAN NOT NULL DEFAULT true,
    "minCalendarShiftsForWeeklyCheck" INTEGER NOT NULL DEFAULT 5,
    "lateDropWindowHours" INTEGER NOT NULL DEFAULT 24,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Season_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShiftTemplate" (
    "id" TEXT NOT NULL,
    "seasonId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "ShiftType" NOT NULL DEFAULT 'WORK_SHIFT',
    "weekdays" INTEGER[],
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "code" "ShiftCode",
    "meals" "Meal"[],

    CONSTRAINT "ShiftTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SpecialDate" (
    "id" TEXT NOT NULL,
    "seasonId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "type" "SpecialDateType" NOT NULL,
    "label" TEXT NOT NULL,
    "startTime" TEXT,
    "endTime" TEXT,
    "code" "ShiftCode",
    "meals" "Meal"[],
    "mealsServed" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "SpecialDate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Shift" (
    "id" TEXT NOT NULL,
    "seasonId" TEXT NOT NULL,
    "templateId" TEXT,
    "specialDateId" TEXT,
    "type" "ShiftType" NOT NULL DEFAULT 'WORK_SHIFT',
    "name" TEXT NOT NULL,
    "localDate" DATE NOT NULL,
    "startLocal" TEXT NOT NULL,
    "endLocal" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "code" "ShiftCode",
    "meals" "Meal"[],
    "status" "ShiftStatus" NOT NULL DEFAULT 'OPEN',
    "manualOverride" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Shift_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Subteam" (
    "id" TEXT NOT NULL,
    "seasonId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slackChannel" TEXT,
    "requiredSkills" TEXT[],
    "assistantLeadRequired" BOOLEAN NOT NULL DEFAULT false,
    "slackWebhookUrl" TEXT,
    "calendarToken" TEXT,
    "calendarTokenAt" TIMESTAMP(3),
    "memberMin" INTEGER,
    "memberGoal" INTEGER,
    "memberOptimal" INTEGER,
    "memberCap" INTEGER,

    CONSTRAINT "Subteam_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubteamMembership" (
    "id" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "subteamId" TEXT NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "role" "MembershipRole" NOT NULL DEFAULT 'NONE',

    CONSTRAINT "SubteamMembership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Signup" (
    "id" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "shiftId" TEXT NOT NULL,
    "subteamId" TEXT NOT NULL,
    "status" "SignupStatus" NOT NULL DEFAULT 'PLANNED',
    "reason" "SignupReason",
    "reasonNote" TEXT,
    "createdById" TEXT NOT NULL,
    "attendanceConfirmedById" TEXT,
    "attendanceConfirmedAt" TIMESTAMP(3),
    "droppedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Signup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SentReminder" (
    "key" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SentReminder_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "emailVerified" BOOLEAN NOT NULL DEFAULT false,
    "image" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session" (
    "id" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "token" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "userId" TEXT NOT NULL,

    CONSTRAINT "session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "account" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accessToken" TEXT,
    "refreshToken" TEXT,
    "idToken" TEXT,
    "accessTokenExpiresAt" TIMESTAMP(3),
    "refreshTokenExpiresAt" TIMESTAMP(3),
    "scope" TEXT,
    "password" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification" (
    "id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "verification_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Person_email_key" ON "Person"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Person_calendarToken_key" ON "Person"("calendarToken");

-- CreateIndex
CREATE UNIQUE INDEX "Person_userId_key" ON "Person"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "QualificationGrant_personId_qualification_seasonId_key" ON "QualificationGrant"("personId", "qualification", "seasonId");

-- CreateIndex
CREATE UNIQUE INDEX "Season_name_key" ON "Season"("name");

-- CreateIndex
CREATE UNIQUE INDEX "ShiftTemplate_seasonId_name_key" ON "ShiftTemplate"("seasonId", "name");

-- CreateIndex
CREATE INDEX "SpecialDate_seasonId_date_idx" ON "SpecialDate"("seasonId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "Shift_specialDateId_key" ON "Shift"("specialDateId");

-- CreateIndex
CREATE INDEX "Shift_seasonId_startsAt_idx" ON "Shift"("seasonId", "startsAt");

-- CreateIndex
CREATE UNIQUE INDEX "Shift_seasonId_templateId_localDate_key" ON "Shift"("seasonId", "templateId", "localDate");

-- CreateIndex
CREATE UNIQUE INDEX "Subteam_calendarToken_key" ON "Subteam"("calendarToken");

-- CreateIndex
CREATE UNIQUE INDEX "Subteam_seasonId_name_key" ON "Subteam"("seasonId", "name");

-- CreateIndex
CREATE INDEX "SubteamMembership_subteamId_idx" ON "SubteamMembership"("subteamId");

-- CreateIndex
CREATE UNIQUE INDEX "SubteamMembership_personId_subteamId_key" ON "SubteamMembership"("personId", "subteamId");

-- CreateIndex
CREATE INDEX "Signup_shiftId_idx" ON "Signup"("shiftId");

-- CreateIndex
CREATE UNIQUE INDEX "Signup_personId_shiftId_key" ON "Signup"("personId", "shiftId");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "user_email_key" ON "user"("email");

-- CreateIndex
CREATE UNIQUE INDEX "session_token_key" ON "session"("token");

-- CreateIndex
CREATE INDEX "session_userId_idx" ON "session"("userId");

-- CreateIndex
CREATE INDEX "account_userId_idx" ON "account"("userId");

-- CreateIndex
CREATE INDEX "verification_identifier_idx" ON "verification"("identifier");

-- AddForeignKey
ALTER TABLE "Person" ADD CONSTRAINT "Person_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualificationGrant" ADD CONSTRAINT "QualificationGrant_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualificationGrant" ADD CONSTRAINT "QualificationGrant_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QualificationGrant" ADD CONSTRAINT "QualificationGrant_importedById_fkey" FOREIGN KEY ("importedById") REFERENCES "Person"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShiftTemplate" ADD CONSTRAINT "ShiftTemplate_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SpecialDate" ADD CONSTRAINT "SpecialDate_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Shift" ADD CONSTRAINT "Shift_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Shift" ADD CONSTRAINT "Shift_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "ShiftTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Shift" ADD CONSTRAINT "Shift_specialDateId_fkey" FOREIGN KEY ("specialDateId") REFERENCES "SpecialDate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subteam" ADD CONSTRAINT "Subteam_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubteamMembership" ADD CONSTRAINT "SubteamMembership_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SubteamMembership" ADD CONSTRAINT "SubteamMembership_subteamId_fkey" FOREIGN KEY ("subteamId") REFERENCES "Subteam"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Signup" ADD CONSTRAINT "Signup_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Signup" ADD CONSTRAINT "Signup_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Signup" ADD CONSTRAINT "Signup_subteamId_fkey" FOREIGN KEY ("subteamId") REFERENCES "Subteam"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Signup" ADD CONSTRAINT "Signup_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "Person"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Signup" ADD CONSTRAINT "Signup_attendanceConfirmedById_fkey" FOREIGN KEY ("attendanceConfirmedById") REFERENCES "Person"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "Person"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session" ADD CONSTRAINT "session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account" ADD CONSTRAINT "account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Hand-written CHECK constraints (Prisma's schema language cannot express these).

-- Planners see everyone's drop reasons and emails, so only mentors may hold the planner flag.
ALTER TABLE "Person"
  ADD CONSTRAINT "Person_planner_must_be_mentor" CHECK (NOT "isPlanner" OR "kind" = 'MENTOR');

-- An exception always carries its shift details, and other special dates never do.
ALTER TABLE "SpecialDate"
  ADD CONSTRAINT "SpecialDate_exception_details" CHECK (
    ("type" = 'EXCEPTION') = ("startTime" IS NOT NULL AND "endTime" IS NOT NULL AND "code" IS NOT NULL)
  );

-- A subteam has all four member targets or none, and the four are in order. (Counting the set
-- values matters: a comparison with NULL is neither true nor false, and a CHECK only refuses false.)
ALTER TABLE "Subteam" ADD CONSTRAINT "Subteam_member_targets" CHECK (
  num_nonnulls("memberMin", "memberGoal", "memberOptimal", "memberCap") = 0
  OR (
    num_nonnulls("memberMin", "memberGoal", "memberOptimal", "memberCap") = 4
    AND 0 <= "memberMin" AND "memberMin" <= "memberGoal" AND "memberGoal" <= "memberOptimal" AND "memberOptimal" <= "memberCap"
  )
);
