import type { AuthUser } from '../../auth/auth-user.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { patientsVisibleTo } from '../patient/patient-where.js';
import type { MedicationRequestSearch } from './medication-request-search.js';

/**
 * Which prescriptions this user may see: those of every patient they may see.
 * So a doctor also sees what other doctors gave their patient, which they need
 * to avoid a dangerous combination of medicines.
 *
 * Doctors always see what they wrote themself, even if the appointment that
 * made the person "their patient" is cancelled later.
 */
export function prescriptionsVisibleTo(
  user: AuthUser,
): Prisma.MedicationRequestWhereInput {
  // A filter on the linked Patient row. Refuses unlinked accounts (403).
  const ofVisiblePatients = { patient: patientsVisibleTo(user) };

  if (user.role === 'practitioner' && user.practitionerId) {
    return { OR: [{ requesterId: user.practitionerId }, ofVisiblePatients] };
  }
  return ofVisiblePatients;
}

/**
 * MedicationRequestSearch → Prisma `where`. The access rule is always one of
 * the AND entries, so no search parameter can widen it.
 */
export function buildMedicationRequestWhere(
  search: MedicationRequestSearch,
  user: AuthUser,
): Prisma.MedicationRequestWhereInput {
  const and: Prisma.MedicationRequestWhereInput[] = [
    prescriptionsVisibleTo(user),
  ];

  for (const ids of search.ids) {
    and.push({ id: { in: ids } });
  }
  for (const ids of search.patientIds) {
    and.push({ patientId: { in: ids } });
  }
  for (const ids of search.requesterIds) {
    and.push({ requesterId: { in: ids } });
  }
  for (const statuses of search.statuses) {
    and.push({ status: { in: statuses } });
  }

  return { AND: and };
}
