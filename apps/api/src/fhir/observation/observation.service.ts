import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Observation as FhirObservation } from '@medplum/fhirtypes';
import type { AuthUser } from '../../auth/auth-user.js';
import type {
  Observation as ObservationRow,
  Prisma,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  foreignKeyViolation,
  isRecordNotFound,
} from '../common/prisma-errors.js';
import {
  assertEncounterOfPatient,
  assertOwnPatient,
} from '../common/write-checks.js';
import {
  type ObservationWriteData,
  toFhirObservation,
  toObservationData,
} from './observation.mapper.js';
import type { ObservationSearch } from './observation-search.js';
import {
  buildObservationWhere,
  observationsVisibleTo,
} from './observation-where.js';

/** One page of search results plus the number of matches on all pages. */
export interface ObservationSearchResult {
  total: number;
  observations: FhirObservation[];
}

/** Newest first. `id` breaks ties, so paging is stable. */
const SEARCH_ORDER: Prisma.ObservationOrderByWithRelationInput[] = [
  { effectiveDate: 'desc' },
  { id: 'asc' },
];

/** Business logic for the FHIR Observation resource (lab results, vital signs). */
@Injectable()
export class ObservationService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Records a result. Practitioners as themself, for their own patients;
   * admins any. 403 not yours, 400 cancelled, an unknown person or an
   * encounter of another patient.
   */
  async create(
    observation: FhirObservation,
    user: AuthUser,
  ): Promise<FhirObservation> {
    const data = toObservationData(observation);
    assertIsPerformer(data.performerId, user);
    if (data.status === 'cancelled') {
      throw new BadRequestException('status: a new result cannot be cancelled');
    }
    await assertOwnPatient(this.prisma, data.patientId, user);
    await assertEncounterOfPatient(
      this.prisma,
      data.encounterId,
      data.patientId,
    );

    try {
      return toFhirObservation(await this.prisma.observation.create({ data }));
    } catch (error) {
      throw translateWriteError(error, data);
    }
  }

  /** FHIR read. One you may not see gives the same 404 as an unknown id. */
  async findById(id: string, user: AuthUser): Promise<FhirObservation> {
    return toFhirObservation(await this.findVisible(id, user));
  }

  /** FHIR search: one page of the matches this user may see, plus the total. */
  async search(
    search: ObservationSearch,
    user: AuthUser,
  ): Promise<ObservationSearchResult> {
    const where = buildObservationWhere(search, user);
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.observation.count({ where }),
      this.prisma.observation.findMany({
        where,
        orderBy: SEARCH_ORDER,
        skip: search.offset,
        take: search.count,
      }),
    ]);
    return { total, observations: rows.map(toFhirObservation) };
  }

  /**
   * FHIR update: replaces the whole resource and adds 1 to versionId.
   * 404 you may not see it, 403 someone else recorded it, 400 another patient
   * or a step back in status, 409 someone else changed it first.
   */
  async update(
    id: string,
    observation: FhirObservation,
    user: AuthUser,
  ): Promise<FhirObservation> {
    const current = await this.findVisible(id, user);
    const data = toObservationData(observation);
    // The stored one and the new one: see MedicationRequestService.
    assertIsPerformer(current.performerId, user);
    assertIsPerformer(data.performerId, user);
    assertAllowedChange(current, data);
    await assertEncounterOfPatient(
      this.prisma,
      data.encounterId,
      data.patientId,
    );

    try {
      const row = await this.prisma.observation.update({
        // Only if nobody changed it since we read it (see Appointment).
        where: { id, versionId: current.versionId },
        data: { ...data, versionId: { increment: 1 } },
      });
      return toFhirObservation(row);
    } catch (error) {
      if (isRecordNotFound(error)) {
        throw new ConflictException(
          'The result was changed by someone else. Read it again.',
        );
      }
      throw translateWriteError(error, data);
    }
  }

  private async findVisible(
    id: string,
    user: AuthUser,
  ): Promise<ObservationRow> {
    const row = await this.prisma.observation.findFirst({
      where: { AND: [observationsVisibleTo(user), { id }] },
    });
    if (!row) {
      throw new NotFoundException(`Observation/${id} not found`);
    }
    return row;
  }
}

/**
 * Only the practitioner who recorded it, or an admin. Written as "who MAY".
 *
 * The first check on `practitionerId` matters: a result without a performer
 * has null here, and an unlinked account has null too. null === null is true.
 */
function assertIsPerformer(performerId: string | null, user: AuthUser): void {
  const isAdmin = user.role === 'admin';
  const isSelf =
    user.role === 'practitioner' &&
    user.practitionerId !== null &&
    user.practitionerId === performerId;
  if (!isAdmin && !isSelf) {
    throw new ForbiddenException(
      'You can only record and change your own results (performer)',
    );
  }
}

/** Rules that need the old and the new version. They bind admins too. */
function assertAllowedChange(
  current: ObservationRow,
  data: ObservationWriteData,
): void {
  if (current.patientId !== data.patientId) {
    throw new BadRequestException('subject: the patient cannot change');
  }
  // A final result can still be corrected or cancelled, but not un-checked.
  const stepsBack =
    (current.status === 'cancelled' && data.status !== 'cancelled') ||
    (current.status === 'final' && data.status === 'preliminary');
  if (stepsBack) {
    throw new BadRequestException(
      `status: a ${current.status} result cannot become ${data.status}`,
    );
  }
}

/** A database refusal → the HTTP error for it. Anything else is unchanged. */
function translateWriteError(
  error: unknown,
  data: ObservationWriteData,
): unknown {
  switch (foreignKeyViolation(error)) {
    case 'Observation_patientId_fkey':
      return new BadRequestException(
        `subject: Patient/${data.patientId} does not exist`,
      );
    case 'Observation_performerId_fkey':
      return new BadRequestException(
        `performer: Practitioner/${data.performerId} does not exist`,
      );
    default:
      return error;
  }
}
