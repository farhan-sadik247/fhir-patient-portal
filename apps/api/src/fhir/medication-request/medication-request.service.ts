import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { MedicationRequest as FhirMedicationRequest } from '@medplum/fhirtypes';
import type { AuthUser } from '../../auth/auth-user.js';
import type {
  MedicationRequest as MedicationRequestRow,
  Prisma,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RemindersService } from '../../reminders/reminders.service.js';
import {
  foreignKeyViolation,
  isRecordNotFound,
} from '../common/prisma-errors.js';
import {
  assertEncounterOfPatient,
  assertOwnPatient,
} from '../common/write-checks.js';
import {
  type MedicationRequestWriteData,
  toFhirMedicationRequest,
  toMedicationRequestData,
} from './medication-request.mapper.js';
import type { MedicationRequestSearch } from './medication-request-search.js';
import {
  buildMedicationRequestWhere,
  prescriptionsVisibleTo,
} from './medication-request-where.js';

/** One page of search results plus the number of matches on all pages. */
export interface MedicationRequestSearchResult {
  total: number;
  requests: FhirMedicationRequest[];
}

/** Newest first. `id` breaks ties, so paging is stable. */
const SEARCH_ORDER: Prisma.MedicationRequestOrderByWithRelationInput[] = [
  { authoredOn: 'desc' },
  { id: 'asc' },
];

/** Business logic for the FHIR MedicationRequest resource (prescriptions). */
@Injectable()
export class MedicationRequestService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly remindersService: RemindersService,
  ) {}

  /**
   * Writes a prescription and its dose reminders. Practitioners write their
   * own, for their own patients; admins any. 403 not yours, 400 not active, an unknown person or
   * an encounter of another patient.
   */
  async create(
    request: FhirMedicationRequest,
    user: AuthUser,
  ): Promise<FhirMedicationRequest> {
    const data = toMedicationRequestData(request);
    assertIsRequester(data.requesterId, user);
    if (data.status !== 'active') {
      throw new BadRequestException(
        'status: a new prescription must be active',
      );
    }
    await assertOwnPatient(this.prisma, data.patientId, user);
    await assertEncounterOfPatient(
      this.prisma,
      data.encounterId,
      data.patientId,
    );

    try {
      // All or nothing: no prescription without its reminders.
      const row = await this.prisma.$transaction(async (tx) => {
        const created = await tx.medicationRequest.create({ data });
        await this.remindersService.replaceFor(created.id, request, tx);
        return created;
      });
      return toFhirMedicationRequest(row);
    } catch (error) {
      throw translateWriteError(error, data);
    }
  }

  /** FHIR read. One you may not see gives the same 404 as an unknown id. */
  async findById(id: string, user: AuthUser): Promise<FhirMedicationRequest> {
    return toFhirMedicationRequest(await this.findVisible(id, user));
  }

  /** FHIR search: one page of the matches this user may see, plus the total. */
  async search(
    search: MedicationRequestSearch,
    user: AuthUser,
  ): Promise<MedicationRequestSearchResult> {
    const where = buildMedicationRequestWhere(search, user);
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.medicationRequest.count({ where }),
      this.prisma.medicationRequest.findMany({
        where,
        orderBy: SEARCH_ORDER,
        skip: search.offset,
        take: search.count,
      }),
    ]);
    return { total, requests: rows.map(toFhirMedicationRequest) };
  }

  /**
   * FHIR update: replaces the whole resource and adds 1 to versionId.
   * 404 you may not see it, 403 another doctor wrote it, 400 another patient
   * or restarting an ended one, 409 someone else changed it first.
   */
  async update(
    id: string,
    request: FhirMedicationRequest,
    user: AuthUser,
  ): Promise<FhirMedicationRequest> {
    const current = await this.findVisible(id, user);
    const data = toMedicationRequestData(request);
    // Both: you can't change someone else's, nor sign yours with their name.
    assertIsRequester(current.requesterId, user);
    assertIsRequester(data.requesterId, user);
    assertAllowedChange(current, data);
    await assertEncounterOfPatient(
      this.prisma,
      data.encounterId,
      data.patientId,
    );

    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const updated = await tx.medicationRequest.update({
          // Only if nobody changed it since we read it (see Appointment).
          where: { id, versionId: current.versionId },
          data: { ...data, versionId: { increment: 1 } },
        });
        // New times, or none if it was stopped.
        await this.remindersService.replaceFor(id, request, tx);
        return updated;
      });
      return toFhirMedicationRequest(row);
    } catch (error) {
      if (isRecordNotFound(error)) {
        throw new ConflictException(
          'The prescription was changed by someone else. Read it again.',
        );
      }
      throw translateWriteError(error, data);
    }
  }

  private async findVisible(
    id: string,
    user: AuthUser,
  ): Promise<MedicationRequestRow> {
    const row = await this.prisma.medicationRequest.findFirst({
      where: { AND: [prescriptionsVisibleTo(user), { id }] },
    });
    if (!row) {
      throw new NotFoundException(`MedicationRequest/${id} not found`);
    }
    return row;
  }
}

/** Only the doctor who signs it, or an admin. Written as "who MAY". */
function assertIsRequester(requesterId: string, user: AuthUser): void {
  const isAdmin = user.role === 'admin';
  const isSelf =
    user.role === 'practitioner' && user.practitionerId === requesterId;
  if (!isAdmin && !isSelf) {
    throw new ForbiddenException(
      'You can only write and change your own prescriptions',
    );
  }
}

/** Rules that need the old and the new version. They bind admins too. */
function assertAllowedChange(
  current: MedicationRequestRow,
  data: MedicationRequestWriteData,
): void {
  if (current.patientId !== data.patientId) {
    throw new BadRequestException('subject: the patient cannot change');
  }
  if (current.status !== 'active' && data.status === 'active') {
    throw new BadRequestException(
      `status: a ${current.status} prescription cannot become active again, write a new one`,
    );
  }
}

/** A database refusal → the HTTP error for it. Anything else is unchanged. */
function translateWriteError(
  error: unknown,
  data: MedicationRequestWriteData,
): unknown {
  switch (foreignKeyViolation(error)) {
    case 'MedicationRequest_patientId_fkey':
      return new BadRequestException(
        `subject: Patient/${data.patientId} does not exist`,
      );
    case 'MedicationRequest_requesterId_fkey':
      return new BadRequestException(
        `requester: Practitioner/${data.requesterId} does not exist`,
      );
    default:
      return error;
  }
}
