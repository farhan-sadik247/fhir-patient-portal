import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isDeepStrictEqual } from 'node:util';
import type { Appointment as FhirAppointment } from '@medplum/fhirtypes';
import type { AuthUser } from '../../auth/auth-user.js';
import type {
  Appointment as AppointmentRow,
  Prisma,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { isSlot } from '../../slots/slots.js';
import {
  foreignKeyViolation,
  isExclusionViolation,
  isRecordNotFound,
} from '../common/prisma-errors.js';
import { visibleTo } from '../common/visible-to.js';
import {
  type AppointmentWriteData,
  toAppointmentData,
  toFhirAppointment,
} from './appointment.mapper.js';
import type { AppointmentSearch } from './appointment-search.js';
import { buildAppointmentWhere } from './appointment-where.js';

/** One page of search results plus the number of matches on all pages. */
export interface AppointmentSearchResult {
  total: number;
  appointments: FhirAppointment[];
}

/** Earliest first; `id` breaks ties (see PatientService). */
const SEARCH_ORDER: Prisma.AppointmentOrderByWithRelationInput[] = [
  { start: 'asc' },
  { id: 'asc' },
];

/** Business logic for the FHIR Appointment resource: create, read, search, update. */
@Injectable()
export class AppointmentService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Books an appointment. Patients book one slot for themselves, admins any
   * time for anyone.
   * 403 not your booking, 400 wrong status / in the past / not a slot /
   * unknown person, 409 the practitioner is busy.
   */
  async create(
    appointment: FhirAppointment,
    user: AuthUser,
  ): Promise<FhirAppointment> {
    const data = toAppointmentData(appointment);
    assertMayBook(data, user);
    if (data.status !== 'booked') {
      throw new BadRequestException(
        'status: a new appointment must be "booked"',
      );
    }
    if (data.start <= new Date()) {
      throw new BadRequestException('start: must be in the future');
    }
    // "Who is free to choose": any other role gets the slot rule.
    if (user.role !== 'admin' && !isSlot(data)) {
      throw new BadRequestException(
        `start: must be a slot from GET /api/practitioners/${data.practitionerId}/slots, with its end`,
      );
    }

    try {
      return toFhirAppointment(await this.prisma.appointment.create({ data }));
    } catch (error) {
      // No "is it free?" query first: two requests could both see a free slot
      // and both save. The database decides (see the migration
      // "prevent_double_booking"), and we translate its answer.
      throw translateWriteError(error, data);
    }
  }

  /**
   * FHIR update: replaces the whole resource and adds 1 to versionId.
   * Patients may only cancel, practitioners only change the status, admins
   * anything. 404 not yours, 403 change not allowed for your role,
   * 400 wrong status / already started / unknown person,
   * 409 the practitioner is busy, or someone else changed it first.
   */
  async update(
    id: string,
    appointment: FhirAppointment,
    user: AuthUser,
  ): Promise<FhirAppointment> {
    // Read first: which change this is depends on what is stored now.
    const current = await this.prisma.appointment.findFirst({
      where: { AND: [visibleTo(user), { id }] },
    });
    if (!current) {
      throw new NotFoundException(`Appointment/${id} not found`);
    }
    const data = toAppointmentData(appointment);
    assertMayChange(current, data, user);

    try {
      const row = await this.prisma.appointment.update({
        // Only if nobody has changed it since we read it. Otherwise the
        // checks above were made on old data, and we would overwrite theirs.
        where: { id, versionId: current.versionId },
        data: { ...data, versionId: { increment: 1 } },
      });
      return toFhirAppointment(row);
    } catch (error) {
      if (isRecordNotFound(error)) {
        throw new ConflictException(
          'The appointment was changed by someone else. Read it again.',
        );
      }
      throw translateWriteError(error, data);
    }
  }

  /**
   * FHIR read. Someone else's appointment gives the same 404 as one that
   * doesn't exist, so the answer never tells which ids are real.
   */
  async findById(id: string, user: AuthUser): Promise<FhirAppointment> {
    const row = await this.prisma.appointment.findFirst({
      where: { AND: [visibleTo(user), { id }] },
    });
    if (!row) {
      throw new NotFoundException(`Appointment/${id} not found`);
    }
    return toFhirAppointment(row);
  }

  /**
   * The visit took place: status → `fulfilled`. Called by EncounterService,
   * inside its transaction (`db`), so both are saved or neither is.
   * No access check here: the caller has already done it.
   * 409 cancelled / noshow, or someone else changed it at the same moment.
   */
  async fulfil(id: string, db: Prisma.TransactionClient): Promise<void> {
    const row = await db.appointment.findUniqueOrThrow({ where: { id } });
    if (row.status === 'fulfilled') {
      return;
    }
    if (row.status === 'cancelled' || row.status === 'noshow') {
      throw new ConflictException(
        `Appointment/${id} is "${row.status}", so its visit cannot be finished`,
      );
    }
    // The column and the JSON must change together. updateMany, because it
    // returns a count instead of throwing when the version has moved on.
    const { count } = await db.appointment.updateMany({
      where: { id, versionId: row.versionId },
      data: {
        status: 'fulfilled',
        resource: { ...(row.resource as object), status: 'fulfilled' },
        versionId: { increment: 1 },
      },
    });
    if (count === 0) {
      throw new ConflictException(
        'The appointment was changed by someone else. Try again.',
      );
    }
  }

  /** FHIR search: one page of the matches this user may see, plus the total. */
  async search(
    search: AppointmentSearch,
    user: AuthUser,
  ): Promise<AppointmentSearchResult> {
    const where = buildAppointmentWhere(search, user);
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.appointment.count({ where }),
      this.prisma.appointment.findMany({
        where,
        orderBy: SEARCH_ORDER,
        skip: search.offset,
        take: search.count,
      }),
    ]);
    return { total, appointments: rows.map(toFhirAppointment) };
  }
}

