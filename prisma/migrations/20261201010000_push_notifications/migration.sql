-- CreateEnum
CREATE TYPE "PushTopic" AS ENUM ('JOIN_REQUEST', 'ROLE_REQUEST', 'MENTOR_SHORT', 'SUBTEAM_DROP');

-- AlterTable
ALTER TABLE "AppSettings" ADD COLUMN "vapidPrivateKey" TEXT,
ADD COLUMN "vapidPublicKey" TEXT;

-- AlterTable
ALTER TABLE "Person" ADD COLUMN "pushOff" "PushTopic"[] DEFAULT ARRAY[]::"PushTopic"[];

-- CreateTable
CREATE TABLE "PushSubscription" (
    "id" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSentAt" TIMESTAMP(3),

    CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");

-- CreateIndex
CREATE INDEX "PushSubscription_personId_idx" ON "PushSubscription"("personId");

-- AddForeignKey
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;
