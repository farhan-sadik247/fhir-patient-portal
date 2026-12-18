import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Practitioner as FhirPractitioner } from '@medplum/fhirtypes';
import type { AuthUser } from '../../auth/auth-user.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { isRecordNotFound } from '../common/prisma-errors.js';
import {
  toFhirPractitioner,
  toPractitionerData,
} from './practitioner.mapper.js';
import type { PractitionerSearch } from './practitioner-search.js';
import { buildPractitionerWhere } from './practitioner-where.js';

/** One page of search results plus the number of matches on all pages. */
export interface PractitionerSearchResult {
  total: number;
  practitioners: FhirPractitioner[];
}

/** Stable order for paging; `id` breaks ties (see PatientService). */
const SEARCH_ORDER: Prisma.PractitionerOrderByWithRelationInput[] = [
  { family: 'asc' },
  { given: 'asc' },
  { id: 'asc' },
];

/**
 * Business logic for the FHIR Practitioner resource: create, read, update,
 * search.
 * Same pattern as PatientService.
 *
 * Read and search take no user: a doctor's profile is open to everyone who is
 * logged in, because patients need it to choose a doctor.
 */
@Injectable()
export class PractitionerService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * FHIR create. There's no FHIR route for it: AdminService calls this with
   * its transaction (`db`), to make the doctor and the account together.
   */
  async create(
    practitioner: FhirPractitioner,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<FhirPractitioner> {
    const row = await db.practitioner.create({
      data: toPractitionerData(practitioner),
    });
    return toFhirPractitioner(row);
  }

  /** FHIR read: the current version, or 404. */
  async findById(id: string): Promise<FhirPractitioner> {
    const row = await this.prisma.practitioner.findUnique({ where: { id } });
    if (!row) {
      throw notFound(id);
    }
    return toFhirPractitioner(row);
  }

  /** FHIR search: one page of matches plus the total. */
  async search(search: PractitionerSearch): Promise<PractitionerSearchResult> {
    const where = buildPractitionerWhere(search);
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.practitioner.count({ where }),
      this.prisma.practitioner.findMany({
        where,
        orderBy: SEARCH_ORDER,
        skip: search.offset,
        take: search.count,
      }),
    ]);
    return { total, practitioners: rows.map(toFhirPractitioner) };
  }

  /**
   * FHIR update: replaces the whole resource and adds 1 to versionId, in one
   * atomic query. Only the practitioner themself or an admin (403).
   */
  async update(
    id: string,
    practitioner: FhirPractitioner,
    user: AuthUser,
  ): Promise<FhirPractitioner> {
    assertMayUpdate(id, user);
    try {
      const row = await this.prisma.practitioner.update({
        where: { id },
        data: {
          ...toPractitionerData(practitioner),
          versionId: { increment: 1 },
        },
      });
      return toFhirPractitioner(row);
    } catch (error) {
      if (isRecordNotFound(error)) {
        throw notFound(id);
      }
      throw error;
    }
  }
}

/**
 * Ownership check, before any query (same 403 for real and made-up ids).
 * Written as "who MAY", so a role we forget is refused, not let in.
 */
function assertMayUpdate(id: string, user: AuthUser): void {
  const isAdmin = user.role === 'admin';
  const isSelf = user.role === 'practitioner' && user.practitionerId === id;
  if (!isAdmin && !isSelf) {
    throw new ForbiddenException(
      'You can only update your own Practitioner record',
    );
  }
}

function notFound(id: string): NotFoundException {
  return new NotFoundException(`Practitioner/${id} not found`);
}
