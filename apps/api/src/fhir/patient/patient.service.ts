import { Injectable, NotFoundException } from '@nestjs/common';
import type { Patient as FhirPatient } from '@medplum/fhirtypes';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { toFhirPatient, toPatientData } from './patient.mapper.js';

/**
 * Business logic for the FHIR Patient resource: create, read, update.
 *
 * Knows FHIR rules (server-assigned id, version goes up on every update) but
 * nothing about HTTP routes. Errors are Nest exceptions; the global
 * FhirExceptionFilter turns them into OperationOutcome responses.
 * See https://hl7.org/fhir/R4/http.html
 */
@Injectable()
export class PatientService {
  // From the global PrismaModule, like in HealthService.
  constructor(private readonly prisma: PrismaService) {}

  /** FHIR create: the database makes the id, versionId starts at 1. */
  async create(patient: FhirPatient): Promise<FhirPatient> {
    const row = await this.prisma.patient.create({
      data: toPatientData(patient),
    });
    return toFhirPatient(row);
  }

  /** FHIR read: the current version, or 404. */
  async findById(id: string): Promise<FhirPatient> {
    const row = await this.prisma.patient.findUnique({ where: { id } });
    if (!row) {
      throw notFound(id);
    }
    return toFhirPatient(row);
  }

  /**
   * FHIR update: replaces the whole resource and adds 1 to versionId.
   *
   * One `update` query, not "find, then update": it's atomic (no gap where
   * another request could change the row) and needs one round trip. If the
   * row doesn't exist, Prisma throws error P2025, which we turn into a 404.
   *
   * No "create on PUT": our server assigns ids, so an unknown id is a 404.
   */
  async update(id: string, patient: FhirPatient): Promise<FhirPatient> {
    try {
      const row = await this.prisma.patient.update({
        where: { id },
        data: {
          ...toPatientData(patient),
          // SQL: SET "versionId" = "versionId" + 1 (done by the database).
          versionId: { increment: 1 },
        },
      });
      return toFhirPatient(row);
    } catch (error) {
      if (isRecordNotFound(error)) {
        throw notFound(id);
      }
      throw error; // Anything else is unexpected: let the filter log it as a 500.
    }
  }
}

function notFound(id: string): NotFoundException {
  return new NotFoundException(`Patient/${id} not found`);
}

/** Prisma's "an operation needed a record that was not found" error. */
function isRecordNotFound(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2025'
  );
}
