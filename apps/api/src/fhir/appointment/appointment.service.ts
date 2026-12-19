import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Appointment as FhirAppointment } from '@medplum/fhirtypes';
import type { AuthUser } from '../../auth/auth-user.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  foreignKeyViolation,
  isExclusionViolation,
} from '../common/prisma-errors.js';
import {
  type AppointmentWriteData,
  toAppointmentData,
  toFhirAppointment,
} from './appointment.mapper.js';
import type { AppointmentSearch } from './appointment-search.js';
import { buildAppointmentWhere, visibleTo } from './appointment-where.js';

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

/** Business logic for the FHIR Appointment resource: create, read, search. */
@Injectable()
export class AppointmentService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Books an appointment. Patients book for themselves, admins for anyone.
   * 403 not your booking, 400 wrong status / in the past / unknown person,
   * 409 the practitioner is busy.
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

    try {
      return toFhirAppointment(await this.prisma.appointment.create({ data }));
    } catch (error) {
      // No "is it free?" query first: two requests could both see a free slot
      // and both save. The database decides (see the migration
      // "prevent_double_booking"), and we translate its answer.
      if (isExclusionViolation(error)) {
        throw new ConflictException(
          'The practitioner already has an appointment at this time',
        );
      }
      switch (foreignKeyViolation(error)) {
        case 'Appointment_patientId_fkey':
          throw new BadRequestException(
            `participant: Patient/${data.patientId} does not exist`,
          );
        case 'Appointment_practitionerId_fkey':
          throw new BadRequestException(
            `participant: Practitioner/${data.practitionerId} does not exist`,
          );
        default:
          throw error;
      }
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

/** Ownership check, before any query. Written as "who MAY". */
function assertMayBook(data: AppointmentWriteData, user: AuthUser): void {
  const isAdmin = user.role === 'admin';
  const isSelf = user.role === 'patient' && user.patientId === data.patientId;
  if (!isAdmin && !isSelf) {
    throw new ForbiddenException('You can only book appointments for yourself');
  }
}
