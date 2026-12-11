-- AlterEnum
ALTER TYPE "ReportTargetType" ADD VALUE 'STUDY_POST';
ALTER TYPE "ReportTargetType" ADD VALUE 'CLASSIFIED';

-- DropIndex
DROP INDEX "PointEntry_userId_reason_sourceId_key";

-- AlterTable
ALTER TABLE "StudyPost" ADD COLUMN     "hiddenAt" TIMESTAMP(3),
ALTER COLUMN "courseId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Classified" ADD COLUMN     "hiddenAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "StudyPost_createdAt_id_idx" ON "StudyPost"("createdAt", "id");

-- CreateIndex
CREATE INDEX "Classified_createdAt_id_idx" ON "Classified"("createdAt", "id");

-- CreateIndex
CREATE INDEX "PointEntry_userId_idx" ON "PointEntry"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "PointEntry_reason_sourceId_key" ON "PointEntry"("reason", "sourceId");
