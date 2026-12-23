-- CreateTable
CREATE TABLE "Observation" (
    "id" UUID NOT NULL,
    "versionId" INTEGER NOT NULL DEFAULT 1,
    "lastUpdated" TIMESTAMP(3) NOT NULL,
    "resource" JSONB NOT NULL,
    "status" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "code" TEXT,
    "effectiveDate" TIMESTAMP(3) NOT NULL,
    "patientId" UUID NOT NULL,
    "performerId" UUID,
    "encounterId" UUID,

    CONSTRAINT "Observation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Observation_patientId_code_effectiveDate_idx" ON "Observation"("patientId", "code", "effectiveDate");

-- AddForeignKey
ALTER TABLE "Observation" ADD CONSTRAINT "Observation_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Observation" ADD CONSTRAINT "Observation_performerId_fkey" FOREIGN KEY ("performerId") REFERENCES "Practitioner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Observation" ADD CONSTRAINT "Observation_encounterId_fkey" FOREIGN KEY ("encounterId") REFERENCES "Encounter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

