-- Safely migrate any existing zh/ko data before narrowing enum Locale to ('vi', 'en')
UPDATE "User" SET "preferredLocale" = 'vi' WHERE "preferredLocale" IN ('zh', 'ko');
UPDATE "Order" SET "locale" = 'vi' WHERE "locale" IN ('zh', 'ko');
UPDATE "BackInStockSubscription" SET "locale" = 'vi' WHERE "locale" IN ('zh', 'ko');

DELETE FROM "ProductTranslation" WHERE "locale" IN ('zh', 'ko');
DELETE FROM "PolicyTranslation" WHERE "locale" IN ('zh', 'ko');
DELETE FROM "ShopPostTranslation" WHERE "locale" IN ('zh', 'ko');

-- Strip zh/ko keys from JSONB translations on Banner and StudioCertificate
UPDATE "Banner"
SET "translations" = NULLIF("translations" - 'zh' - 'ko', '{}'::jsonb)
WHERE "translations" IS NOT NULL AND ("translations" ? 'zh' OR "translations" ? 'ko');

UPDATE "StudioCertificate"
SET "translations" = NULLIF("translations" - 'zh' - 'ko', '{}'::jsonb)
WHERE "translations" IS NOT NULL AND ("translations" ? 'zh' OR "translations" ? 'ko');

-- Drop Tag.nameZh and Tag.nameKo
ALTER TABLE "Tag" DROP COLUMN IF EXISTS "nameZh", DROP COLUMN IF EXISTS "nameKo";

-- Narrow enum Locale to ('vi', 'en')
CREATE TYPE "Locale_new" AS ENUM ('vi', 'en');

ALTER TABLE "User" ALTER COLUMN "preferredLocale" DROP DEFAULT;
ALTER TABLE "BackInStockSubscription" ALTER COLUMN "locale" DROP DEFAULT;
ALTER TABLE "Order" ALTER COLUMN "locale" DROP DEFAULT;

ALTER TABLE "User" ALTER COLUMN "preferredLocale" TYPE "Locale_new" USING ("preferredLocale"::text::"Locale_new");
ALTER TABLE "ProductTranslation" ALTER COLUMN "locale" TYPE "Locale_new" USING ("locale"::text::"Locale_new");
ALTER TABLE "BackInStockSubscription" ALTER COLUMN "locale" TYPE "Locale_new" USING ("locale"::text::"Locale_new");
ALTER TABLE "Order" ALTER COLUMN "locale" TYPE "Locale_new" USING ("locale"::text::"Locale_new");
ALTER TABLE "PolicyTranslation" ALTER COLUMN "locale" TYPE "Locale_new" USING ("locale"::text::"Locale_new");
ALTER TABLE "ShopPostTranslation" ALTER COLUMN "locale" TYPE "Locale_new" USING ("locale"::text::"Locale_new");

ALTER TABLE "User" ALTER COLUMN "preferredLocale" SET DEFAULT 'vi';
ALTER TABLE "BackInStockSubscription" ALTER COLUMN "locale" SET DEFAULT 'vi';
ALTER TABLE "Order" ALTER COLUMN "locale" SET DEFAULT 'vi';

DROP TYPE "Locale";
ALTER TYPE "Locale_new" RENAME TO "Locale";
