import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Encounter as FhirEncounter } from '@medplum/fhirtypes';
import type { AuthUser } from '../../auth/auth-user.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  foreignKeyViolation,
  uniqueViolationIndex,
} from '../common/prisma-errors.js';
import { visibleTo } from '../common/visible-to.js';
import {
  type EncounterWriteData,
  toEncounterData,
  toFhirEncounter,
} from './encounter.mapper.js';

/** Business logic for the FHIR Encounter resource: create, read. */
@Injectable()
export class EncounterService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Records a visit. Practitioners record their own, admins any. Without an
   * appointment it is a walk-in, allowed for any patient.
   * 403 not your visit, 400 unknown person or an appointment that doesn't
   * fit, 409 the appointment already has an encounter.
   */
  async create(
    encounter: FhirEncounter,
    user: AuthUser,
  ): Promise<FhirEncounter> {
    const data = toEncounterData(encounter);
    assertMayRecord(data, user);
    await this.assertAppointmentFits(data);

    try {
      return toFhirEncounter(await this.prisma.encounter.create({ data }));
    } catch (error) {
      throw translateWriteError(error, data);
    }
  }

  /** FHIR read. Someone else's gives the same 404 as an unknown id. */
  async findById(id: string, user: AuthUser): Promise<FhirEncounter> {
    const row = await this.prisma.encounter.findFirst({
      where: { AND: [visibleTo(user), { id }] },
    });
    if (!row) {
      throw new NotFoundException(`Encounter/${id} not found`);
    }
    return toFhirEncounter(row);
  }

  /**
   * The appointment must be between the same two people. The foreign key only
   * proves that it exists. One message for "unknown" and "someone else's", so
   * the answer never tells which ids are real.
   */
  private async assertAppointmentFits(data: EncounterWriteData): Promise<void> {
    const { appointmentId, patientId, practitionerId } = data;
    if (!appointmentId) {
      return; // walk-in
    }
    const match = await this.prisma.appointment.findFirst({
      where: { id: appointmentId, patientId, practitionerId },
      select: { id: true },
    });
    if (!match) {
      throw new BadRequestException(
        `appointment: Appointment/${appointmentId} is not an appointment of this patient and practitioner`,
      );
    }
  }
}

/** Ownership check, before any query. Written as "who MAY". */
function assertMayRecord(data: EncounterWriteData, user: AuthUser): void {
  const isAdmin = user.role === 'admin';
  const isSelf =
    user.role === 'practitioner' && user.practitionerId === data.practitionerId;
  if (!isAdmin && !isSelf) {
    throw new ForbiddenException('You can only record your own encounters');
  }
}

/** A database refusal → the HTTP error for it. Anything else is unchanged. */
function translateWriteError(
  error: unknown,
  data: EncounterWriteData,
): unknown {
  if (uniqueViolationIndex(error) === 'Encounter_appointmentId_key') {
    return new ConflictException('This appointment already has an encounter');
  }
  switch (foreignKeyViolation(error)) {
    case 'Encounter_patientId_fkey':
      return new BadRequestException(
        `subject: Patient/${data.patientId} does not exist`,
      );
    case 'Encounter_practitionerId_fkey':
      return new BadRequestException(
        `participant: Practitioner/${data.practitionerId} does not exist`,
      );
    default:
      return error;
  }
}
