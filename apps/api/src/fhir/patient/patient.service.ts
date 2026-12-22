import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Patient as FhirPatient } from '@medplum/fhirtypes';
import type { AuthUser } from '../../auth/auth-user.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { isRecordNotFound } from '../common/prisma-errors.js';
import { toFhirPatient, toPatientData } from './patient.mapper.js';
import type { PatientSearch } from './patient-search.js';
import { buildPatientWhere, patientsVisibleTo } from './patient-where.js';

/** One page of search results plus the number of matches on all pages. */
export interface PatientSearchResult {
  total: number;
  patients: FhirPatient[];
}

/**
 * Search result order. FHIR doesn't fix a default order, but paging needs a
 * *stable* one: without it, Postgres may return rows in a different order
 * on each query, and a patient could appear on two pages or on none.
 * `id` last breaks ties (two patients with the same names).
 */
const SEARCH_ORDER: Prisma.PatientOrderByWithRelationInput[] = [
  { family: 'asc' },
  { given: 'asc' },
  { id: 'asc' },
];

/**
 * Business logic for the FHIR Patient resource: create, read, update, search.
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

  /**
   * FHIR create: the database makes the id, versionId starts at 1.
   *
   * `db`: pass the `tx` of a `prisma.$transaction(async (tx) => ...)` to make
   * this insert part of a bigger transaction (AuthService.register creates
   * a Patient and a User together). Default: its own, single query.
   */
  async create(
    patient: FhirPatient,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<FhirPatient> {
    const row = await db.patient.create({
      data: toPatientData(patient),
    });
    return toFhirPatient(row);
  }

  /**
   * FHIR read: the current version, or 404. Patients: only their own (403).
   * Practitioners: someone else's patient gives the same 404 as an unknown id.
   */
  async findById(id: string, user: AuthUser): Promise<FhirPatient> {
    assertMayAccess(id, user);
    const row = await this.prisma.patient.findFirst({
      where: { AND: [patientsVisibleTo(user), { id }] },
    });
    if (!row) {
      throw notFound(id);
    }
    return toFhirPatient(row);
  }

  /**
   * FHIR search: one page of the matches this user may see, plus the total.
   *
   * `count` and `findMany` run in one transaction (one connection, one
   * BEGIN/COMMIT), so a patient created between the two queries can't make
   * `total` disagree with the page as easily. The parsing and the `where`
   * are built elsewhere (Lessons 15 and 16); this method just runs them.
   */
  async search(
    search: PatientSearch,
    user: AuthUser,
  ): Promise<PatientSearchResult> {
    // ANDed, so no search parameter can widen what the user may see.
    const where = { AND: [patientsVisibleTo(user), buildPatientWhere(search)] };
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.patient.count({ where }),
      this.prisma.patient.findMany({
        where,
        orderBy: SEARCH_ORDER,
        skip: search.offset,
        take: search.count, // 0 → no rows, just the total
      }),
    ]);
    return { total, patients: rows.map(toFhirPatient) };
  }

  /**
   * FHIR update: replaces the whole resource and adds 1 to versionId.
   *
   * One `update` query, not "find, then update": it's atomic (no gap where
   * another request could change the row) and needs one round trip. If the
   * row doesn't exist, Prisma throws error P2025, which we turn into a 404.
   *
   * Patients may only update their own record (403).
   *
   * No "create on PUT": our server assigns ids, so an unknown id is a 404.
   */
  async update(
    id: string,
    patient: FhirPatient,
    user: AuthUser,
  ): Promise<FhirPatient> {
    assertMayAccess(id, user);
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

/**
 * Ownership check: a patient may only touch the Patient linked to their
 * account. RolesGuard can't do this: it knows the role, not whose record it is.
 *
 * Runs BEFORE the query, so the answer is 403 whether or not the id exists,
 * and the response doesn't reveal which ids are real.
 *
 * Practitioners pass here: whose patient it is takes a query, so that rule is
 * in `patientsVisibleTo`. (They can't update: @Roles on the PUT route.)
 */
function assertMayAccess(id: string, user: AuthUser): void {
  if (user.role === 'patient' && user.patientId !== id) {
    throw new ForbiddenException('You can only access your own Patient record');
  }
}

function notFound(id: string): NotFoundException {
  return new NotFoundException(`Patient/${id} not found`);
}
