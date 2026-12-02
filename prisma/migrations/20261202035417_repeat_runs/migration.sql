-- AlterTable
ALTER TABLE "Signup" ADD COLUMN     "repeatRunId" TEXT;

-- CreateTable
CREATE TABLE "RepeatRun" (
    "id" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "seasonId" TEXT NOT NULL,
    "added" INTEGER NOT NULL,
    "undoneAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RepeatRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RepeatRun_personId_seasonId_createdAt_idx" ON "RepeatRun"("personId", "seasonId", "createdAt");

-- CreateIndex
CREATE INDEX "Signup_repeatRunId_idx" ON "Signup"("repeatRunId");

-- AddForeignKey
ALTER TABLE "Signup" ADD CONSTRAINT "Signup_repeatRunId_fkey" FOREIGN KEY ("repeatRunId") REFERENCES "RepeatRun"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RepeatRun" ADD CONSTRAINT "RepeatRun_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RepeatRun" ADD CONSTRAINT "RepeatRun_seasonId_fkey" FOREIGN KEY ("seasonId") REFERENCES "Season"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A run never adds a negative number of signups.
ALTER TABLE "RepeatRun" ADD CONSTRAINT "RepeatRun_added_check" CHECK ("added" >= 0);
