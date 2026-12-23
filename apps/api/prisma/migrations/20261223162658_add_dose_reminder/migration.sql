-- CreateTable
CREATE TABLE "DoseReminder" (
    "id" UUID NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "sentAt" TIMESTAMP(3),
    "medicationRequestId" UUID NOT NULL,

    CONSTRAINT "DoseReminder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DoseReminder_sentAt_dueAt_idx" ON "DoseReminder"("sentAt", "dueAt");

-- CreateIndex
CREATE UNIQUE INDEX "DoseReminder_medicationRequestId_dueAt_key" ON "DoseReminder"("medicationRequestId", "dueAt");

-- AddForeignKey
ALTER TABLE "DoseReminder" ADD CONSTRAINT "DoseReminder_medicationRequestId_fkey" FOREIGN KEY ("medicationRequestId") REFERENCES "MedicationRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
