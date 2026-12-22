import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Encounter as FhirEncounter } from '@medplum/fhirtypes';
import type { AuthUser } from '../../auth/auth-user.js';
import type {
  Encounter as EncounterRow,
  Prisma,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AppointmentService } from '../appointment/appointment.service.js';
import {
  foreignKeyViolation,
  isRecordNotFound,
  uniqueViolationIndex,
} from '../common/prisma-errors.js';
import { visibleTo } from '../common/visible-to.js';
import {
  type EncounterWriteData,
  toEncounterData,
  toFhirEncounter,
} from './encounter.mapper.js';
import type { EncounterSearch } from './encounter-search.js';
import { buildEncounterWhere } from './encounter-where.js';

/** One page of search results plus the number of matches on all pages. */
export interface EncounterSearchResult {
  total: number;
  encounters: FhirEncounter[];
}

/**
 * Newest first, like a medical history. Visits without a start (planned) come
 * before all others. `id` breaks ties, so paging is stable.
 */
const SEARCH_ORDER: Prisma.EncounterOrderByWithRelationInput[] = [
  { periodStart: { sort: 'desc', nulls: 'first' } },
  { id: 'asc' },
];

/** Business logic for the FHIR Encounter resource: create, read, search, update. */
@Injectable()
export class EncounterService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly appointmentService: AppointmentService,
  ) {}

  /**
   * Records a visit. Practitioners record their own, admins any. Without an
   * appointment it is a walk-in, allowed for any patient.
   * 403 not your visit, 400 unknown person or an appointment that doesn't
   * fit, 409 the appointment already has an encounter, or it is finished
   * while the appointment is cancelled / noshow.
   */
  async create(
    encounter: FhirEncounter,
    user: AuthUser,
  ): Promise<FhirEncounter> {
    const data = toEncounterData(encounter);
    assertMayRecord(data, user);
    await this.assertAppointmentFits(data);

    try {
      // All or nothing: an error inside undoes every write made with `tx`.
      const row = await this.prisma.$transaction(async (tx) => {
        const created = await tx.encounter.create({ data });
        await this.fulfilIfFinished(data, tx);
        return created;
      });
      return toFhirEncounter(row);
    } catch (error) {
      throw translateWriteError(error, data);
    }
  }

  /**
   * FHIR update: replaces the whole resource and adds 1 to versionId.
   * Same rules as create. 404 not yours, 400 reopening a finished visit,
   * 409 also when someone else changed it first.
   */
  async update(
    id: string,
    encounter: FhirEncounter,
    user: AuthUser,
  ): Promise<FhirEncounter> {
    const current = await this.prisma.encounter.findFirst({
      where: { AND: [visibleTo(user), { id }] },
    });
    if (!current) {
      throw new NotFoundException(`Encounter/${id} not found`);
    }
    const data = toEncounterData(encounter);
    assertMayRecord(data, user);
    assertStaysFinished(current, data);
    await this.assertAppointmentFits(data);

    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const updated = await tx.encounter.update({
          // Only if nobody changed it since we read it (see Appointment).
          where: { id, versionId: current.versionId },
          data: { ...data, versionId: { increment: 1 } },
        });
        await this.fulfilIfFinished(data, tx);
        return updated;
      });
      return toFhirEncounter(row);
    } catch (error) {
      if (isRecordNotFound(error)) {
        throw new ConflictException(
          'The encounter was changed by someone else. Read it again.',
        );
      }
      throw translateWriteError(error, data);
    }
  }

  /** A finished visit means its appointment took place. */
  private async fulfilIfFinished(
    data: EncounterWriteData,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    if (data.status === 'finished' && data.appointmentId) {
      await this.appointmentService.fulfil(data.appointmentId, tx);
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

  /** FHIR search: one page of the matches this user may see, plus the total. */
  async search(
    search: EncounterSearch,
    user: AuthUser,
  ): Promise<EncounterSearchResult> {
    const where = buildEncounterWhere(search, user);
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.encounter.count({ where }),
      this.prisma.encounter.findMany({
        where,
        orderBy: SEARCH_ORDER,
        skip: search.offset,
        take: search.count,
      }),
    ]);
    return { total, encounters: rows.map(toFhirEncounter) };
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

/**
 * A finished visit stays finished and keeps its appointment. Otherwise the
 * appointment would stay `fulfilled` with no finished visit behind it.
 * Everything else, such as the notes, can still be corrected.
 */
function assertStaysFinished(
  current: EncounterRow,
  data: EncounterWriteData,
): void {
  if (current.status !== 'finished') {
    return;
  }
  if (data.status !== 'finished') {
    throw new BadRequestException(
      'status: a finished encounter cannot be reopened',
    );
  }
  if (current.appointmentId && current.appointmentId !== data.appointmentId) {
    throw new BadRequestException(
      'appointment: cannot change once the encounter is finished',
    );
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
