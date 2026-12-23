import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { AuthUser } from '../../auth/auth-user.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { patientsVisibleTo } from '../patient/patient-where.js';

/**
 * Checks before writing a clinical record (prescription, observation) that
 * need a query. Plain functions: the service passes its own Prisma client.
 */

/**
 * A practitioner writes only for their own patients (Lesson 37). The same 403
 * for an unknown patient, so the answer never tells which ids are real.
 * Admins pass: for them the foreign key finds unknown patients.
 */
export async function assertOwnPatient(
  db: Prisma.TransactionClient,
  patientId: string,
  user: AuthUser,
): Promise<void> {
  if (user.role === 'admin') {
    return;
  }
  const patient = await db.patient.findFirst({
    where: { AND: [patientsVisibleTo(user), { id: patientId }] },
    select: { id: true },
  });
  if (!patient) {
    throw new ForbiddenException('You can only do this for your own patients');
  }
}

/** The encounter, if any, must be of this patient: no foreign key checks it. */
export async function assertEncounterOfPatient(
  db: Prisma.TransactionClient,
  encounterId: string | null,
  patientId: string,
): Promise<void> {
  if (!encounterId) {
    return;
  }
  const match = await db.encounter.findFirst({
    where: { id: encounterId, patientId },
    select: { id: true },
  });
  if (!match) {
    throw new BadRequestException(
      `encounter: Encounter/${encounterId} is not an encounter of this patient`,
    );
  }
}
