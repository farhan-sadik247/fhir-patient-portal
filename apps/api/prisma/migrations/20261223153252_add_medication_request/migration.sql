-- CreateTable
CREATE TABLE "MedicationRequest" (
    "id" UUID NOT NULL,
    "versionId" INTEGER NOT NULL DEFAULT 1,
    "lastUpdated" TIMESTAMP(3) NOT NULL,
    "resource" JSONB NOT NULL,
    "status" TEXT NOT NULL,
    "authoredOn" TIMESTAMP(3) NOT NULL,
    "patientId" UUID NOT NULL,
    "requesterId" UUID NOT NULL,
    "encounterId" UUID,

    CONSTRAINT "MedicationRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MedicationRequest_patientId_authoredOn_idx" ON "MedicationRequest"("patientId", "authoredOn");

-- CreateIndex
CREATE INDEX "MedicationRequest_requesterId_authoredOn_idx" ON "MedicationRequest"("requesterId", "authoredOn");

-- AddForeignKey
ALTER TABLE "MedicationRequest" ADD CONSTRAINT "MedicationRequest_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MedicationRequest" ADD CONSTRAINT "MedicationRequest_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "Practitioner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MedicationRequest" ADD CONSTRAINT "MedicationRequest_encounterId_fkey" FOREIGN KEY ("encounterId") REFERENCES "Encounter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

