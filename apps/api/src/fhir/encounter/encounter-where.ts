import type { AuthUser } from '../../auth/auth-user.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { visibleTo } from '../common/visible-to.js';
import type { EncounterSearch } from './encounter-search.js';

/**
 * EncounterSearch → Prisma `where`. Each AND-group becomes one entry in
 * `AND`, and the access rule is always one of them, so no search parameter
 * can widen it.
 */
export function buildEncounterWhere(
  search: EncounterSearch,
  user: AuthUser,
): Prisma.EncounterWhereInput {
  const and: Prisma.EncounterWhereInput[] = [visibleTo(user)];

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
    // An empty periodStart matches no date: in SQL, NULL >= x is never true.
    and.push({ OR: group.map((bound) => ({ periodStart: bound })) });
  }
  for (const statuses of search.statuses) {
    and.push({ status: { in: statuses } });
  }

  return { AND: and };
}
