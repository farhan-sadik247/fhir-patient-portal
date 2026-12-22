import type { AuthUser } from '../../auth/auth-user.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { visibleTo } from '../common/visible-to.js';
import type { AppointmentSearch } from './appointment-search.js';

/**
 * AppointmentSearch → Prisma `where`. Each AND-group becomes one entry in
 * `AND`, and the access rule is always one of them, so no search parameter
 * can widen it.
 */
export function buildAppointmentWhere(
  search: AppointmentSearch,
  user: AuthUser,
): Prisma.AppointmentWhereInput {
  const and: Prisma.AppointmentWhereInput[] = [visibleTo(user)];

  for (const ids of search.ids) {
    and.push({ id: { in: ids } });
  }
  for (const ids of search.patientIds) {
    and.push({ patientId: { in: ids } });
  }
  for (const ids of search.practitionerIds) {
    and.push({ practitionerId: { in: ids } });
  }
  for (const group of search.dates) {
    and.push({ OR: group.map((bound) => ({ start: bound })) });
  }
  for (const statuses of search.statuses) {
    and.push({ status: { in: statuses } });
  }

  return { AND: and };
}
