ALTER TABLE "Order" ADD COLUMN "checkoutKey" TEXT, ADD COLUMN "checkoutHash" TEXT, ADD COLUMN "clientIpHash" TEXT, ADD COLUMN "checkoutWarnings" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
CREATE UNIQUE INDEX "Order_checkoutKey_key" ON "Order"("checkoutKey");
CREATE INDEX "Order_clientIpHash_status_expiresAt_idx" ON "Order"("clientIpHash", "status", "expiresAt");
CREATE INDEX "Order_customerEmail_status_expiresAt_idx" ON "Order"("customerEmail", "status", "expiresAt");
CREATE INDEX "Order_customerPhone_status_expiresAt_idx" ON "Order"("customerPhone", "status", "expiresAt");