/** A database refusal → the HTTP error for it. Anything else is unchanged. */
function translateWriteError(
  error: unknown,
  data: AppointmentWriteData,
): unknown {
  if (isExclusionViolation(error)) {
    return new ConflictException(
      'The practitioner already has an appointment at this time',
    );
  }
  switch (foreignKeyViolation(error)) {
    case 'Appointment_patientId_fkey':
      return new BadRequestException(
        `participant: Patient/${data.patientId} does not exist`,
      );
    case 'Appointment_practitionerId_fkey':
      return new BadRequestException(
        `participant: Practitioner/${data.practitionerId} does not exist`,
      );
    default:
      return error;
  }
}

/**
 * Which changes a role may make to an appointment it can see.
 * Written as "who MAY": only an admin is free to change anything.
 */
function assertMayChange(
  current: AppointmentRow,
  data: AppointmentWriteData,
  user: AuthUser,
): void {
  if (user.role === 'admin') {
    return;
  }
  // PUT sends the whole resource, so check that nothing but status differs.
  if (!isDeepStrictEqual(withoutStatus(current), withoutStatus(data))) {
    throw new ForbiddenException('You can only change the status');
  }
  if (user.role === 'practitioner') {
    return;
  }
  if (data.status !== 'cancelled') {
    throw new ForbiddenException('You can only cancel an appointment');
  }
  if (current.status !== 'booked') {
    throw new BadRequestException(
      'status: only a "booked" appointment can be cancelled',
    );
  }
  if (current.start <= new Date()) {
    throw new BadRequestException(
      'status: an appointment that has started cannot be cancelled',
    );
  }
}

/** The stored JSON minus `status`. Key order doesn't matter when comparing. */
function withoutStatus({ resource }: { resource: unknown }): object {
  const copy = { ...(resource as Partial<FhirAppointment>) };
  delete copy.status;
  return copy;
}

/** Ownership check, before any query. Written as "who MAY". */
function assertMayBook(data: AppointmentWriteData, user: AuthUser): void {
  const isAdmin = user.role === 'admin';
  const isSelf = user.role === 'patient' && user.patientId === data.patientId;
  if (!isAdmin && !isSelf) {
    throw new ForbiddenException('You can only book appointments for yourself');
  }
}
