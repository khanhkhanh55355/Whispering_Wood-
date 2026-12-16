-- AlterTable
ALTER TABLE "Banner" ADD COLUMN     "description" TEXT,
ADD COLUMN     "translations" JSONB;

-- AlterTable
ALTER TABLE "Category" ADD COLUMN     "imageUrl" TEXT;
