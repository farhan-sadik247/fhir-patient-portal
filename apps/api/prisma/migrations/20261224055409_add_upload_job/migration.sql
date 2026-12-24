-- CreateEnum
CREATE TYPE "UploadStatus" AS ENUM ('pending', 'processing', 'needs_review', 'confirmed', 'failed');

-- AlterTable
ALTER TABLE "Observation" ADD COLUMN     "uploadJobId" UUID;

-- CreateTable
CREATE TABLE "UploadJob" (
    "id" UUID NOT NULL,
    "status" "UploadStatus" NOT NULL DEFAULT 'pending',
    "fileName" TEXT NOT NULL,
    "sampleDate" DATE NOT NULL,
    "error" TEXT,
    "unmatched" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "patientId" UUID NOT NULL,

    CONSTRAINT "UploadJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Observation_uploadJobId_idx" ON "Observation"("uploadJobId");

-- AddForeignKey
ALTER TABLE "Observation" ADD CONSTRAINT "Observation_uploadJobId_fkey" FOREIGN KEY ("uploadJobId") REFERENCES "UploadJob"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UploadJob" ADD CONSTRAINT "UploadJob_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
