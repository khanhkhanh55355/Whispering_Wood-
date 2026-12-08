-- Ledger releases find all remaining reservations by immutable orderCode.
CREATE INDEX "InventoryLog_referenceId_variantId_idx" ON "InventoryLog"("referenceId", "variantId");
