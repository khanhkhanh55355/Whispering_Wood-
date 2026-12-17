-- CreateEnum
CREATE TYPE "CollectorBadge" AS ENUM ('LIMITED', 'OUT_OF_PRINT');

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "canonicalEmail" TEXT;

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "collectorBadge" "CollectorBadge",
ADD COLUMN     "collectorSortOrder" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "isCollectorHighlight" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "studioId" UUID;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "canonicalEmail" TEXT;

-- CreateTable
CREATE TABLE "Studio" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Studio_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Studio_slug_key" ON "Studio"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Studio_name_key" ON "Studio"("name");

-- CreateIndex
CREATE INDEX "Order_canonicalEmail_idx" ON "Order"("canonicalEmail");

-- CreateIndex
CREATE INDEX "Product_studioId_isPublished_idx" ON "Product"("studioId", "isPublished");

-- CreateIndex
CREATE INDEX "Product_isPublished_isCollectorHighlight_collectorSortOrder_idx" ON "Product"("isPublished", "isCollectorHighlight", "collectorSortOrder");

-- CreateIndex
CREATE INDEX "User_canonicalEmail_idx" ON "User"("canonicalEmail");

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Merge publisher names by trimmed, case-insensitive identity. ASCII slugs are
-- stable even for punctuation/non-Latin names; UUID suffixes prevent collisions.
CREATE UNIQUE INDEX "Studio_name_lower_key" ON "Studio"(LOWER(name));
CREATE UNIQUE INDEX "Studio_slug_lower_key" ON "Studio"(LOWER(slug));

WITH publishers AS (
    SELECT DISTINCT ON (LOWER(BTRIM("publisher")))
        BTRIM("publisher") AS name, gen_random_uuid() AS id
    FROM "Product"
    WHERE "publisher" IS NOT NULL AND BTRIM("publisher") <> ''
    ORDER BY LOWER(BTRIM("publisher")), BTRIM("publisher") COLLATE "C"
)
INSERT INTO "Studio" (id, slug, name, "updatedAt")
SELECT id,
    COALESCE(NULLIF(TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(name), '[^a-z0-9]+', '-', 'g')), ''), 'studio')
        || '-' || REPLACE(id::text, '-', ''),
    name, CURRENT_TIMESTAMP
FROM publishers;

UPDATE "Product" p SET "studioId" = s.id
FROM "Studio" s
WHERE LOWER(BTRIM(p.publisher)) = LOWER(s.name);

-- Keep the newest review, with UUID as deterministic tie-breaker.
WITH ranked AS (
    SELECT id, ROW_NUMBER() OVER (
        PARTITION BY "userId", "productId" ORDER BY "createdAt" DESC, id DESC
    ) AS position
    FROM "Review" WHERE "userId" IS NOT NULL
), removed AS (
    DELETE FROM "Review" WHERE id IN (SELECT id FROM ranked WHERE position > 1)
    RETURNING "productId"
)
UPDATE "Product" SET "updatedAt" = CURRENT_TIMESTAMP
WHERE id IN (SELECT "productId" FROM removed);

CREATE UNIQUE INDEX "Review_userId_productId_key" ON "Review"("userId", "productId") WHERE "userId" IS NOT NULL;

-- Recompute cached aggregates after deduplication, matching visible-review reads.
UPDATE "Product" p SET
    "ratingCount" = (SELECT COUNT(*) FROM "Review" r WHERE r."productId" = p.id AND r."isVisible"),
    "ratingAvg" = COALESCE((SELECT AVG(r.rating) FROM "Review" r WHERE r."productId" = p.id AND r."isVisible"), 0);

-- Same normalization as canonicalEmail(); original delivery addresses remain.
CREATE FUNCTION pg_temp.canonical_email(address TEXT) RETURNS TEXT
LANGUAGE SQL IMMUTABLE STRICT AS $$
    SELECT CASE WHEN split_part(LOWER(BTRIM(address)), '@', 2) IN ('gmail.com', 'googlemail.com')
        THEN REPLACE(split_part(split_part(LOWER(BTRIM(address)), '@', 1), '+', 1), '.', '') || '@gmail.com'
        ELSE LOWER(BTRIM(address)) END
$$;
UPDATE "User" SET "canonicalEmail" = pg_temp.canonical_email(email);
UPDATE "Order" SET "canonicalEmail" = pg_temp.canonical_email("customerEmail");
