ALTER TABLE "SupportConversation" ADD COLUMN "pendingMediaSignatures" JSONB NOT NULL DEFAULT '[]';
CREATE TABLE "EmailDailyQuota" ("day" TEXT PRIMARY KEY, "count" INTEGER NOT NULL DEFAULT 0);
CREATE INDEX "BackInStockSubscription_email_notifiedAt_idx" ON "BackInStockSubscription"("email", "notifiedAt");
