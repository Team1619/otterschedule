-- Admins run the app itself: any kind of person, no access to people's data.
ALTER TABLE "Person" ADD COLUMN "isAdmin" BOOLEAN NOT NULL DEFAULT false;

-- One row, id 1: settings admins manage in the app.
CREATE TABLE "AppSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "plannersWebhook" TEXT,
    "remindersEnabled" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AppSettings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AppSettings_single_row" CHECK ("id" = 1)
);
