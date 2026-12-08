ALTER TABLE "StoreSetting" ADD COLUMN "maxOrderDiscountPercent" INTEGER;
ALTER TABLE "StoreSetting" ADD CONSTRAINT "StoreSetting_discount_cap_check" CHECK ("maxOrderDiscountPercent" BETWEEN 0 AND 99);
