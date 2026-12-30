-- CreateTable
CREATE TABLE "StudioCertificate" (
    "id" UUID NOT NULL,
    "studioId" UUID,
    "partnerName" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "translations" JSONB,
    "imageUrl" TEXT NOT NULL,
    "issuedDate" DATE,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "StudioCertificate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StudioCertificate_isActive_sortOrder_createdAt_idx" ON "StudioCertificate"("isActive", "sortOrder", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "StudioCertificate_studioId_isActive_idx" ON "StudioCertificate"("studioId", "isActive");

-- AddForeignKey
ALTER TABLE "StudioCertificate" ADD CONSTRAINT "StudioCertificate_studioId_fkey" FOREIGN KEY ("studioId") REFERENCES "Studio"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Enable PostgreSQL Row-Level Security (default-deny for non-owner roles like Supabase anon/authenticated)
ALTER TABLE "public"."StudioCertificate" ENABLE ROW LEVEL SECURITY;
