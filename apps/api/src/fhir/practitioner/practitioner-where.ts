import type { Prisma } from '../../generated/prisma/client.js';
import { anyNameMatch } from '../common/name-where.js';
import type { PractitionerSearch } from './practitioner-search.js';

/**
 * PractitionerSearch → Prisma `where`. Pure, like buildPatientWhere: each
 * AND-group becomes one entry in `AND`. No filters → everything.
 */
export function buildPractitionerWhere(
  search: PractitionerSearch,
): Prisma.PractitionerWhereInput {
  const and: Prisma.PractitionerWhereInput[] = [];

  for (const ids of search.ids) {
    and.push({ id: { in: ids } });
  }
  for (const group of search.names) {
    and.push(anyNameMatch(group));
  }
  for (const group of search.actives) {
    // Prisma has no `in` for booleans, so an OR of simple checks.
    and.push({ OR: group.map((active) => ({ active })) });
  }

  return { AND: and };
}
