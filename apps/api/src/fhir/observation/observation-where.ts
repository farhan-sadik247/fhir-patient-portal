import type { AuthUser } from '../../auth/auth-user.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { patientsVisibleTo } from '../patient/patient-where.js';
import type { ObservationSearch } from './observation-search.js';

/**
 * Which results this user may see. Same rule as for prescriptions: those of
 * every patient they may see, and practitioners also what they recorded.
 */
export function observationsVisibleTo(
  user: AuthUser,
): Prisma.ObservationWhereInput {
  // A filter on the linked Patient row. Refuses unlinked accounts (403).
  const ofVisiblePatients = { patient: patientsVisibleTo(user) };

  if (user.role === 'practitioner' && user.practitionerId) {
    return { OR: [{ performerId: user.practitionerId }, ofVisiblePatients] };
  }
  return ofVisiblePatients;
}

/**
 * ObservationSearch → Prisma `where`. The access rule is always one of the
 * AND entries, so no search parameter can widen it.
 */
export function buildObservationWhere(
  search: ObservationSearch,
  user: AuthUser,
): Prisma.ObservationWhereInput {
  const and: Prisma.ObservationWhereInput[] = [observationsVisibleTo(user)];

  for (const ids of search.ids) {
    and.push({ id: { in: ids } });
  }
  for (const ids of search.patientIds) {
    and.push({ patientId: { in: ids } });
  }
  for (const categories of search.categories) {
    and.push({ category: { in: categories } });
  }
  for (const codes of search.codes) {
    and.push({ code: { in: codes } });
  }
  for (const group of search.dates) {
    and.push({ OR: group.map((bound) => ({ effectiveDate: bound })) });
  }
  for (const statuses of search.statuses) {
    and.push({ status: { in: statuses } });
  }

  return { AND: and };
}
