-- CreateTable
CREATE TABLE "Patient" (
    "id" UUID NOT NULL,
    "versionId" INTEGER NOT NULL DEFAULT 1,
    "lastUpdated" TIMESTAMP(3) NOT NULL,
    "resource" JSONB NOT NULL,
    "family" TEXT,
    "given" TEXT,
    "birthDate" DATE,
    "gender" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Patient_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Patient_birthDate_idx" ON "Patient"("birthDate");
