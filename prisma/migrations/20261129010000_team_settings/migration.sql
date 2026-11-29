-- Team settings, configurable weekday and reminder rules, and no more shift types.

-- The fixed Tuesday-or-Thursday rule becomes a list of weekdays (0 = Sunday ... 6 = Saturday).
ALTER TABLE "Season"
ADD COLUMN     "requiredWeekdays" INTEGER[] DEFAULT ARRAY[2, 4]::INTEGER[],
ADD COLUMN     "reminderTime" TEXT NOT NULL DEFAULT '18:00',
ADD COLUMN     "deadlineReminderDays" INTEGER NOT NULL DEFAULT 3,
ALTER COLUMN "timeZone" DROP DEFAULT;
UPDATE "Season" SET "requiredWeekdays" = ARRAY[]::INTEGER[] WHERE NOT "requireTueOrThu";
ALTER TABLE "Season" DROP COLUMN "requireTueOrThu";
ALTER TABLE "Season" ADD CONSTRAINT "Season_reminder_rules" CHECK (
  "reminderTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
  AND "deadlineReminderDays" >= 0
  AND "requiredWeekdays" <@ ARRAY[0, 1, 2, 3, 4, 5, 6]
);

-- Leads meetings left the app earlier; every shift is a work shift, so the type goes.
ALTER TABLE "Shift" DROP COLUMN "type";
ALTER TABLE "ShiftTemplate" DROP COLUMN "type";
DROP TYPE "ShiftType";

-- One row, id 1.
CREATE TABLE "TeamSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "teamNumber" INTEGER,
    "teamName" TEXT NOT NULL,
    "brandColor" TEXT NOT NULL DEFAULT '#6750A4',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TeamSettings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TeamSettings_single_row" CHECK ("id" = 1),
    CONSTRAINT "TeamSettings_values" CHECK (
      ("teamNumber" IS NULL OR "teamNumber" > 0)
      AND length(btrim("teamName")) > 0
      AND "brandColor" ~ '^#[0-9a-fA-F]{6}$'
    )
);
