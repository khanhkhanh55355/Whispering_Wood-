-- 1. TOTP 2FA columns for internal ERP accounts (ADMIN / STAFF)
ALTER TABLE "User"
  ADD COLUMN "totpSecretEnc" TEXT,
  ADD COLUMN "totpEnabledAt" TIMESTAMPTZ(6),
  ADD COLUMN "totpLastUsedStep" INTEGER;

-- 2. Hash any existing raw UUID guest live-chat session tokens to SHA-256 hex
UPDATE "SupportConversation"
SET "guestSessionToken" = encode(sha256(convert_to("guestSessionToken", 'UTF8')), 'hex')
WHERE "guestSessionToken" IS NOT NULL
  AND "guestSessionToken" ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

-- 3. Enable PostgreSQL Row-Level Security (default-deny for non-owner roles like Supabase anon/authenticated)
ALTER TABLE "public"."User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Address" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AuthToken" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."AuditLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Category" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Studio" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Product" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ProductTranslation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ProductVariant" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ProductMedia" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Tag" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ProductTag" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Combo" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ComboItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."InventoryLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Review" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."WishlistItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."BackInStockSubscription" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."CartItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Order" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."OrderItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."PaymentTransaction" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."UnmatchedPayment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."RefundRecord" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Voucher" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."PointTransaction" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."SupportConversation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."SupportMessage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."PolicyPage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."PolicyTranslation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Banner" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."StoreSetting" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."EmailDailyQuota" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."CloudinaryEvidence" ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE "public"."_prisma_migrations" ENABLE ROW LEVEL SECURITY';
  END IF;
END $$;
