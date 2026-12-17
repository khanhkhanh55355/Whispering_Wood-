-- AlterTable
ALTER TABLE "User" ADD COLUMN "deletionScheduledAt" TIMESTAMPTZ(6);

-- CreateIndex
CREATE INDEX "User_isDeleted_deletionScheduledAt_idx" ON "User"("isDeleted", "deletionScheduledAt");
