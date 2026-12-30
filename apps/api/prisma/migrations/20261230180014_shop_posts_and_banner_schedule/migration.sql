-- CreateEnum
CREATE TYPE "ShopPostType" AS ENUM ('SALE', 'PRE_ORDER', 'RESTOCK', 'NOTICE', 'NEWS');

-- CreateEnum
CREATE TYPE "ShopPostStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- AlterTable
ALTER TABLE "Banner" ADD COLUMN     "endsAt" TIMESTAMPTZ(6),
ADD COLUMN     "postId" UUID,
ADD COLUMN     "startsAt" TIMESTAMPTZ(6);

-- CreateTable
CREATE TABLE "ShopPost" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "type" "ShopPostType" NOT NULL DEFAULT 'NEWS',
    "status" "ShopPostStatus" NOT NULL DEFAULT 'DRAFT',
    "coverImageUrl" TEXT,
    "ctaLabel" TEXT,
    "ctaUrl" TEXT,
    "voucherId" UUID,
    "publishedAt" TIMESTAMPTZ(6),
    "startsAt" TIMESTAMPTZ(6),
    "endsAt" TIMESTAMPTZ(6),
    "authorId" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ShopPost_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopPostTranslation" (
    "id" UUID NOT NULL,
    "postId" UUID NOT NULL,
    "locale" "Locale" NOT NULL,
    "title" TEXT NOT NULL,
    "excerpt" TEXT,
    "bodyMarkdown" TEXT NOT NULL,

    CONSTRAINT "ShopPostTranslation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ShopPost_slug_key" ON "ShopPost"("slug");

-- CreateIndex
CREATE INDEX "ShopPost_status_publishedAt_createdAt_idx" ON "ShopPost"("status", "publishedAt" DESC, "createdAt" DESC);

-- CreateIndex
CREATE INDEX "ShopPost_type_status_publishedAt_idx" ON "ShopPost"("type", "status", "publishedAt" DESC);

-- CreateIndex
CREATE INDEX "ShopPost_voucherId_idx" ON "ShopPost"("voucherId");

-- CreateIndex
CREATE UNIQUE INDEX "ShopPostTranslation_postId_locale_key" ON "ShopPostTranslation"("postId", "locale");

-- CreateIndex
CREATE INDEX "Banner_isActive_sortOrder_idx" ON "Banner"("isActive", "sortOrder");

-- CreateIndex
CREATE INDEX "Banner_postId_idx" ON "Banner"("postId");

-- AddForeignKey
ALTER TABLE "ShopPost" ADD CONSTRAINT "ShopPost_voucherId_fkey" FOREIGN KEY ("voucherId") REFERENCES "Voucher"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopPost" ADD CONSTRAINT "ShopPost_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopPostTranslation" ADD CONSTRAINT "ShopPostTranslation_postId_fkey" FOREIGN KEY ("postId") REFERENCES "ShopPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Banner" ADD CONSTRAINT "Banner_postId_fkey" FOREIGN KEY ("postId") REFERENCES "ShopPost"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Enable PostgreSQL Row-Level Security (default-deny for non-owner roles like Supabase anon/authenticated)
ALTER TABLE "public"."ShopPost" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."ShopPostTranslation" ENABLE ROW LEVEL SECURITY;

